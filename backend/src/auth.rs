use std::net::{IpAddr, SocketAddr};

use axum::extract::{ConnectInfo, FromRequestParts};
use axum::http::request::Parts;
use axum_extra::extract::cookie::{Cookie, CookieJar, SameSite};
use chrono::{DateTime, Utc};
use sqlx::{Executor, Postgres};
use uuid::Uuid;

use crate::application::session::{
    SessionStore, authenticate_session, issue_session, prepare_session,
};
use crate::config::AppConfig;
use crate::error::ApiError;
use crate::infrastructure::{crypto, session};
use crate::state::AppState;

pub use crate::application::auth::{
    AuthUser, MAX_PASSWORD_BYTES, MAX_PASSWORD_LEN, MIN_PASSWORD_LEN,
    is_password_within_login_limit, normalize_and_validate_email, validate_password,
};
pub use crate::infrastructure::crypto::{generate_session_token, hash_session_token};

pub const SESSION_COOKIE_NAME: &str = "sproutine_session";

/// Optional peer IP extractor that works both under `into_make_service_with_connect_info`
/// and in unit/integration `oneshot` tests where `ConnectInfo` is absent.
#[derive(Debug, Clone, Copy)]
pub struct PeerIp(pub Option<IpAddr>);

impl<S: Send + Sync> FromRequestParts<S> for PeerIp {
    type Rejection = std::convert::Infallible;

    async fn from_request_parts(parts: &mut Parts, _state: &S) -> Result<Self, Self::Rejection> {
        let ip = parts
            .extensions
            .get::<ConnectInfo<SocketAddr>>()
            .map(|connect_info| connect_info.0.ip());
        Ok(Self(ip))
    }
}

pub async fn hash_password(password: String) -> Result<String, ApiError> {
    crypto::hash_password(password)
        .await
        .map_err(ApiError::internal)
}

pub async fn verify_password(password: String, password_hash: String) -> Result<bool, ApiError> {
    crypto::verify_password(password, password_hash)
        .await
        .map_err(ApiError::internal)
}

pub async fn verify_dummy_password(password: String) -> Result<(), ApiError> {
    crypto::verify_dummy_password(password)
        .await
        .map_err(ApiError::internal)
}

pub fn build_session_cookie(token: String, config: &AppConfig) -> Cookie<'static> {
    let mut cookie = Cookie::new(SESSION_COOKIE_NAME, token);
    cookie.set_http_only(true);
    cookie.set_same_site(SameSite::Lax);
    cookie.set_path("/");
    cookie.set_secure(config.cookie_secure);
    cookie.set_max_age(time::Duration::days(config.session_ttl_days));
    cookie
}

pub fn build_clear_session_cookie(config: &AppConfig) -> Cookie<'static> {
    let mut cookie = Cookie::new(SESSION_COOKIE_NAME, "");
    cookie.set_http_only(true);
    cookie.set_same_site(SameSite::Lax);
    cookie.set_path("/");
    cookie.set_secure(config.cookie_secure);
    cookie.set_max_age(time::Duration::ZERO);
    cookie
}

pub async fn create_session_in<'e, E>(
    executor: E,
    user_id: Uuid,
    now: DateTime<Utc>,
    session_ttl_days: i64,
) -> Result<String, ApiError>
where
    E: Executor<'e, Database = Postgres>,
{
    let issued = prepare_session(
        user_id,
        now,
        session_ttl_days,
        generate_session_token,
        hash_session_token,
    );

    session::insert_session(
        executor,
        issued.record.user_id,
        issued.record.token_hash,
        issued.record.expires_at,
        issued.record.created_at,
    )
    .await?;

    Ok(issued.raw_token)
}

pub async fn prune_expired_sessions(state: &AppState) -> Result<(), ApiError> {
    let now = state.clock.now();
    state.prune(now).await?;
    Ok(())
}

pub async fn create_session(state: &AppState, user_id: Uuid) -> Result<String, ApiError> {
    issue_session(
        state,
        user_id,
        state.config.session_ttl_days,
        || state.clock.now(),
        generate_session_token,
        hash_session_token,
    )
    .await
    .map_err(ApiError::from)
}

impl FromRequestParts<AppState> for AuthUser {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let jar = CookieJar::from_headers(&parts.headers);
        let Some(cookie) = jar.get(SESSION_COOKIE_NAME) else {
            return Err(ApiError::unauthorized("Authentication required."));
        };

        let token = cookie.value();
        if token.is_empty() {
            return Err(ApiError::unauthorized("Authentication required."));
        }

        let token_hash = hash_session_token(token);
        let now = state.clock.now();

        let Some(user) = authenticate_session(state, &token_hash, now).await? else {
            return Err(ApiError::unauthorized("Session expired or invalid."));
        };
        Ok(user)
    }
}

use std::net::{IpAddr, SocketAddr};
use std::sync::LazyLock;

use argon2::Argon2;
use argon2::password_hash::rand_core::{OsRng as ArgonOsRng, RngCore};
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use axum::extract::{ConnectInfo, FromRequestParts};
use axum::http::request::Parts;
use axum_extra::extract::cookie::{Cookie, CookieJar, SameSite};
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use chrono::{DateTime, Duration, Utc};
use sha2::{Digest, Sha256};
use sqlx::{Executor, Postgres};
use uuid::Uuid;

use crate::config::AppConfig;
use crate::error::ApiError;
use crate::infrastructure::session;
use crate::state::AppState;

pub use crate::application::auth::{
    AuthUser, MAX_PASSWORD_BYTES, MAX_PASSWORD_LEN, MIN_PASSWORD_LEN,
    is_password_within_login_limit, normalize_and_validate_email, validate_password,
};

pub const SESSION_COOKIE_NAME: &str = "sproutine_session";

static DUMMY_PASSWORD_HASH: LazyLock<String> = LazyLock::new(|| {
    let salt = SaltString::generate(&mut ArgonOsRng);
    Argon2::default()
        .hash_password(b"sproutine-dummy-timing-guard", &salt)
        .expect("Argon2id dummy hash generation should never fail")
        .to_string()
});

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
    tokio::task::spawn_blocking(move || {
        let salt = SaltString::generate(&mut ArgonOsRng);
        Argon2::default()
            .hash_password(password.as_bytes(), &salt)
            .map(|hash| hash.to_string())
            .map_err(|err| ApiError::Internal(err.to_string().into()))
    })
    .await
    .map_err(ApiError::internal)?
}

pub async fn verify_password(password: String, password_hash: String) -> Result<bool, ApiError> {
    tokio::task::spawn_blocking(move || {
        let parsed = match PasswordHash::new(&password_hash) {
            Ok(parsed) => parsed,
            Err(_) => return Ok(false),
        };
        Ok(Argon2::default()
            .verify_password(password.as_bytes(), &parsed)
            .is_ok())
    })
    .await
    .map_err(ApiError::internal)?
}

pub async fn verify_dummy_password(password: String) -> Result<(), ApiError> {
    let dummy = DUMMY_PASSWORD_HASH.clone();
    let _ = verify_password(password, dummy).await?;
    Ok(())
}

pub fn generate_session_token() -> String {
    let mut bytes = [0u8; 32];
    ArgonOsRng.fill_bytes(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

pub fn hash_session_token(token: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(token.as_bytes());
    hex::encode(hasher.finalize())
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
    let raw_token = generate_session_token();
    let token_hash = hash_session_token(&raw_token);
    let expires_at = now + Duration::days(session_ttl_days);

    session::insert_session(executor, user_id, token_hash, expires_at, now).await?;

    Ok(raw_token)
}

pub async fn prune_expired_sessions(state: &AppState) -> Result<(), ApiError> {
    let now = state.clock.now();
    session::prune_expired_sessions(&state.db, now).await?;
    Ok(())
}

pub async fn create_session(state: &AppState, user_id: Uuid) -> Result<String, ApiError> {
    let _ = prune_expired_sessions(state).await;
    create_session_in(
        &state.db,
        user_id,
        state.clock.now(),
        state.config.session_ttl_days,
    )
    .await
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

        let Some(user) = session::find_authenticated_user(&state.db, &token_hash, now).await? else {
            return Err(ApiError::unauthorized("Session expired or invalid."));
        };
        Ok(user)
    }
}

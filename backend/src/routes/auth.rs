use std::net::IpAddr;

use axum::Json;
use axum::extract::State;
use axum::http::{HeaderMap, StatusCode};
use axum_extra::extract::cookie::CookieJar;
use serde::Serialize;

use crate::application::auth::{
    AuthServices, AuthUseCaseError, UpdateAccountError, UpdateAccountUseCaseError, login_account,
    register_account, update_account,
};
use crate::application::session::revoke_session;
use crate::auth::{
    AuthUser, PeerIp, SESSION_COOKIE_NAME, build_clear_session_cookie, build_session_cookie,
    hash_session_token,
};
use crate::error::ApiError;
use crate::models::UserDto;
use crate::state::AppState;

pub use crate::application::auth::{LoginRequest, RegisterRequest, UpdateMeRequest};

#[derive(Debug, Serialize)]
pub struct UserResponse {
    pub user: UserDto,
}

pub(crate) fn rate_limit_key(
    headers: &HeaderMap,
    peer_ip: Option<IpAddr>,
    trust_proxy: bool,
    action: &str,
) -> String {
    let proxy_ip = if trust_proxy {
        // Rightmost valid IP in X-Forwarded-For is the client IP appended by our trusted proxy.
        let forwarded = headers
            .get("x-forwarded-for")
            .and_then(|v| v.to_str().ok())
            .and_then(|s| {
                s.rsplit(',')
                    .map(str::trim)
                    .find_map(|segment| segment.parse::<IpAddr>().ok())
            });
        let real_ip = headers
            .get("x-real-ip")
            .and_then(|v| v.to_str().ok())
            .and_then(|s| s.trim().parse::<IpAddr>().ok());
        forwarded.or(real_ip)
    } else {
        None
    };

    let client = proxy_ip
        .or(peer_ip)
        .map(|ip| ip.to_string())
        .unwrap_or_else(|| "local".to_string());
    format!("{action}:{client}")
}

fn map_auth_error<D, C, S>(error: AuthUseCaseError<D, C, S>) -> ApiError
where
    D: Into<ApiError>,
    C: std::error::Error + Send + Sync + 'static,
    S: Into<ApiError>,
{
    match error {
        AuthUseCaseError::Invalid(message) => ApiError::bad_request(message),
        AuthUseCaseError::Unauthorized => ApiError::unauthorized("Invalid email or password."),
        AuthUseCaseError::RateLimited(retry_after) => ApiError::too_many_requests(retry_after),
        AuthUseCaseError::EmailConflict => {
            ApiError::conflict("An account with this email already exists.")
        }
        AuthUseCaseError::Repository(error) => error.into(),
        AuthUseCaseError::Crypto(error) => ApiError::internal(error),
        AuthUseCaseError::Session(error) => error.into(),
    }
}

pub async fn register(
    State(state): State<AppState>,
    PeerIp(peer_ip): PeerIp,
    headers: HeaderMap,
    jar: CookieJar,
    Json(payload): Json<RegisterRequest>,
) -> Result<(StatusCode, CookieJar, Json<UserResponse>), ApiError> {
    if let Err(retry_after) = state.rate_limiter.check(&rate_limit_key(
        &headers,
        peer_ip,
        state.config.trust_proxy,
        "register",
    )) {
        return Err(ApiError::too_many_requests(retry_after));
    }

    let accounts = state.account_repository();
    let crypto = state.auth_crypto();
    let result = register_account(
        AuthServices {
            accounts: &accounts,
            crypto: &crypto,
            sessions: &state,
            now: || state.clock.now(),
            session_ttl_days: state.config.session_ttl_days,
        },
        payload,
    )
    .await
    .map_err(map_auth_error)?;
    let cookie = build_session_cookie(result.token, &state.config);

    Ok((
        StatusCode::CREATED,
        jar.add(cookie),
        Json(UserResponse { user: result.user }),
    ))
}

pub async fn login(
    State(state): State<AppState>,
    PeerIp(peer_ip): PeerIp,
    headers: HeaderMap,
    jar: CookieJar,
    Json(payload): Json<LoginRequest>,
) -> Result<(CookieJar, Json<UserResponse>), ApiError> {
    if let Err(retry_after) = state.rate_limiter.check(&rate_limit_key(
        &headers,
        peer_ip,
        state.config.trust_proxy,
        "login",
    )) {
        return Err(ApiError::too_many_requests(retry_after));
    }

    let accounts = state.account_repository();
    let crypto = state.auth_crypto();
    let result = login_account(
        AuthServices {
            accounts: &accounts,
            crypto: &crypto,
            sessions: &state,
            now: || state.clock.now(),
            session_ttl_days: state.config.session_ttl_days,
        },
        payload,
        |email| state.rate_limiter.check(&format!("login-email:{email}")),
    )
    .await
    .map_err(map_auth_error)?;
    let cookie = build_session_cookie(result.token, &state.config);

    Ok((jar.add(cookie), Json(UserResponse { user: result.user })))
}

pub async fn logout(
    State(state): State<AppState>,
    jar: CookieJar,
) -> Result<(StatusCode, CookieJar), ApiError> {
    if let Some(cookie) = jar.get(SESSION_COOKIE_NAME) {
        let token = cookie.value();
        if !token.is_empty() {
            let token_hash = hash_session_token(token);
            revoke_session(&state, &token_hash).await?;
        }
    }

    let clear_cookie = build_clear_session_cookie(&state.config);
    Ok((StatusCode::NO_CONTENT, jar.add(clear_cookie)))
}

pub async fn me(user: AuthUser) -> Json<UserResponse> {
    Json(UserResponse { user: user.into() })
}

pub async fn update_me(
    State(state): State<AppState>,
    user: AuthUser,
    Json(payload): Json<UpdateMeRequest>,
) -> Result<Json<UserResponse>, ApiError> {
    let repo = state.account_repository();
    let updated = update_account(&repo, user.id, payload)
        .await
        .map_err(|error| match error {
            UpdateAccountUseCaseError::Invalid(message) => ApiError::bad_request(message),
            UpdateAccountUseCaseError::Repository(error) => match error {
                UpdateAccountError::Unauthorized => {
                    ApiError::unauthorized("Session expired or invalid.")
                }
                UpdateAccountError::SlugConflict => {
                    ApiError::conflict("This public garden URL slug is already taken.")
                }
                UpdateAccountError::SlugAllocationFailed => {
                    ApiError::Internal("Failed to allocate a unique public garden slug.".into())
                }
                UpdateAccountError::Storage(error) => error.into(),
            },
        })?;
    Ok(Json(UserResponse { user: updated }))
}

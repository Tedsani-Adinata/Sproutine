use std::net::IpAddr;

use axum::Json;
use axum::extract::State;
use axum::http::{HeaderMap, StatusCode};
use axum_extra::extract::cookie::CookieJar;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::application::auth::{
    UpdateAccountError, UpdateAccountUseCaseError, update_account,
};
use crate::auth::{
    AuthUser, PeerIp, SESSION_COOKIE_NAME, build_clear_session_cookie, build_session_cookie,
    create_session, hash_password, hash_session_token,
    is_password_within_login_limit, normalize_and_validate_email, prune_expired_sessions,
    validate_password, verify_dummy_password, verify_password,
};
use crate::error::ApiError;
use crate::infrastructure::account::PgAccountRepository;
use crate::infrastructure::session;
use crate::models::UserDto;
use crate::state::AppState;
use crate::write_rules::parse_timezone;

pub use crate::application::auth::UpdateMeRequest;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegisterRequest {
    pub email: String,
    pub password: String,
    pub timezone: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginRequest {
    pub email: String,
    pub password: String,
}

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

    let email = normalize_and_validate_email(&payload.email).map_err(ApiError::bad_request)?;
    validate_password(&payload.password).map_err(ApiError::bad_request)?;

    let timezone = match payload.timezone {
        Some(ref tz) => {
            parse_timezone(tz).map_err(ApiError::bad_request)?;
            tz.trim().to_string()
        }
        None => "UTC".to_string(),
    };

    let password_hash = hash_password(payload.password).await?;
    let user_id = Uuid::new_v4();
    let now = state.clock.now();

    let repo = PgAccountRepository::new(state.db.clone());
    let raw_token = match repo
        .register(
            user_id,
            &email,
            &password_hash,
            &timezone,
            now,
            state.config.session_ttl_days,
        )
        .await
    {
        Ok(token) => token,
        Err(err) => {
        if let sqlx::Error::Database(ref db_err) = err
            && db_err.code().as_deref() == Some("23505")
        {
            return Err(ApiError::conflict(
                "An account with this email already exists.",
            ));
        }
        return Err(err.into());
        }
    };

    let _ = prune_expired_sessions(&state).await;
    let cookie = build_session_cookie(raw_token, &state.config);

    Ok((
        StatusCode::CREATED,
        jar.add(cookie),
        Json(UserResponse {
            user: UserDto {
                id: user_id,
                email,
                timezone,
                seen_unlocks: Vec::new(),
                is_public: false,
                public_slug: None,
                created_at: now,
            },
        }),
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

    if !is_password_within_login_limit(&payload.password) {
        return Err(ApiError::unauthorized("Invalid email or password."));
    }

    let Ok(email) = normalize_and_validate_email(&payload.email) else {
        verify_dummy_password(payload.password).await?;
        return Err(ApiError::unauthorized("Invalid email or password."));
    };

    if let Err(retry_after) = state.rate_limiter.check(&format!("login-email:{email}")) {
        return Err(ApiError::too_many_requests(retry_after));
    }

    let repo = PgAccountRepository::new(state.db.clone());
    let Some(account) = repo.find_login_account(&email).await? else {
        verify_dummy_password(payload.password).await?;
        return Err(ApiError::unauthorized("Invalid email or password."));
    };

    let valid = verify_password(payload.password, account.password_hash).await?;
    if !valid {
        return Err(ApiError::unauthorized("Invalid email or password."));
    }

    let user_id = account.user.id;
    let raw_token = create_session(&state, user_id).await?;
    let cookie = build_session_cookie(raw_token, &state.config);

    Ok((jar.add(cookie), Json(UserResponse { user: account.user })))
}

pub async fn logout(
    State(state): State<AppState>,
    jar: CookieJar,
) -> Result<(StatusCode, CookieJar), ApiError> {
    if let Some(cookie) = jar.get(SESSION_COOKIE_NAME) {
        let token = cookie.value();
        if !token.is_empty() {
            let token_hash = hash_session_token(token);
            session::delete_session(&state.db, &token_hash).await?;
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
    let repo = PgAccountRepository::new(state.db.clone());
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
                UpdateAccountError::SlugAllocationFailed => ApiError::Internal(
                    "Failed to allocate a unique public garden slug.".into(),
                ),
                UpdateAccountError::Storage(error) => error.into(),
            },
        })?;
    Ok(Json(UserResponse { user: updated }))
}

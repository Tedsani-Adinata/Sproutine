use std::net::IpAddr;

use argon2::password_hash::rand_core::{OsRng, RngCore};
use axum::Json;
use axum::extract::State;
use axum::http::{HeaderMap, StatusCode};
use axum_extra::extract::cookie::CookieJar;
use serde::{Deserialize, Serialize};
use sqlx::Row;
use uuid::Uuid;

use crate::auth::{
    AuthUser, PeerIp, SESSION_COOKIE_NAME, build_clear_session_cookie, build_session_cookie,
    create_session, create_session_in, hash_password, hash_session_token,
    is_password_within_login_limit, normalize_and_validate_email, prune_expired_sessions,
    validate_password, verify_dummy_password, verify_password,
};
use crate::error::ApiError;
use crate::models::UserDto;
use crate::state::AppState;
use crate::write_rules::{parse_timezone, validate_plant_id, validate_public_slug};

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

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateMeRequest {
    pub timezone: Option<String>,
    pub seen_unlocks: Option<Vec<String>>,
    pub is_public: Option<bool>,
    pub public_slug: Option<String>,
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

    let mut tx = state.db.begin().await?;

    let insert_result = sqlx::query(
        "INSERT INTO users (id, email, password_hash, timezone, seen_unlocks, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)",
    )
    .bind(user_id)
    .bind(&email)
    .bind(&password_hash)
    .bind(&timezone)
    .bind(Vec::<String>::new())
    .bind(now)
    .execute(&mut *tx)
    .await;

    if let Err(err) = insert_result {
        if let sqlx::Error::Database(ref db_err) = err
            && db_err.code().as_deref() == Some("23505")
        {
            return Err(ApiError::conflict(
                "An account with this email already exists.",
            ));
        }
        return Err(err.into());
    }

    let raw_token =
        create_session_in(&mut *tx, user_id, now, state.config.session_ttl_days).await?;
    tx.commit().await?;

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

    let row = sqlx::query(
        "SELECT id, email, password_hash, timezone, seen_unlocks, is_public, public_slug, created_at
         FROM users
         WHERE email = $1",
    )
    .bind(&email)
    .fetch_optional(&state.db)
    .await?;

    let Some(row) = row else {
        verify_dummy_password(payload.password).await?;
        return Err(ApiError::unauthorized("Invalid email or password."));
    };

    let password_hash: String = row.try_get("password_hash")?;
    let valid = verify_password(payload.password, password_hash).await?;
    if !valid {
        return Err(ApiError::unauthorized("Invalid email or password."));
    }

    let user_id: Uuid = row.try_get("id")?;
    let raw_token = create_session(&state, user_id).await?;
    let cookie = build_session_cookie(raw_token, &state.config);

    let user = UserDto {
        id: user_id,
        email: row.try_get("email")?,
        timezone: row.try_get("timezone")?,
        seen_unlocks: row.try_get("seen_unlocks")?,
        is_public: row.try_get("is_public")?,
        public_slug: row.try_get("public_slug")?,
        created_at: row.try_get("created_at")?,
    };

    Ok((jar.add(cookie), Json(UserResponse { user })))
}

pub async fn logout(
    State(state): State<AppState>,
    jar: CookieJar,
) -> Result<(StatusCode, CookieJar), ApiError> {
    if let Some(cookie) = jar.get(SESSION_COOKIE_NAME) {
        let token = cookie.value();
        if !token.is_empty() {
            let token_hash = hash_session_token(token);
            sqlx::query("DELETE FROM sessions WHERE token_hash = $1")
                .bind(token_hash)
                .execute(&state.db)
                .await?;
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
    let next_timezone = match payload.timezone {
        Some(ref tz) => {
            parse_timezone(tz).map_err(ApiError::bad_request)?;
            Some(tz.trim().to_string())
        }
        None => None,
    };

    let next_seen_unlocks = match payload.seen_unlocks {
        Some(unlocks) => {
            let mut deduped = Vec::new();
            for plant_id in unlocks {
                validate_plant_id(&plant_id).map_err(ApiError::bad_request)?;
                if !deduped.contains(&plant_id) {
                    deduped.push(plant_id);
                }
            }
            Some(deduped)
        }
        None => None,
    };

    let requested_slug = match payload.public_slug {
        Some(ref raw) => Some(validate_public_slug(raw).map_err(ApiError::bad_request)?),
        None => None,
    };

    const MAX_AUTO_SLUG_ATTEMPTS: usize = 5;
    for attempt in 0..MAX_AUTO_SLUG_ATTEMPTS {
        let mut tx = state.db.begin().await?;

        let current_row = sqlx::query(
            "SELECT is_public, public_slug
             FROM users
             WHERE id = $1
             FOR UPDATE",
        )
        .bind(user.id)
        .fetch_optional(&mut *tx)
        .await?;

        let Some(current_row) = current_row else {
            return Err(ApiError::unauthorized("Session expired or invalid."));
        };

        let current_is_public: bool = current_row.try_get("is_public")?;
        let current_slug: Option<String> = current_row.try_get("public_slug")?;
        let next_is_public = payload.is_public.unwrap_or(current_is_public);
        let auto_generating = requested_slug.is_none() && next_is_public && current_slug.is_none();
        let next_slug = if let Some(ref slug) = requested_slug {
            Some(slug.clone())
        } else if auto_generating {
            let mut bytes = [0u8; 4];
            OsRng.fill_bytes(&mut bytes);
            Some(format!("garden-{}", hex::encode(bytes)))
        } else {
            current_slug
        };

        let update_result = sqlx::query(
            "UPDATE users
             SET timezone = COALESCE($1, timezone),
                 seen_unlocks = COALESCE($2, seen_unlocks),
                 is_public = $3,
                 public_slug = $4
             WHERE id = $5
             RETURNING id, email, timezone, seen_unlocks, is_public, public_slug, created_at",
        )
        .bind(&next_timezone)
        .bind(&next_seen_unlocks)
        .bind(next_is_public)
        .bind(&next_slug)
        .bind(user.id)
        .fetch_optional(&mut *tx)
        .await;

        match update_result {
            Ok(Some(row)) => {
                tx.commit().await?;
                return Ok(Json(UserResponse {
                    user: UserDto {
                        id: row.try_get("id")?,
                        email: row.try_get("email")?,
                        timezone: row.try_get("timezone")?,
                        seen_unlocks: row.try_get("seen_unlocks")?,
                        is_public: row.try_get("is_public")?,
                        public_slug: row.try_get("public_slug")?,
                        created_at: row.try_get("created_at")?,
                    },
                }));
            }
            Ok(None) => return Err(ApiError::unauthorized("Session expired or invalid.")),
            Err(err) => {
                if let sqlx::Error::Database(ref db_err) = err
                    && db_err.code().as_deref() == Some("23505")
                {
                    if auto_generating && attempt + 1 < MAX_AUTO_SLUG_ATTEMPTS {
                        tx.rollback().await?;
                        continue;
                    }
                    return Err(ApiError::conflict(
                        "This public garden URL slug is already taken.",
                    ));
                }
                return Err(err.into());
            }
        }
    }

    Err(ApiError::Internal(
        "Failed to allocate a unique public garden slug.".into(),
    ))
}

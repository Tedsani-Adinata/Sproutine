use std::future::Future;

use chrono::{DateTime, Utc};
use serde::Deserialize;
use uuid::Uuid;

use crate::application::models::UserDto;
use crate::application::session::{SessionStore, issue_session};
use crate::domain::write_rules::{parse_timezone, validate_plant_id, validate_public_slug};

pub const MIN_PASSWORD_LEN: usize = 8;
pub const MAX_PASSWORD_LEN: usize = 128;
pub const MAX_PASSWORD_BYTES: usize = 512;

#[derive(Debug, Clone)]
pub struct AuthUser {
    pub id: Uuid,
    pub email: String,
    pub timezone: String,
    pub seen_unlocks: Vec<String>,
    pub is_public: bool,
    pub public_slug: Option<String>,
    pub created_at: DateTime<Utc>,
}

pub fn normalize_and_validate_email(raw: &str) -> Result<String, &'static str> {
    let normalized = raw.trim().to_ascii_lowercase();
    if normalized.is_empty() || normalized.len() > 254 {
        return Err("Please provide a valid email address.");
    }
    let Some((local, domain)) = normalized.split_once('@') else {
        return Err("Please provide a valid email address.");
    };
    if local.is_empty()
        || local.len() > 64
        || local.starts_with('.')
        || local.ends_with('.')
        || local.ends_with('\'')
        || local.contains("..")
        || !local.bytes().all(|b| {
            matches!(
                b,
                b'a'..=b'z' | b'0'..=b'9' | b'_' | b'\'' | b'+' | b'-' | b'.'
            )
        })
    {
        return Err("Please provide a valid email address.");
    }

    if domain.is_empty() || domain.contains('@') {
        return Err("Please provide a valid email address.");
    }

    let labels: Vec<&str> = domain.split('.').collect();
    if labels.len() < 2 {
        return Err("Please provide a valid email address.");
    }
    for label in &labels {
        if label.is_empty()
            || label.len() > 63
            || label.starts_with('-')
            || label.ends_with('-')
            || !label
                .bytes()
                .all(|b| matches!(b, b'a'..=b'z' | b'0'..=b'9' | b'-'))
        {
            return Err("Please provide a valid email address.");
        }
    }

    let tld = labels.last().copied().unwrap_or("");
    if tld.len() < 2 || !tld.bytes().all(|b| b.is_ascii_lowercase()) {
        return Err("Please provide a valid email address.");
    }

    Ok(normalized)
}

pub fn validate_password(password: &str) -> Result<(), &'static str> {
    if password.len() > MAX_PASSWORD_BYTES {
        return Err("Password must be 128 characters or fewer.");
    }
    let len = password.chars().count();
    if len < MIN_PASSWORD_LEN {
        return Err("Password must be at least 8 characters.");
    }
    if len > MAX_PASSWORD_LEN {
        return Err("Password must be 128 characters or fewer.");
    }
    Ok(())
}

pub fn is_password_within_login_limit(password: &str) -> bool {
    password.len() <= MAX_PASSWORD_BYTES && password.chars().count() <= MAX_PASSWORD_LEN
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateMeRequest {
    pub timezone: Option<String>,
    pub seen_unlocks: Option<Vec<String>>,
    pub is_public: Option<bool>,
    pub public_slug: Option<String>,
}

pub struct UpdateAccountPatch {
    pub timezone: Option<String>,
    pub seen_unlocks: Option<Vec<String>>,
    pub is_public: Option<bool>,
    pub requested_slug: Option<String>,
}

pub struct LoginAccount {
    pub password_hash: String,
    pub user: UserDto,
}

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

pub struct Registration {
    pub user_id: Uuid,
    pub email: String,
    pub password_hash: String,
    pub timezone: String,
    pub now: DateTime<Utc>,
    pub session_ttl_days: i64,
}

pub struct AuthenticatedAccount {
    pub user: UserDto,
    pub token: String,
}

pub trait AuthCrypto: Sync {
    type Error;

    fn hash_password(
        &self,
        password: String,
    ) -> impl Future<Output = Result<String, Self::Error>> + Send;
    fn verify_password(
        &self,
        password: String,
        password_hash: String,
    ) -> impl Future<Output = Result<bool, Self::Error>> + Send;
    fn verify_dummy_password(
        &self,
        password: String,
    ) -> impl Future<Output = Result<(), Self::Error>> + Send;
    fn generate_session_token(&self) -> String;
    fn hash_session_token(&self, token: &str) -> String;
}

pub struct AuthServices<'a, R, C, S, N> {
    pub accounts: &'a R,
    pub crypto: &'a C,
    pub sessions: &'a S,
    pub now: N,
    pub session_ttl_days: i64,
}

pub enum AuthUseCaseError<DbE, CryptoE, SessionE> {
    Invalid(&'static str),
    Unauthorized,
    RateLimited(u64),
    EmailConflict,
    Repository(DbE),
    Crypto(CryptoE),
    Session(SessionE),
}

pub enum RegisterAccountError<E> {
    EmailConflict,
    Storage(E),
}

pub struct PublicSettings {
    pub is_public: bool,
    pub slug: Option<String>,
}

pub struct NextPublicSettings {
    pub is_public: bool,
    pub slug: Option<String>,
    pub auto_generating: bool,
}

pub enum UpdateAccountError<E> {
    Unauthorized,
    SlugConflict,
    SlugAllocationFailed,
    Storage(E),
}

pub trait AccountRepository: Sync {
    type Error;

    fn register(
        &self,
        input: Registration,
    ) -> impl Future<Output = Result<String, RegisterAccountError<Self::Error>>> + Send;
    fn find_login_account(
        &self,
        email: &str,
    ) -> impl Future<Output = Result<Option<LoginAccount>, Self::Error>> + Send;

    fn update_account(
        &self,
        user_id: Uuid,
        patch: UpdateAccountPatch,
    ) -> impl Future<Output = Result<UserDto, UpdateAccountError<Self::Error>>> + Send;
}

pub async fn register_account<R, C, S, N>(
    services: AuthServices<'_, R, C, S, N>,
    payload: RegisterRequest,
) -> Result<AuthenticatedAccount, AuthUseCaseError<R::Error, C::Error, S::Error>>
where
    R: AccountRepository,
    C: AuthCrypto,
    S: SessionStore,
    N: Fn() -> DateTime<Utc>,
{
    let email = normalize_and_validate_email(&payload.email).map_err(AuthUseCaseError::Invalid)?;
    validate_password(&payload.password).map_err(AuthUseCaseError::Invalid)?;
    let timezone = match payload.timezone {
        Some(ref tz) => {
            parse_timezone(tz).map_err(AuthUseCaseError::Invalid)?;
            tz.trim().to_string()
        }
        None => "UTC".to_string(),
    };

    let password_hash = services
        .crypto
        .hash_password(payload.password)
        .await
        .map_err(AuthUseCaseError::Crypto)?;
    let user_id = Uuid::new_v4();
    let now = (services.now)();
    let token = services
        .accounts
        .register(Registration {
            user_id,
            email: email.clone(),
            password_hash,
            timezone: timezone.clone(),
            now,
            session_ttl_days: services.session_ttl_days,
        })
        .await
        .map_err(|error| match error {
            RegisterAccountError::EmailConflict => AuthUseCaseError::EmailConflict,
            RegisterAccountError::Storage(error) => AuthUseCaseError::Repository(error),
        })?;
    let _ = services.sessions.prune((services.now)()).await;

    Ok(AuthenticatedAccount {
        token,
        user: UserDto {
            id: user_id,
            email,
            timezone,
            seen_unlocks: Vec::new(),
            is_public: false,
            public_slug: None,
            created_at: now,
        },
    })
}

pub async fn login_account<R, C, S, N>(
    services: AuthServices<'_, R, C, S, N>,
    payload: LoginRequest,
    check_email_limit: impl FnOnce(&str) -> Result<(), u64>,
) -> Result<AuthenticatedAccount, AuthUseCaseError<R::Error, C::Error, S::Error>>
where
    R: AccountRepository,
    C: AuthCrypto,
    S: SessionStore,
    N: Fn() -> DateTime<Utc>,
{
    if !is_password_within_login_limit(&payload.password) {
        return Err(AuthUseCaseError::Unauthorized);
    }
    let Ok(email) = normalize_and_validate_email(&payload.email) else {
        services
            .crypto
            .verify_dummy_password(payload.password)
            .await
            .map_err(AuthUseCaseError::Crypto)?;
        return Err(AuthUseCaseError::Unauthorized);
    };
    check_email_limit(&email).map_err(AuthUseCaseError::RateLimited)?;

    let Some(account) = services
        .accounts
        .find_login_account(&email)
        .await
        .map_err(AuthUseCaseError::Repository)?
    else {
        services
            .crypto
            .verify_dummy_password(payload.password)
            .await
            .map_err(AuthUseCaseError::Crypto)?;
        return Err(AuthUseCaseError::Unauthorized);
    };

    let valid = services
        .crypto
        .verify_password(payload.password, account.password_hash)
        .await
        .map_err(AuthUseCaseError::Crypto)?;
    if !valid {
        return Err(AuthUseCaseError::Unauthorized);
    }

    let token = issue_session(
        services.sessions,
        account.user.id,
        services.session_ttl_days,
        || (services.now)(),
        || services.crypto.generate_session_token(),
        |raw| services.crypto.hash_session_token(raw),
    )
    .await
    .map_err(AuthUseCaseError::Session)?;

    Ok(AuthenticatedAccount {
        token,
        user: account.user,
    })
}

pub enum UpdateAccountUseCaseError<E> {
    Invalid(&'static str),
    Repository(UpdateAccountError<E>),
}

pub fn resolve_public_settings(
    current: PublicSettings,
    requested_is_public: Option<bool>,
    requested_slug: Option<&str>,
    generate_slug: impl FnOnce() -> String,
) -> NextPublicSettings {
    let next_is_public = requested_is_public.unwrap_or(current.is_public);
    let auto_generating = requested_slug.is_none() && next_is_public && current.slug.is_none();
    let next_slug = if let Some(slug) = requested_slug {
        Some(slug.to_string())
    } else if auto_generating {
        Some(generate_slug())
    } else {
        current.slug
    };
    NextPublicSettings {
        is_public: next_is_public,
        slug: next_slug,
        auto_generating,
    }
}

pub async fn update_account<R: AccountRepository>(
    repo: &R,
    user_id: Uuid,
    payload: UpdateMeRequest,
) -> Result<UserDto, UpdateAccountUseCaseError<R::Error>> {
    let next_timezone = match payload.timezone {
        Some(ref tz) => {
            parse_timezone(tz).map_err(UpdateAccountUseCaseError::Invalid)?;
            Some(tz.trim().to_string())
        }
        None => None,
    };

    let next_seen_unlocks = match payload.seen_unlocks {
        Some(unlocks) => {
            let mut deduped = Vec::new();
            for plant_id in unlocks {
                validate_plant_id(&plant_id).map_err(UpdateAccountUseCaseError::Invalid)?;
                if !deduped.contains(&plant_id) {
                    deduped.push(plant_id);
                }
            }
            Some(deduped)
        }
        None => None,
    };

    let requested_slug = match payload.public_slug {
        Some(ref raw) => {
            Some(validate_public_slug(raw).map_err(UpdateAccountUseCaseError::Invalid)?)
        }
        None => None,
    };

    repo.update_account(
        user_id,
        UpdateAccountPatch {
            timezone: next_timezone,
            seen_unlocks: next_seen_unlocks,
            is_public: payload.is_public,
            requested_slug,
        },
    )
    .await
    .map_err(UpdateAccountUseCaseError::Repository)
}

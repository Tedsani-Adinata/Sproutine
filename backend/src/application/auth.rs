use std::future::Future;

use chrono::{DateTime, Utc};
use serde::Deserialize;
use uuid::Uuid;

use crate::application::models::UserDto;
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

    fn update_account(
        &self,
        user_id: Uuid,
        patch: UpdateAccountPatch,
    ) -> impl Future<Output = Result<UserDto, UpdateAccountError<Self::Error>>> + Send;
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

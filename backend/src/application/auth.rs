use chrono::{DateTime, Utc};
use uuid::Uuid;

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

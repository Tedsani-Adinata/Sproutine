use chrono::{DateTime, Utc};
use sqlx::{Executor, PgPool, Postgres, Row};
use uuid::Uuid;

use crate::application::auth::AuthUser;

pub async fn insert_session<'e, E>(
    executor: E,
    user_id: Uuid,
    token_hash: String,
    expires_at: DateTime<Utc>,
    now: DateTime<Utc>,
) -> Result<(), sqlx::Error>
where
    E: Executor<'e, Database = Postgres>,
{
    sqlx::query(
        "INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
         VALUES ($1, $2, $3, $4, $5)",
    )
    .bind(Uuid::new_v4())
    .bind(user_id)
    .bind(token_hash)
    .bind(expires_at)
    .bind(now)
    .execute(executor)
    .await?;
    Ok(())
}

pub async fn prune_expired_sessions(pool: &PgPool, now: DateTime<Utc>) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM sessions WHERE expires_at <= $1")
        .bind(now)
        .execute(pool)
        .await?;
    Ok(())
}

pub async fn delete_session(pool: &PgPool, token_hash: &str) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM sessions WHERE token_hash = $1")
        .bind(token_hash)
        .execute(pool)
        .await?;
    Ok(())
}

pub async fn find_authenticated_user(
    pool: &PgPool,
    token_hash: &str,
    now: DateTime<Utc>,
) -> Result<Option<AuthUser>, sqlx::Error> {
    let row = sqlx::query(
        "SELECT u.id, u.email, u.timezone, u.seen_unlocks, u.is_public, u.public_slug, u.created_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = $1 AND s.expires_at > $2",
    )
    .bind(token_hash)
    .bind(now)
    .fetch_optional(pool)
    .await?;

    row.map(|row| {
        Ok(AuthUser {
            id: row.try_get("id")?,
            email: row.try_get("email")?,
            timezone: row.try_get("timezone")?,
            seen_unlocks: row.try_get("seen_unlocks")?,
            is_public: row.try_get("is_public")?,
            public_slug: row.try_get("public_slug")?,
            created_at: row.try_get("created_at")?,
        })
    })
    .transpose()
}

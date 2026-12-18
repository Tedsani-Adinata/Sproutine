use argon2::password_hash::rand_core::{OsRng, RngCore};
use chrono::{DateTime, Duration, Utc};
use sqlx::{PgPool, Row};
use uuid::Uuid;

use crate::application::auth::{
    AccountRepository, LoginAccount, PublicSettings, RegisterAccountError, Registration,
    UpdateAccountError, UpdateAccountPatch, resolve_public_settings,
};
use crate::application::models::UserDto;
use crate::infrastructure::{crypto, session};

pub struct PgAccountRepository {
    pool: PgPool,
}

impl PgAccountRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    async fn register_in_db(
        &self,
        user_id: Uuid,
        email: &str,
        password_hash: &str,
        timezone: &str,
        now: DateTime<Utc>,
        session_ttl_days: i64,
    ) -> Result<String, RegisterAccountError<sqlx::Error>> {
        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(RegisterAccountError::Storage)?;
        let insert_result = sqlx::query(
            "INSERT INTO users (id, email, password_hash, timezone, seen_unlocks, created_at)
             VALUES ($1, $2, $3, $4, $5, $6)",
        )
        .bind(user_id)
        .bind(email)
        .bind(password_hash)
        .bind(timezone)
        .bind(Vec::<String>::new())
        .bind(now)
        .execute(&mut *tx)
        .await;
        if let Err(error) = insert_result {
            if let sqlx::Error::Database(ref db_error) = error
                && db_error.code().as_deref() == Some("23505")
            {
                return Err(RegisterAccountError::EmailConflict);
            }
            return Err(RegisterAccountError::Storage(error));
        }

        let raw_token = crypto::generate_session_token();
        session::insert_session(
            &mut *tx,
            user_id,
            crypto::hash_session_token(&raw_token),
            now + Duration::days(session_ttl_days),
            now,
        )
        .await
        .map_err(RegisterAccountError::Storage)?;
        tx.commit().await.map_err(RegisterAccountError::Storage)?;
        Ok(raw_token)
    }

    async fn find_login_account_in_db(
        &self,
        email: &str,
    ) -> Result<Option<LoginAccount>, sqlx::Error> {
        let row = sqlx::query(
            "SELECT id, email, password_hash, timezone, seen_unlocks, is_public, public_slug, created_at
             FROM users
             WHERE email = $1",
        )
        .bind(email)
        .fetch_optional(&self.pool)
        .await?;

        row.map(|row| {
            Ok(LoginAccount {
                password_hash: row.try_get("password_hash")?,
                user: UserDto {
                    id: row.try_get("id")?,
                    email: row.try_get("email")?,
                    timezone: row.try_get("timezone")?,
                    seen_unlocks: row.try_get("seen_unlocks")?,
                    is_public: row.try_get("is_public")?,
                    public_slug: row.try_get("public_slug")?,
                    created_at: row.try_get("created_at")?,
                },
            })
        })
        .transpose()
    }
}

impl AccountRepository for PgAccountRepository {
    type Error = sqlx::Error;

    async fn register(
        &self,
        input: Registration,
    ) -> Result<String, RegisterAccountError<Self::Error>> {
        self.register_in_db(
            input.user_id,
            &input.email,
            &input.password_hash,
            &input.timezone,
            input.now,
            input.session_ttl_days,
        )
        .await
    }

    async fn find_login_account(&self, email: &str) -> Result<Option<LoginAccount>, Self::Error> {
        self.find_login_account_in_db(email).await
    }

    async fn update_account(
        &self,
        user_id: Uuid,
        patch: UpdateAccountPatch,
    ) -> Result<UserDto, UpdateAccountError<Self::Error>> {
        const MAX_AUTO_SLUG_ATTEMPTS: usize = 5;
        for attempt in 0..MAX_AUTO_SLUG_ATTEMPTS {
            let mut tx = self
                .pool
                .begin()
                .await
                .map_err(UpdateAccountError::Storage)?;

            let current_row = sqlx::query(
                "SELECT is_public, public_slug
                 FROM users
                 WHERE id = $1
                 FOR UPDATE",
            )
            .bind(user_id)
            .fetch_optional(&mut *tx)
            .await
            .map_err(UpdateAccountError::Storage)?;

            let Some(current_row) = current_row else {
                return Err(UpdateAccountError::Unauthorized);
            };

            let current = PublicSettings {
                is_public: current_row
                    .try_get("is_public")
                    .map_err(UpdateAccountError::Storage)?,
                slug: current_row
                    .try_get("public_slug")
                    .map_err(UpdateAccountError::Storage)?,
            };
            let next = resolve_public_settings(
                current,
                patch.is_public,
                patch.requested_slug.as_deref(),
                || {
                    let mut bytes = [0u8; 4];
                    OsRng.fill_bytes(&mut bytes);
                    format!("garden-{}", hex::encode(bytes))
                },
            );

            let update_result = sqlx::query(
                "UPDATE users
                 SET timezone = COALESCE($1, timezone),
                     seen_unlocks = COALESCE($2, seen_unlocks),
                     is_public = $3,
                     public_slug = $4
                 WHERE id = $5
                 RETURNING id, email, timezone, seen_unlocks, is_public, public_slug, created_at",
            )
            .bind(&patch.timezone)
            .bind(&patch.seen_unlocks)
            .bind(next.is_public)
            .bind(&next.slug)
            .bind(user_id)
            .fetch_optional(&mut *tx)
            .await;

            match update_result {
                Ok(Some(row)) => {
                    tx.commit().await.map_err(UpdateAccountError::Storage)?;
                    return Ok(UserDto {
                        id: row.try_get("id").map_err(UpdateAccountError::Storage)?,
                        email: row.try_get("email").map_err(UpdateAccountError::Storage)?,
                        timezone: row
                            .try_get("timezone")
                            .map_err(UpdateAccountError::Storage)?,
                        seen_unlocks: row
                            .try_get("seen_unlocks")
                            .map_err(UpdateAccountError::Storage)?,
                        is_public: row
                            .try_get("is_public")
                            .map_err(UpdateAccountError::Storage)?,
                        public_slug: row
                            .try_get("public_slug")
                            .map_err(UpdateAccountError::Storage)?,
                        created_at: row
                            .try_get("created_at")
                            .map_err(UpdateAccountError::Storage)?,
                    });
                }
                Ok(None) => return Err(UpdateAccountError::Unauthorized),
                Err(err) => {
                    if let sqlx::Error::Database(ref db_err) = err
                        && db_err.code().as_deref() == Some("23505")
                    {
                        if next.auto_generating && attempt + 1 < MAX_AUTO_SLUG_ATTEMPTS {
                            tx.rollback().await.map_err(UpdateAccountError::Storage)?;
                            continue;
                        }
                        return Err(UpdateAccountError::SlugConflict);
                    }
                    return Err(UpdateAccountError::Storage(err));
                }
            }
        }

        Err(UpdateAccountError::SlugAllocationFailed)
    }
}

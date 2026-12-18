use std::sync::Arc;

use chrono::{DateTime, Utc};
use sqlx::PgPool;

use crate::application::auth::AuthUser;
use crate::application::session::SessionStore;
use crate::config::AppConfig;
use crate::error::ApiError;
use crate::infrastructure::account::PgAccountRepository;
use crate::infrastructure::completions::PgCompletionRepository;
use crate::infrastructure::crypto::ArgonAuthCrypto;
use crate::infrastructure::habits::PgHabitRepository;
use crate::infrastructure::import::PgImportRepository;
use crate::infrastructure::public_garden::PgPublicGardenReader;
use crate::infrastructure::rate_limit::AuthRateLimiter;
use crate::infrastructure::session;

pub trait Clock: Send + Sync {
    fn now(&self) -> DateTime<Utc>;
}

pub struct SystemClock;

impl Clock for SystemClock {
    fn now(&self) -> DateTime<Utc> {
        Utc::now()
    }
}

pub struct FixedClock(pub DateTime<Utc>);

impl Clock for FixedClock {
    fn now(&self) -> DateTime<Utc> {
        self.0
    }
}

#[derive(Clone)]
pub struct AppState {
    pub db: PgPool,
    pub config: AppConfig,
    pub clock: Arc<dyn Clock>,
    pub rate_limiter: Arc<AuthRateLimiter>,
}

impl AppState {
    pub fn auth_crypto(&self) -> ArgonAuthCrypto {
        ArgonAuthCrypto
    }

    pub fn account_repository(&self) -> PgAccountRepository {
        PgAccountRepository::new(self.db.clone())
    }

    pub fn completion_repository(&self) -> PgCompletionRepository {
        PgCompletionRepository::new(self.db.clone())
    }

    pub fn habit_repository(&self) -> PgHabitRepository {
        PgHabitRepository::new(self.db.clone())
    }

    pub fn import_repository(&self) -> PgImportRepository {
        PgImportRepository::new(self.db.clone())
    }

    pub fn public_garden_reader(&self) -> PgPublicGardenReader {
        PgPublicGardenReader::new(self.db.clone())
    }

    pub fn new(db: PgPool, config: AppConfig) -> Self {
        let rate_limiter = Arc::new(AuthRateLimiter::new(
            config.auth_rate_limit_max,
            config.auth_rate_limit_window_secs,
        ));
        Self {
            db,
            config,
            clock: Arc::new(SystemClock),
            rate_limiter,
        }
    }

    pub fn with_clock(db: PgPool, config: AppConfig, clock: Arc<dyn Clock>) -> Self {
        let rate_limiter = Arc::new(AuthRateLimiter::new(
            config.auth_rate_limit_max,
            config.auth_rate_limit_window_secs,
        ));
        Self {
            db,
            config,
            clock,
            rate_limiter,
        }
    }
}

impl SessionStore for AppState {
    type Error = sqlx::Error;

    async fn prune(&self, now: DateTime<Utc>) -> Result<(), Self::Error> {
        session::prune_expired_sessions(&self.db, now).await
    }

    async fn insert(
        &self,
        user_id: uuid::Uuid,
        token_hash: String,
        expires_at: DateTime<Utc>,
        now: DateTime<Utc>,
    ) -> Result<(), Self::Error> {
        session::insert_session(&self.db, user_id, token_hash, expires_at, now).await
    }

    async fn find(
        &self,
        token_hash: &str,
        now: DateTime<Utc>,
    ) -> Result<Option<AuthUser>, Self::Error> {
        session::find_authenticated_user(&self.db, token_hash, now).await
    }

    async fn delete(&self, token_hash: &str) -> Result<(), Self::Error> {
        session::delete_session(&self.db, token_hash).await
    }
}

impl From<sqlx::Error> for ApiError {
    fn from(err: sqlx::Error) -> Self {
        tracing::error!(error = %err, "database error");
        Self::Internal(Box::new(err))
    }
}

use std::sync::Arc;

use chrono::{DateTime, Utc};
use sqlx::PgPool;

use crate::application::auth::AuthUser;
use crate::config::AppConfig;
use crate::infrastructure::account::PgAccountRepository;
use crate::infrastructure::completions::PgCompletionRepository;
use crate::infrastructure::habits::PgHabitRepository;
use crate::infrastructure::import::PgImportRepository;
use crate::infrastructure::public_garden::PgPublicGardenReader;
use crate::infrastructure::session;
use crate::rate_limit::AuthRateLimiter;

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
    pub async fn delete_session(&self, token_hash: &str) -> Result<(), sqlx::Error> {
        session::delete_session(&self.db, token_hash).await
    }

    pub async fn find_authenticated_user(
        &self,
        token_hash: &str,
        now: DateTime<Utc>,
    ) -> Result<Option<AuthUser>, sqlx::Error> {
        session::find_authenticated_user(&self.db, token_hash, now).await
    }

    pub async fn prune_expired_sessions(&self, now: DateTime<Utc>) -> Result<(), sqlx::Error> {
        session::prune_expired_sessions(&self.db, now).await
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

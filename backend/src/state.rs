use std::sync::Arc;

use chrono::{DateTime, Utc};
use sqlx::PgPool;

use crate::config::AppConfig;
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

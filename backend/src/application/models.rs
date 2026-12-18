use chrono::{DateTime, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::application::auth::AuthUser;
use crate::domain::write_rules::Schedule;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserDto {
    pub id: Uuid,
    pub email: String,
    pub timezone: String,
    pub seen_unlocks: Vec<String>,
    pub is_public: bool,
    pub public_slug: Option<String>,
    pub created_at: DateTime<Utc>,
}

impl From<AuthUser> for UserDto {
    fn from(user: AuthUser) -> Self {
        Self {
            id: user.id,
            email: user.email,
            timezone: user.timezone,
            seen_unlocks: user.seen_unlocks,
            is_public: user.is_public,
            public_slug: user.public_slug,
            created_at: user.created_at,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HabitDto {
    pub id: Uuid,
    pub name: String,
    pub plant_id: String,
    pub schedule: Schedule,
    pub start_date: NaiveDate,
    pub archived_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompletionDto {
    pub id: Uuid,
    pub habit_id: Uuid,
    pub date: NaiveDate,
    pub created_at: DateTime<Utc>,
}

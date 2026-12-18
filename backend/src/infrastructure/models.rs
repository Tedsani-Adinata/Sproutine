use chrono::{DateTime, NaiveDate, Utc};
use sqlx::postgres::PgRow;
use sqlx::types::Json as SqlxJson;
use sqlx::{FromRow, Row};
use uuid::Uuid;

use crate::application::models::{CompletionDto, HabitDto};
use crate::domain::write_rules::Schedule;

#[derive(Debug, sqlx::FromRow)]
pub struct HabitRow {
    pub id: Uuid,
    pub name: String,
    pub plant_id: String,
    pub schedule: SqlxJson<Schedule>,
    pub start_date: NaiveDate,
    pub archived_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

impl From<HabitRow> for HabitDto {
    fn from(row: HabitRow) -> Self {
        Self {
            id: row.id,
            name: row.name,
            plant_id: row.plant_id,
            schedule: row.schedule.0,
            start_date: row.start_date,
            archived_at: row.archived_at,
            created_at: row.created_at,
        }
    }
}

impl<'r> FromRow<'r, PgRow> for CompletionDto {
    fn from_row(row: &'r PgRow) -> Result<Self, sqlx::Error> {
        Ok(Self {
            id: row.try_get("id")?,
            habit_id: row.try_get("habit_id")?,
            date: row.try_get("date")?,
            created_at: row.try_get("created_at")?,
        })
    }
}

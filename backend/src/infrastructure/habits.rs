use chrono::{DateTime, Utc};
use sqlx::PgPool;
use sqlx::types::Json as SqlxJson;
use uuid::Uuid;

use crate::application::habits::{HabitPatch, HabitRepository, NewHabit};
use crate::application::models::HabitDto;
use crate::infrastructure::models::HabitRow;

pub struct PgHabitRepository {
    pool: PgPool,
}

impl PgHabitRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

impl HabitRepository for PgHabitRepository {
    type Error = sqlx::Error;

    async fn list(&self, user_id: Uuid) -> Result<Vec<HabitDto>, Self::Error> {
        let rows: Vec<HabitRow> = sqlx::query_as(
            "SELECT id, name, plant_id, schedule, start_date, archived_at, created_at
             FROM habits
             WHERE user_id = $1
             ORDER BY created_at ASC, id ASC",
        )
        .bind(user_id)
        .fetch_all(&self.pool)
        .await?;

        Ok(rows.into_iter().map(HabitDto::from).collect())
    }

    async fn insert(&self, habit: NewHabit) -> Result<HabitDto, Self::Error> {
        let row: HabitRow = sqlx::query_as(
            "INSERT INTO habits (id, user_id, name, plant_id, schedule, start_date, archived_at, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, NULL, $7)
             RETURNING id, name, plant_id, schedule, start_date, archived_at, created_at",
        )
        .bind(habit.id)
        .bind(habit.user_id)
        .bind(&habit.name)
        .bind(&habit.plant_id)
        .bind(SqlxJson(habit.schedule))
        .bind(habit.start_date)
        .bind(habit.now)
        .fetch_one(&self.pool)
        .await?;

        Ok(row.into())
    }

    async fn update(
        &self,
        user_id: Uuid,
        habit_id: Uuid,
        patch: HabitPatch,
    ) -> Result<Option<HabitDto>, Self::Error> {
        let mut tx = self.pool.begin().await?;
        let updated: Option<HabitRow> = sqlx::query_as(
            "UPDATE habits
             SET name = COALESCE($1, name),
                 plant_id = COALESCE($2, plant_id),
                 schedule = COALESCE($3, schedule)
             WHERE id = $4 AND user_id = $5
             RETURNING id, name, plant_id, schedule, start_date, archived_at, created_at",
        )
        .bind(patch.name)
        .bind(patch.plant_id)
        .bind(patch.schedule.map(SqlxJson))
        .bind(habit_id)
        .bind(user_id)
        .fetch_optional(&mut *tx)
        .await?;

        let Some(updated) = updated else {
            return Ok(None);
        };

        tx.commit().await?;
        Ok(Some(updated.into()))
    }

    async fn archive(
        &self,
        user_id: Uuid,
        habit_id: Uuid,
        now: DateTime<Utc>,
    ) -> Result<Option<HabitDto>, Self::Error> {
        let updated: Option<HabitRow> = sqlx::query_as(
            "UPDATE habits
             SET archived_at = COALESCE(archived_at, $1)
             WHERE id = $2 AND user_id = $3
             RETURNING id, name, plant_id, schedule, start_date, archived_at, created_at",
        )
        .bind(now)
        .bind(habit_id)
        .bind(user_id)
        .fetch_optional(&self.pool)
        .await?;

        Ok(updated.map(HabitDto::from))
    }
}

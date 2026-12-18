use chrono::{DateTime, NaiveDate, Utc};
use sqlx::PgPool;
use uuid::Uuid;

use crate::application::completions::{
    CompletionMutation, CompletionMutationResult, CompletionRepository, CompletionRepositoryError,
};
use crate::application::models::{CompletionDto, HabitDto};
use crate::domain::write_rules::WriteRuleError;
use crate::infrastructure::models::HabitRow;

pub struct PgCompletionRepository {
    pool: PgPool,
}

impl PgCompletionRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

impl CompletionRepository for PgCompletionRepository {
    type Error = sqlx::Error;

    async fn list(
        &self,
        user_id: Uuid,
        from: Option<NaiveDate>,
        to: Option<NaiveDate>,
    ) -> Result<Vec<CompletionDto>, Self::Error> {
        sqlx::query_as(
            "SELECT id, habit_id, date, created_at
             FROM completions
             WHERE user_id = $1
               AND ($2::DATE IS NULL OR date >= $2)
               AND ($3::DATE IS NULL OR date <= $3)
             ORDER BY date ASC, created_at ASC",
        )
        .bind(user_id)
        .bind(from)
        .bind(to)
        .fetch_all(&self.pool)
        .await
    }

    async fn mutate<F>(
        &self,
        user_id: Uuid,
        habit_id: Uuid,
        date: NaiveDate,
        now: DateTime<Utc>,
        mutation: CompletionMutation,
        validate: F,
    ) -> Result<Option<CompletionMutationResult>, CompletionRepositoryError<Self::Error>>
    where
        F: FnOnce(&HabitDto) -> Result<(), WriteRuleError> + Send,
    {
        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(CompletionRepositoryError::Storage)?;

        let habit: Option<HabitRow> = sqlx::query_as(
            "SELECT id, name, plant_id, schedule, start_date, archived_at, created_at
             FROM habits
             WHERE id = $1 AND user_id = $2
             FOR UPDATE",
        )
        .bind(habit_id)
        .bind(user_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(CompletionRepositoryError::Storage)?;

        let Some(habit) = habit else {
            return Ok(None);
        };
        let habit: HabitDto = habit.into();
        validate(&habit).map_err(CompletionRepositoryError::Rule)?;

        let result = match mutation {
            CompletionMutation::Put => {
                let completion: CompletionDto = sqlx::query_as(
                    "INSERT INTO completions (id, habit_id, user_id, date, created_at)
                     VALUES ($1, $2, $3, $4, $5)
                     ON CONFLICT (habit_id, date) DO UPDATE SET habit_id = completions.habit_id
                     RETURNING id, habit_id, date, created_at",
                )
                .bind(Uuid::new_v4())
                .bind(habit.id)
                .bind(user_id)
                .bind(date)
                .bind(now)
                .fetch_one(&mut *tx)
                .await
                .map_err(CompletionRepositoryError::Storage)?;
                CompletionMutationResult::Put(completion)
            }
            CompletionMutation::Delete => {
                sqlx::query(
                    "DELETE FROM completions
                     WHERE habit_id = $1 AND user_id = $2 AND date = $3",
                )
                .bind(habit.id)
                .bind(user_id)
                .bind(date)
                .execute(&mut *tx)
                .await
                .map_err(CompletionRepositoryError::Storage)?;
                CompletionMutationResult::Deleted
            }
        };

        tx.commit()
            .await
            .map_err(CompletionRepositoryError::Storage)?;
        Ok(Some(result))
    }
}

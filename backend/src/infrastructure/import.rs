use std::collections::HashSet;

use sqlx::types::Json as SqlxJson;
use sqlx::{PgPool, Row};
use uuid::Uuid;

use crate::application::import::{ImportPlan, ImportRepository, ImportResult, merge_seen_unlocks};
use crate::application::models::{CompletionDto, HabitDto, UserDto};
use crate::infrastructure::models::HabitRow;

pub struct PgImportRepository {
    pool: PgPool,
}

impl PgImportRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

impl ImportRepository for PgImportRepository {
    type Error = sqlx::Error;

    async fn import<F>(&self, user_id: Uuid, build_plan: F) -> Result<ImportResult, Self::Error>
    where
        F: FnOnce(&HashSet<Uuid>) -> ImportPlan + Send,
    {
        let mut tx = self.pool.begin().await?;

        // Recognize cloud-created UUIDv4 habits in a re-imported cloud backup.
        let existing_habit_ids: HashSet<Uuid> =
            sqlx::query_scalar("SELECT id FROM habits WHERE user_id = $1")
                .bind(user_id)
                .fetch_all(&mut *tx)
                .await?
                .into_iter()
                .collect();

        let plan = build_plan(&existing_habit_ids);
        let mut imported_habits = 0u64;
        let mut imported_completions = 0u64;

        for habit in plan.habits {
            let result = sqlx::query(
                "INSERT INTO habits (id, user_id, name, plant_id, schedule, start_date, archived_at, created_at)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                 ON CONFLICT (id) DO NOTHING",
            )
            .bind(habit.id)
            .bind(user_id)
            .bind(habit.name)
            .bind(habit.plant_id)
            .bind(SqlxJson(habit.schedule))
            .bind(habit.start_date)
            .bind(habit.archived_at)
            .bind(habit.created_at)
            .execute(&mut *tx)
            .await?;

            imported_habits += result.rows_affected();
        }

        for completion in plan.completions {
            let result = sqlx::query(
                "INSERT INTO completions (id, habit_id, user_id, date, created_at)
                 VALUES ($1, $2, $3, $4, $5)
                 ON CONFLICT (habit_id, date) DO NOTHING",
            )
            .bind(Uuid::new_v4())
            .bind(completion.habit_id)
            .bind(user_id)
            .bind(completion.date)
            .bind(completion.created_at)
            .execute(&mut *tx)
            .await?;

            imported_completions += result.rows_affected();
        }

        let current_unlocks: Vec<String> =
            sqlx::query_scalar("SELECT seen_unlocks FROM users WHERE id = $1 FOR UPDATE")
                .bind(user_id)
                .fetch_one(&mut *tx)
                .await?;
        let merged_unlocks = merge_seen_unlocks(current_unlocks, plan.extra_seen_unlocks);

        let user_row = sqlx::query(
            "UPDATE users
             SET timezone = COALESCE($1, timezone),
                 seen_unlocks = $2
             WHERE id = $3
             RETURNING id, email, timezone, seen_unlocks, is_public, public_slug, created_at",
        )
        .bind(plan.patch_timezone)
        .bind(&merged_unlocks)
        .bind(user_id)
        .fetch_one(&mut *tx)
        .await?;

        let habits: Vec<HabitRow> = sqlx::query_as(
            "SELECT id, name, plant_id, schedule, start_date, archived_at, created_at
             FROM habits
             WHERE user_id = $1
             ORDER BY created_at ASC, id ASC",
        )
        .bind(user_id)
        .fetch_all(&mut *tx)
        .await?;

        let completions: Vec<CompletionDto> = sqlx::query_as(
            "SELECT id, habit_id, date, created_at
             FROM completions
             WHERE user_id = $1
             ORDER BY date ASC, created_at ASC",
        )
        .bind(user_id)
        .fetch_all(&mut *tx)
        .await?;

        let updated_user = UserDto {
            id: user_row.try_get("id")?,
            email: user_row.try_get("email")?,
            timezone: user_row.try_get("timezone")?,
            seen_unlocks: user_row.try_get("seen_unlocks")?,
            is_public: user_row.try_get("is_public")?,
            public_slug: user_row.try_get("public_slug")?,
            created_at: user_row.try_get("created_at")?,
        };

        tx.commit().await?;

        Ok(ImportResult {
            imported_habits,
            imported_completions,
            habits: habits.into_iter().map(HabitDto::from).collect(),
            completions,
            user: updated_user,
        })
    }
}

use sqlx::{PgPool, Row};
use uuid::Uuid;

use crate::application::public_garden::{PublicGardenReader, PublicGardenSnapshot};
use crate::application::models::{CompletionDto, HabitDto};
use crate::infrastructure::models::HabitRow;

pub struct PgPublicGardenReader {
    pool: PgPool,
}

impl PgPublicGardenReader {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

impl PublicGardenReader for PgPublicGardenReader {
    type Error = sqlx::Error;

    async fn read_public_garden(
        &self,
        normalized_slug: &str,
    ) -> Result<Option<PublicGardenSnapshot>, Self::Error> {
        let mut tx = self.pool.begin().await?;
        sqlx::query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
            .execute(&mut *tx)
            .await?;

        let owner = sqlx::query(
            "SELECT id, timezone, public_slug
             FROM users
             WHERE public_slug = $1 AND is_public = TRUE",
        )
        .bind(normalized_slug)
        .fetch_optional(&mut *tx)
        .await?;

        let Some(owner) = owner else {
            return Ok(None);
        };

        let user_id: Uuid = owner.try_get("id")?;
        let timezone: String = owner.try_get("timezone")?;
        let stored_slug: String = owner.try_get("public_slug")?;

        let habit_rows: Vec<HabitRow> = sqlx::query_as(
            "SELECT id, name, plant_id, schedule, start_date, archived_at, created_at
             FROM habits
             WHERE user_id = $1 AND archived_at IS NULL
             ORDER BY created_at ASC, id ASC",
        )
        .bind(user_id)
        .fetch_all(&mut *tx)
        .await?;

        let completions: Vec<CompletionDto> = sqlx::query_as(
            "SELECT c.id, c.habit_id, c.date, c.created_at
             FROM completions c
             JOIN habits h ON h.id = c.habit_id
             WHERE c.user_id = $1 AND h.user_id = $1 AND h.archived_at IS NULL
             ORDER BY c.date ASC, c.created_at ASC",
        )
        .bind(user_id)
        .fetch_all(&mut *tx)
        .await?;

        tx.commit().await?;

        Ok(Some(PublicGardenSnapshot {
            slug: stored_slug,
            timezone,
            habits: habit_rows.into_iter().map(HabitDto::from).collect(),
            completions,
        }))
    }
}

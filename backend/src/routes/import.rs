use std::collections::{HashMap, HashSet};

use axum::Json;
use axum::extract::State;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::Row;
use sqlx::types::Json as SqlxJson;
use uuid::Uuid;

use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::models::{CompletionDto, HabitDto, HabitRow, UserDto};
use crate::state::AppState;
use crate::write_rules::{
    Schedule, parse_local_date, parse_timezone, validate_habit_name, validate_plant_id,
    validate_schedule,
};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportHabitPayload {
    pub id: String,
    pub name: String,
    pub plant_id: String,
    pub schedule: Schedule,
    pub start_date: String,
    pub archived_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportCompletionPayload {
    pub habit_id: String,
    pub date: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportSettingsPayload {
    pub timezone: Option<String>,
    pub seen_unlocks: Option<Vec<String>>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportRequest {
    pub habits: Vec<ImportHabitPayload>,
    pub completions: Vec<ImportCompletionPayload>,
    pub settings: Option<ImportSettingsPayload>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportResponse {
    pub imported_habits: u64,
    pub imported_completions: u64,
    pub habits: Vec<HabitDto>,
    pub completions: Vec<CompletionDto>,
    pub user: UserDto,
}

/// Deterministically derives a user-scoped UUID for an imported habit so repeated imports
/// by the same user are idempotent while different users never collide on primary keys.
fn scoped_import_habit_id(user_id: Uuid, raw_id: &str) -> Uuid {
    Uuid::new_v5(&user_id, format!("habit:{raw_id}").as_bytes())
}

pub async fn import_local_data(
    State(state): State<AppState>,
    user: AuthUser,
    Json(payload): Json<ImportRequest>,
) -> Result<Json<ImportResponse>, ApiError> {
    let mut validated_habits = Vec::with_capacity(payload.habits.len());

    for raw_habit in payload.habits {
        if raw_habit.id.trim().is_empty() {
            return Err(ApiError::bad_request("Imported habit ID cannot be empty."));
        }
        let name = validate_habit_name(&raw_habit.name).map_err(ApiError::bad_request)?;
        validate_plant_id(&raw_habit.plant_id).map_err(ApiError::bad_request)?;
        let schedule = validate_schedule(&raw_habit.schedule).map_err(ApiError::bad_request)?;
        let start_date = parse_local_date(&raw_habit.start_date).map_err(ApiError::bad_request)?;

        validated_habits.push((
            raw_habit.id,
            name,
            raw_habit.plant_id,
            schedule,
            start_date,
            raw_habit.archived_at,
            raw_habit.created_at,
        ));
    }

    let mut validated_completions = Vec::with_capacity(payload.completions.len());
    for raw_completion in payload.completions {
        let date = parse_local_date(&raw_completion.date).map_err(ApiError::bad_request)?;
        validated_completions.push((raw_completion.habit_id, date, raw_completion.created_at));
    }

    let mut patch_timezone: Option<String> = None;
    let mut extra_seen_unlocks: Vec<String> = Vec::new();

    if let Some(settings) = payload.settings {
        if let Some(tz) = settings.timezone {
            parse_timezone(&tz).map_err(ApiError::bad_request)?;
            patch_timezone = Some(tz.trim().to_string());
        }
        if let Some(unlocks) = settings.seen_unlocks {
            for plant_id in unlocks {
                validate_plant_id(&plant_id).map_err(ApiError::bad_request)?;
                if !extra_seen_unlocks.contains(&plant_id) {
                    extra_seen_unlocks.push(plant_id);
                }
            }
        }
    }

    let mut tx = state.db.begin().await?;

    // Preload this user's existing habit UUIDs so re-importing a cloud-exported backup
    // recognizes existing cloud-created UUIDv4 habits without duplicating them.
    let existing_habit_ids: HashSet<Uuid> =
        sqlx::query_scalar("SELECT id FROM habits WHERE user_id = $1")
            .bind(user.id)
            .fetch_all(&mut *tx)
            .await?
            .into_iter()
            .collect();

    let mut habit_id_map = HashMap::with_capacity(validated_habits.len());
    let mut imported_habits = 0u64;
    let mut imported_completions = 0u64;

    for (raw_id, name, plant_id, schedule, start_date, archived_at, created_at) in validated_habits
    {
        let mapped_id = match Uuid::parse_str(&raw_id) {
            Ok(parsed) if existing_habit_ids.contains(&parsed) => parsed,
            _ => scoped_import_habit_id(user.id, &raw_id),
        };
        habit_id_map.insert(raw_id, mapped_id);

        let result = sqlx::query(
            "INSERT INTO habits (id, user_id, name, plant_id, schedule, start_date, archived_at, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
             ON CONFLICT (id) DO NOTHING",
        )
        .bind(mapped_id)
        .bind(user.id)
        .bind(name)
        .bind(plant_id)
        .bind(SqlxJson(schedule))
        .bind(start_date)
        .bind(archived_at)
        .bind(created_at)
        .execute(&mut *tx)
        .await?;

        imported_habits += result.rows_affected();
    }

    for (raw_habit_id, date, created_at) in validated_completions {
        let Some(&mapped_habit_id) = habit_id_map.get(&raw_habit_id) else {
            continue;
        };

        let result = sqlx::query(
            "INSERT INTO completions (id, habit_id, user_id, date, created_at)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (habit_id, date) DO NOTHING",
        )
        .bind(Uuid::new_v4())
        .bind(mapped_habit_id)
        .bind(user.id)
        .bind(date)
        .bind(created_at)
        .execute(&mut *tx)
        .await?;

        imported_completions += result.rows_affected();
    }

    let current_unlocks: Vec<String> =
        sqlx::query_scalar("SELECT seen_unlocks FROM users WHERE id = $1 FOR UPDATE")
            .bind(user.id)
            .fetch_one(&mut *tx)
            .await?;

    let mut merged_unlocks = current_unlocks;
    for plant_id in extra_seen_unlocks {
        if !merged_unlocks.contains(&plant_id) {
            merged_unlocks.push(plant_id);
        }
    }

    let user_row = sqlx::query(
        "UPDATE users
         SET timezone = COALESCE($1, timezone),
             seen_unlocks = $2
         WHERE id = $3
         RETURNING id, email, timezone, seen_unlocks, is_public, public_slug, created_at",
    )
    .bind(patch_timezone)
    .bind(&merged_unlocks)
    .bind(user.id)
    .fetch_one(&mut *tx)
    .await?;

    let habits: Vec<HabitRow> = sqlx::query_as(
        "SELECT id, name, plant_id, schedule, start_date, archived_at, created_at
         FROM habits
         WHERE user_id = $1
         ORDER BY created_at ASC, id ASC",
    )
    .bind(user.id)
    .fetch_all(&mut *tx)
    .await?;

    let completions: Vec<CompletionDto> = sqlx::query_as(
        "SELECT id, habit_id, date, created_at
         FROM completions
         WHERE user_id = $1
         ORDER BY date ASC, created_at ASC",
    )
    .bind(user.id)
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

    Ok(Json(ImportResponse {
        imported_habits,
        imported_completions,
        habits: habits.into_iter().map(HabitDto::from).collect(),
        completions,
        user: updated_user,
    }))
}

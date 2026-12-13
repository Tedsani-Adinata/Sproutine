use axum::Json;
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::models::{CompletionDto, HabitRow};
use crate::state::AppState;
use crate::write_rules::{
    local_date_for_instant, parse_local_date, parse_timezone, validate_completion_mutation,
};

#[derive(Debug, Deserialize)]
pub struct CompletionsQuery {
    pub from: Option<String>,
    pub to: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct CompletionsListResponse {
    pub completions: Vec<CompletionDto>,
}

#[derive(Debug, Serialize)]
pub struct CompletionResponse {
    pub completion: CompletionDto,
}

pub async fn list_completions(
    State(state): State<AppState>,
    user: AuthUser,
    Query(query): Query<CompletionsQuery>,
) -> Result<Json<CompletionsListResponse>, ApiError> {
    let from = match query.from.as_deref() {
        Some(raw) if !raw.is_empty() => Some(parse_local_date(raw).map_err(ApiError::bad_request)?),
        _ => None,
    };
    let to = match query.to.as_deref() {
        Some(raw) if !raw.is_empty() => Some(parse_local_date(raw).map_err(ApiError::bad_request)?),
        _ => None,
    };

    let completions: Vec<CompletionDto> = sqlx::query_as(
        "SELECT id, habit_id, date, created_at
         FROM completions
         WHERE user_id = $1
           AND ($2::DATE IS NULL OR date >= $2)
           AND ($3::DATE IS NULL OR date <= $3)
         ORDER BY date ASC, created_at ASC",
    )
    .bind(user.id)
    .bind(from)
    .bind(to)
    .fetch_all(&state.db)
    .await?;

    Ok(Json(CompletionsListResponse { completions }))
}

pub async fn put_completion(
    State(state): State<AppState>,
    user: AuthUser,
    Path((habit_id, raw_date)): Path<(Uuid, String)>,
) -> Result<Json<CompletionResponse>, ApiError> {
    let date = parse_local_date(&raw_date).map_err(ApiError::bad_request)?;
    let user_tz = parse_timezone(&user.timezone).map_err(ApiError::bad_request)?;
    let now = state.clock.now();
    let today = local_date_for_instant(now, user_tz);

    let mut tx = state.db.begin().await?;

    let habit: Option<HabitRow> = sqlx::query_as(
        "SELECT id, name, plant_id, schedule, start_date, archived_at, created_at
         FROM habits
         WHERE id = $1 AND user_id = $2
         FOR UPDATE",
    )
    .bind(habit_id)
    .bind(user.id)
    .fetch_optional(&mut *tx)
    .await?;

    let Some(habit) = habit else {
        return Err(ApiError::not_found("Habit not found."));
    };

    validate_completion_mutation(
        &habit.schedule.0,
        habit.start_date,
        habit.archived_at.is_some(),
        date,
        today,
    )
    .map_err(ApiError::from_write_rule)?;

    let completion: CompletionDto = sqlx::query_as(
        "INSERT INTO completions (id, habit_id, user_id, date, created_at)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (habit_id, date) DO UPDATE SET habit_id = completions.habit_id
         RETURNING id, habit_id, date, created_at",
    )
    .bind(Uuid::new_v4())
    .bind(habit.id)
    .bind(user.id)
    .bind(date)
    .bind(now)
    .fetch_one(&mut *tx)
    .await?;

    tx.commit().await?;

    Ok(Json(CompletionResponse { completion }))
}

pub async fn delete_completion(
    State(state): State<AppState>,
    user: AuthUser,
    Path((habit_id, raw_date)): Path<(Uuid, String)>,
) -> Result<StatusCode, ApiError> {
    let date = parse_local_date(&raw_date).map_err(ApiError::bad_request)?;
    let user_tz = parse_timezone(&user.timezone).map_err(ApiError::bad_request)?;
    let today = local_date_for_instant(state.clock.now(), user_tz);

    let mut tx = state.db.begin().await?;

    let habit: Option<HabitRow> = sqlx::query_as(
        "SELECT id, name, plant_id, schedule, start_date, archived_at, created_at
         FROM habits
         WHERE id = $1 AND user_id = $2
         FOR UPDATE",
    )
    .bind(habit_id)
    .bind(user.id)
    .fetch_optional(&mut *tx)
    .await?;

    let Some(habit) = habit else {
        return Err(ApiError::not_found("Habit not found."));
    };

    validate_completion_mutation(
        &habit.schedule.0,
        habit.start_date,
        habit.archived_at.is_some(),
        date,
        today,
    )
    .map_err(ApiError::from_write_rule)?;

    sqlx::query(
        "DELETE FROM completions
         WHERE habit_id = $1 AND user_id = $2 AND date = $3",
    )
    .bind(habit.id)
    .bind(user.id)
    .bind(date)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;

    Ok(StatusCode::NO_CONTENT)
}

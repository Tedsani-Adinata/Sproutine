use axum::Json;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use serde::{Deserialize, Serialize};
use sqlx::types::Json as SqlxJson;
use uuid::Uuid;

use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::models::{HabitDto, HabitRow};
use crate::state::AppState;
use crate::write_rules::{
    Schedule, local_date_for_instant, parse_local_date, parse_timezone, validate_habit_name,
    validate_plant_id, validate_schedule,
};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateHabitRequest {
    pub name: String,
    pub plant_id: String,
    pub schedule: Schedule,
    pub start_date: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateHabitRequest {
    pub name: Option<String>,
    pub plant_id: Option<String>,
    pub schedule: Option<Schedule>,
}

#[derive(Debug, Serialize)]
pub struct HabitsListResponse {
    pub habits: Vec<HabitDto>,
}

#[derive(Debug, Serialize)]
pub struct HabitResponse {
    pub habit: HabitDto,
}

pub async fn list_habits(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<HabitsListResponse>, ApiError> {
    let rows: Vec<HabitRow> = sqlx::query_as(
        "SELECT id, name, plant_id, schedule, start_date, archived_at, created_at
         FROM habits
         WHERE user_id = $1
         ORDER BY created_at ASC, id ASC",
    )
    .bind(user.id)
    .fetch_all(&state.db)
    .await?;

    Ok(Json(HabitsListResponse {
        habits: rows.into_iter().map(HabitDto::from).collect(),
    }))
}

pub async fn create_habit(
    State(state): State<AppState>,
    user: AuthUser,
    Json(payload): Json<CreateHabitRequest>,
) -> Result<(StatusCode, Json<HabitResponse>), ApiError> {
    let name = validate_habit_name(&payload.name).map_err(ApiError::bad_request)?;
    validate_plant_id(&payload.plant_id).map_err(ApiError::bad_request)?;
    let schedule = validate_schedule(&payload.schedule).map_err(ApiError::bad_request)?;

    let now = state.clock.now();
    let user_tz = parse_timezone(&user.timezone).map_err(ApiError::bad_request)?;
    let start_date = match payload.start_date.as_deref() {
        Some(raw) => parse_local_date(raw).map_err(ApiError::bad_request)?,
        None => local_date_for_instant(now, user_tz),
    };
    let id = Uuid::new_v4();

    let row: HabitRow = sqlx::query_as(
        "INSERT INTO habits (id, user_id, name, plant_id, schedule, start_date, archived_at, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, NULL, $7)
         RETURNING id, name, plant_id, schedule, start_date, archived_at, created_at",
    )
    .bind(id)
    .bind(user.id)
    .bind(&name)
    .bind(&payload.plant_id)
    .bind(SqlxJson(schedule))
    .bind(start_date)
    .bind(now)
    .fetch_one(&state.db)
    .await?;

    Ok((
        StatusCode::CREATED,
        Json(HabitResponse { habit: row.into() }),
    ))
}

pub async fn update_habit(
    State(state): State<AppState>,
    user: AuthUser,
    Path(habit_id): Path<Uuid>,
    Json(payload): Json<UpdateHabitRequest>,
) -> Result<Json<HabitResponse>, ApiError> {
    let patch_name = match payload.name {
        Some(ref raw) => Some(validate_habit_name(raw).map_err(ApiError::bad_request)?),
        None => None,
    };
    let patch_plant_id = match payload.plant_id {
        Some(ref plant_id) => {
            validate_plant_id(plant_id).map_err(ApiError::bad_request)?;
            Some(plant_id.clone())
        }
        None => None,
    };
    let patch_schedule = match payload.schedule {
        Some(ref schedule) => Some(SqlxJson(
            validate_schedule(schedule).map_err(ApiError::bad_request)?,
        )),
        None => None,
    };

    let mut tx = state.db.begin().await?;
    let updated: Option<HabitRow> = sqlx::query_as(
        "UPDATE habits
         SET name = COALESCE($1, name),
             plant_id = COALESCE($2, plant_id),
             schedule = COALESCE($3, schedule)
         WHERE id = $4 AND user_id = $5
         RETURNING id, name, plant_id, schedule, start_date, archived_at, created_at",
    )
    .bind(patch_name)
    .bind(patch_plant_id)
    .bind(patch_schedule)
    .bind(habit_id)
    .bind(user.id)
    .fetch_optional(&mut *tx)
    .await?;

    let Some(updated) = updated else {
        return Err(ApiError::not_found("Habit not found."));
    };

    tx.commit().await?;

    Ok(Json(HabitResponse {
        habit: updated.into(),
    }))
}

pub async fn archive_habit(
    State(state): State<AppState>,
    user: AuthUser,
    Path(habit_id): Path<Uuid>,
) -> Result<Json<HabitResponse>, ApiError> {
    let now = state.clock.now();

    let updated: Option<HabitRow> = sqlx::query_as(
        "UPDATE habits
         SET archived_at = COALESCE(archived_at, $1)
         WHERE id = $2 AND user_id = $3
         RETURNING id, name, plant_id, schedule, start_date, archived_at, created_at",
    )
    .bind(now)
    .bind(habit_id)
    .bind(user.id)
    .fetch_optional(&state.db)
    .await?;

    let Some(updated) = updated else {
        return Err(ApiError::not_found("Habit not found."));
    };

    Ok(Json(HabitResponse {
        habit: updated.into(),
    }))
}

use axum::Json;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::application::habits::{
    CreateHabitCommand, HabitUseCaseError, archive_habit as archive_habit_use_case,
    create_habit as create_habit_use_case, list_habits as list_habits_use_case,
    update_habit as update_habit_use_case,
};
use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::infrastructure::habits::PgHabitRepository;
use crate::models::HabitDto;
use crate::state::AppState;
use crate::write_rules::Schedule;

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

fn map_habit_error<E: Into<ApiError>>(error: HabitUseCaseError<E>) -> ApiError {
    match error {
        HabitUseCaseError::Invalid(message) => ApiError::bad_request(message),
        HabitUseCaseError::NotFound => ApiError::not_found("Habit not found."),
        HabitUseCaseError::Repository(error) => error.into(),
    }
}

pub async fn list_habits(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<HabitsListResponse>, ApiError> {
    let repo = PgHabitRepository::new(state.db.clone());
    let habits = list_habits_use_case(&repo, user.id)
        .await
        .map_err(map_habit_error)?;
    Ok(Json(HabitsListResponse { habits }))
}

pub async fn create_habit(
    State(state): State<AppState>,
    user: AuthUser,
    Json(payload): Json<CreateHabitRequest>,
) -> Result<(StatusCode, Json<HabitResponse>), ApiError> {
    let repo = PgHabitRepository::new(state.db.clone());
    let habit = create_habit_use_case(
        &repo,
        user.id,
        &user.timezone,
        || state.clock.now(),
        CreateHabitCommand {
            name: payload.name,
            plant_id: payload.plant_id,
            schedule: payload.schedule,
            start_date: payload.start_date,
        },
    )
    .await
    .map_err(map_habit_error)?;

    Ok((StatusCode::CREATED, Json(HabitResponse { habit })))
}

pub async fn update_habit(
    State(state): State<AppState>,
    user: AuthUser,
    Path(habit_id): Path<Uuid>,
    Json(payload): Json<UpdateHabitRequest>,
) -> Result<Json<HabitResponse>, ApiError> {
    let repo = PgHabitRepository::new(state.db.clone());
    let habit = update_habit_use_case(
        &repo,
        user.id,
        habit_id,
        payload.name,
        payload.plant_id,
        payload.schedule,
    )
    .await
    .map_err(map_habit_error)?;

    Ok(Json(HabitResponse { habit }))
}

pub async fn archive_habit(
    State(state): State<AppState>,
    user: AuthUser,
    Path(habit_id): Path<Uuid>,
) -> Result<Json<HabitResponse>, ApiError> {
    let now = state.clock.now();
    let repo = PgHabitRepository::new(state.db.clone());
    let habit = archive_habit_use_case(&repo, user.id, habit_id, now)
        .await
        .map_err(map_habit_error)?;

    Ok(Json(HabitResponse { habit }))
}

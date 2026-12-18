use axum::Json;
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::application::completions::{
    CompletionMutation, CompletionMutationResult, CompletionUseCaseError,
    list_completions as list_completions_use_case, mutate_completion,
};
use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::infrastructure::completions::PgCompletionRepository;
use crate::models::CompletionDto;
use crate::state::AppState;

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

fn map_completion_error<E: Into<ApiError>>(error: CompletionUseCaseError<E>) -> ApiError {
    match error {
        CompletionUseCaseError::InvalidDate(message) => ApiError::bad_request(message),
        CompletionUseCaseError::InvalidMutation(error) => ApiError::from_write_rule(error),
        CompletionUseCaseError::NotFound => ApiError::not_found("Habit not found."),
        CompletionUseCaseError::Repository(error) => error.into(),
    }
}

pub async fn list_completions(
    State(state): State<AppState>,
    user: AuthUser,
    Query(query): Query<CompletionsQuery>,
) -> Result<Json<CompletionsListResponse>, ApiError> {
    let repo = PgCompletionRepository::new(state.db.clone());
    let completions = list_completions_use_case(
        &repo,
        user.id,
        query.from.as_deref(),
        query.to.as_deref(),
    )
    .await
    .map_err(map_completion_error)?;
    Ok(Json(CompletionsListResponse { completions }))
}

pub async fn put_completion(
    State(state): State<AppState>,
    user: AuthUser,
    Path((habit_id, raw_date)): Path<(Uuid, String)>,
) -> Result<Json<CompletionResponse>, ApiError> {
    let repo = PgCompletionRepository::new(state.db.clone());
    let result = mutate_completion(
        &repo,
        user.id,
        &user.timezone,
        habit_id,
        &raw_date,
        || state.clock.now(),
        CompletionMutation::Put,
    )
    .await
    .map_err(map_completion_error)?;

    let CompletionMutationResult::Put(completion) = result else {
        unreachable!("put mutation must return a completion");
    };
    Ok(Json(CompletionResponse { completion }))
}

pub async fn delete_completion(
    State(state): State<AppState>,
    user: AuthUser,
    Path((habit_id, raw_date)): Path<(Uuid, String)>,
) -> Result<StatusCode, ApiError> {
    let repo = PgCompletionRepository::new(state.db.clone());
    mutate_completion(
        &repo,
        user.id,
        &user.timezone,
        habit_id,
        &raw_date,
        || state.clock.now(),
        CompletionMutation::Delete,
    )
    .await
    .map_err(map_completion_error)?;
    Ok(StatusCode::NO_CONTENT)
}

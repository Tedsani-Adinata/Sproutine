use axum::Json;
use axum::extract::State;
use serde::Serialize;

use crate::application::import::{ImportUseCaseError, import_local_data as import_use_case};
use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::infrastructure::import::PgImportRepository;
use crate::models::{CompletionDto, HabitDto, UserDto};
use crate::state::AppState;

pub use crate::application::import::{
    ImportCompletionPayload, ImportHabitPayload, ImportRequest, ImportSettingsPayload,
};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportResponse {
    pub imported_habits: u64,
    pub imported_completions: u64,
    pub habits: Vec<HabitDto>,
    pub completions: Vec<CompletionDto>,
    pub user: UserDto,
}

pub async fn import_local_data(
    State(state): State<AppState>,
    user: AuthUser,
    Json(payload): Json<ImportRequest>,
) -> Result<Json<ImportResponse>, ApiError> {
    let repo = PgImportRepository::new(state.db.clone());
    let result = import_use_case(&repo, user.id, payload)
        .await
        .map_err(|error| match error {
            ImportUseCaseError::Invalid(message) => ApiError::bad_request(message),
            ImportUseCaseError::Repository(error) => error.into(),
        })?;

    Ok(Json(ImportResponse {
        imported_habits: result.imported_habits,
        imported_completions: result.imported_completions,
        habits: result.habits,
        completions: result.completions,
        user: result.user,
    }))
}

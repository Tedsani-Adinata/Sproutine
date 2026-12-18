use std::future::Future;

use chrono::{DateTime, NaiveDate, Utc};
use serde::Deserialize;
use uuid::Uuid;

use crate::application::models::{CompletionDto, HabitDto, UserDto};
use crate::domain::write_rules::{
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

pub struct ValidatedImportHabit {
    pub raw_id: String,
    pub name: String,
    pub plant_id: String,
    pub schedule: Schedule,
    pub start_date: NaiveDate,
    pub archived_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

pub struct ValidatedImportCompletion {
    pub raw_habit_id: String,
    pub date: NaiveDate,
    pub created_at: DateTime<Utc>,
}

pub struct ValidatedImport {
    pub habits: Vec<ValidatedImportHabit>,
    pub completions: Vec<ValidatedImportCompletion>,
    pub patch_timezone: Option<String>,
    pub extra_seen_unlocks: Vec<String>,
}

pub struct ImportResult {
    pub imported_habits: u64,
    pub imported_completions: u64,
    pub habits: Vec<HabitDto>,
    pub completions: Vec<CompletionDto>,
    pub user: UserDto,
}

pub trait ImportRepository: Sync {
    type Error;

    fn import(
        &self,
        user_id: Uuid,
        data: ValidatedImport,
    ) -> impl Future<Output = Result<ImportResult, Self::Error>> + Send;
}

pub enum ImportUseCaseError<E> {
    Invalid(&'static str),
    Repository(E),
}

/// A stable user-scoped ID keeps retries idempotent while avoiding cross-user collisions.
pub fn scoped_import_habit_id(user_id: Uuid, raw_id: &str) -> Uuid {
    Uuid::new_v5(&user_id, format!("habit:{raw_id}").as_bytes())
}

pub fn merge_seen_unlocks(current: Vec<String>, extra: Vec<String>) -> Vec<String> {
    let mut merged = current;
    for plant_id in extra {
        if !merged.contains(&plant_id) {
            merged.push(plant_id);
        }
    }
    merged
}

pub async fn import_local_data<R: ImportRepository>(
    repo: &R,
    user_id: Uuid,
    payload: ImportRequest,
) -> Result<ImportResult, ImportUseCaseError<R::Error>> {
    let mut validated_habits = Vec::with_capacity(payload.habits.len());

    for raw_habit in payload.habits {
        if raw_habit.id.trim().is_empty() {
            return Err(ImportUseCaseError::Invalid(
                "Imported habit ID cannot be empty.",
            ));
        }
        let name = validate_habit_name(&raw_habit.name).map_err(ImportUseCaseError::Invalid)?;
        validate_plant_id(&raw_habit.plant_id).map_err(ImportUseCaseError::Invalid)?;
        let schedule =
            validate_schedule(&raw_habit.schedule).map_err(ImportUseCaseError::Invalid)?;
        let start_date =
            parse_local_date(&raw_habit.start_date).map_err(ImportUseCaseError::Invalid)?;

        validated_habits.push(ValidatedImportHabit {
            raw_id: raw_habit.id,
            name,
            plant_id: raw_habit.plant_id,
            schedule,
            start_date,
            archived_at: raw_habit.archived_at,
            created_at: raw_habit.created_at,
        });
    }

    let mut validated_completions = Vec::with_capacity(payload.completions.len());
    for raw_completion in payload.completions {
        let date = parse_local_date(&raw_completion.date).map_err(ImportUseCaseError::Invalid)?;
        validated_completions.push(ValidatedImportCompletion {
            raw_habit_id: raw_completion.habit_id,
            date,
            created_at: raw_completion.created_at,
        });
    }

    let mut patch_timezone: Option<String> = None;
    let mut extra_seen_unlocks: Vec<String> = Vec::new();
    if let Some(settings) = payload.settings {
        if let Some(tz) = settings.timezone {
            parse_timezone(&tz).map_err(ImportUseCaseError::Invalid)?;
            patch_timezone = Some(tz.trim().to_string());
        }
        if let Some(unlocks) = settings.seen_unlocks {
            for plant_id in unlocks {
                validate_plant_id(&plant_id).map_err(ImportUseCaseError::Invalid)?;
                if !extra_seen_unlocks.contains(&plant_id) {
                    extra_seen_unlocks.push(plant_id);
                }
            }
        }
    }

    repo.import(
        user_id,
        ValidatedImport {
            habits: validated_habits,
            completions: validated_completions,
            patch_timezone,
            extra_seen_unlocks,
        },
    )
    .await
    .map_err(ImportUseCaseError::Repository)
}

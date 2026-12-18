use std::future::Future;

use chrono::{DateTime, NaiveDate, Utc};
use uuid::Uuid;

use crate::application::models::{CompletionDto, HabitDto};
use crate::domain::write_rules::{
    WriteRuleError, local_date_for_instant, parse_local_date, parse_timezone,
    validate_completion_mutation,
};

pub enum CompletionMutation {
    Put,
    Delete,
}

pub enum CompletionMutationResult {
    Put(CompletionDto),
    Deleted,
}

pub enum CompletionRepositoryError<E> {
    Rule(WriteRuleError),
    Storage(E),
}

pub trait CompletionRepository: Sync {
    type Error;

    fn list(
        &self,
        user_id: Uuid,
        from: Option<NaiveDate>,
        to: Option<NaiveDate>,
    ) -> impl Future<Output = Result<Vec<CompletionDto>, Self::Error>> + Send;

    fn mutate<F>(
        &self,
        user_id: Uuid,
        habit_id: Uuid,
        date: NaiveDate,
        now: DateTime<Utc>,
        mutation: CompletionMutation,
        validate: F,
    ) -> impl Future<
        Output = Result<Option<CompletionMutationResult>, CompletionRepositoryError<Self::Error>>,
    > + Send
    where
        F: FnOnce(&HabitDto) -> Result<(), WriteRuleError> + Send;
}

pub enum CompletionUseCaseError<E> {
    InvalidDate(&'static str),
    InvalidMutation(WriteRuleError),
    NotFound,
    Repository(E),
}

pub async fn list_completions<R: CompletionRepository>(
    repo: &R,
    user_id: Uuid,
    raw_from: Option<&str>,
    raw_to: Option<&str>,
) -> Result<Vec<CompletionDto>, CompletionUseCaseError<R::Error>> {
    let from = match raw_from {
        Some(raw) if !raw.is_empty() => {
            Some(parse_local_date(raw).map_err(CompletionUseCaseError::InvalidDate)?)
        }
        _ => None,
    };
    let to = match raw_to {
        Some(raw) if !raw.is_empty() => {
            Some(parse_local_date(raw).map_err(CompletionUseCaseError::InvalidDate)?)
        }
        _ => None,
    };
    repo.list(user_id, from, to)
        .await
        .map_err(CompletionUseCaseError::Repository)
}

pub async fn mutate_completion<R: CompletionRepository>(
    repo: &R,
    user_id: Uuid,
    user_timezone: &str,
    habit_id: Uuid,
    raw_date: &str,
    now: impl FnOnce() -> DateTime<Utc>,
    mutation: CompletionMutation,
) -> Result<CompletionMutationResult, CompletionUseCaseError<R::Error>> {
    let date = parse_local_date(raw_date).map_err(CompletionUseCaseError::InvalidDate)?;
    let user_tz = parse_timezone(user_timezone).map_err(CompletionUseCaseError::InvalidDate)?;
    let now = now();
    let today = local_date_for_instant(now, user_tz);

    repo.mutate(user_id, habit_id, date, now, mutation, move |habit| {
        validate_completion_mutation(
            &habit.schedule,
            habit.start_date,
            habit.archived_at.is_some(),
            date,
            today,
        )
    })
    .await
    .map_err(|error| match error {
        CompletionRepositoryError::Rule(error) => CompletionUseCaseError::InvalidMutation(error),
        CompletionRepositoryError::Storage(error) => CompletionUseCaseError::Repository(error),
    })?
    .ok_or(CompletionUseCaseError::NotFound)
}

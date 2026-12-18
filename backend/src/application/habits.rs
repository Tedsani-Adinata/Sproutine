use std::future::Future;

use chrono::{DateTime, NaiveDate, Utc};
use uuid::Uuid;

use crate::application::models::HabitDto;
use crate::domain::write_rules::{
    Schedule, local_date_for_instant, parse_local_date, parse_timezone, validate_habit_name,
    validate_plant_id, validate_schedule,
};

pub struct NewHabit {
    pub id: Uuid,
    pub user_id: Uuid,
    pub name: String,
    pub plant_id: String,
    pub schedule: Schedule,
    pub start_date: NaiveDate,
    pub now: DateTime<Utc>,
}

pub struct HabitPatch {
    pub name: Option<String>,
    pub plant_id: Option<String>,
    pub schedule: Option<Schedule>,
}

pub struct CreateHabitCommand {
    pub name: String,
    pub plant_id: String,
    pub schedule: Schedule,
    pub start_date: Option<String>,
}

pub trait HabitRepository: Sync {
    type Error;

    fn list(
        &self,
        user_id: Uuid,
    ) -> impl Future<Output = Result<Vec<HabitDto>, Self::Error>> + Send;
    fn insert(&self, habit: NewHabit)
    -> impl Future<Output = Result<HabitDto, Self::Error>> + Send;
    fn update(
        &self,
        user_id: Uuid,
        habit_id: Uuid,
        patch: HabitPatch,
    ) -> impl Future<Output = Result<Option<HabitDto>, Self::Error>> + Send;
    fn archive(
        &self,
        user_id: Uuid,
        habit_id: Uuid,
        now: DateTime<Utc>,
    ) -> impl Future<Output = Result<Option<HabitDto>, Self::Error>> + Send;
}

pub enum HabitUseCaseError<E> {
    Invalid(&'static str),
    NotFound,
    Repository(E),
}

pub async fn list_habits<R: HabitRepository>(
    repo: &R,
    user_id: Uuid,
) -> Result<Vec<HabitDto>, HabitUseCaseError<R::Error>> {
    repo.list(user_id)
        .await
        .map_err(HabitUseCaseError::Repository)
}

pub async fn create_habit<R: HabitRepository>(
    repo: &R,
    user_id: Uuid,
    user_timezone: &str,
    now: impl FnOnce() -> DateTime<Utc>,
    command: CreateHabitCommand,
) -> Result<HabitDto, HabitUseCaseError<R::Error>> {
    let name = validate_habit_name(&command.name).map_err(HabitUseCaseError::Invalid)?;
    validate_plant_id(&command.plant_id).map_err(HabitUseCaseError::Invalid)?;
    let schedule = validate_schedule(&command.schedule).map_err(HabitUseCaseError::Invalid)?;
    let now = now();
    let user_tz = parse_timezone(user_timezone).map_err(HabitUseCaseError::Invalid)?;
    let start_date = match command.start_date.as_deref() {
        Some(raw) => parse_local_date(raw).map_err(HabitUseCaseError::Invalid)?,
        None => local_date_for_instant(now, user_tz),
    };

    repo.insert(NewHabit {
        id: Uuid::new_v4(),
        user_id,
        name,
        plant_id: command.plant_id,
        schedule,
        start_date,
        now,
    })
    .await
    .map_err(HabitUseCaseError::Repository)
}

pub async fn update_habit<R: HabitRepository>(
    repo: &R,
    user_id: Uuid,
    habit_id: Uuid,
    name: Option<String>,
    plant_id: Option<String>,
    schedule: Option<Schedule>,
) -> Result<HabitDto, HabitUseCaseError<R::Error>> {
    let name = name
        .as_deref()
        .map(validate_habit_name)
        .transpose()
        .map_err(HabitUseCaseError::Invalid)?;
    if let Some(ref plant_id) = plant_id {
        validate_plant_id(plant_id).map_err(HabitUseCaseError::Invalid)?;
    }
    let schedule = schedule
        .as_ref()
        .map(validate_schedule)
        .transpose()
        .map_err(HabitUseCaseError::Invalid)?;

    repo.update(
        user_id,
        habit_id,
        HabitPatch {
            name,
            plant_id,
            schedule,
        },
    )
    .await
    .map_err(HabitUseCaseError::Repository)?
    .ok_or(HabitUseCaseError::NotFound)
}

pub async fn archive_habit<R: HabitRepository>(
    repo: &R,
    user_id: Uuid,
    habit_id: Uuid,
    now: DateTime<Utc>,
) -> Result<HabitDto, HabitUseCaseError<R::Error>> {
    repo.archive(user_id, habit_id, now)
        .await
        .map_err(HabitUseCaseError::Repository)?
        .ok_or(HabitUseCaseError::NotFound)
}

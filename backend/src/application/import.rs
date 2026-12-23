use std::collections::{HashMap, HashSet};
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

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PlannedImportHabit {
    pub id: Uuid,
    pub name: String,
    pub plant_id: String,
    pub schedule: Schedule,
    pub start_date: NaiveDate,
    pub archived_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PlannedImportCompletion {
    pub habit_id: Uuid,
    pub date: NaiveDate,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ImportPlan {
    pub habits: Vec<PlannedImportHabit>,
    pub completions: Vec<PlannedImportCompletion>,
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

    fn import<F>(
        &self,
        user_id: Uuid,
        build_plan: F,
    ) -> impl Future<Output = Result<ImportResult, Self::Error>> + Send
    where
        F: FnOnce(&HashSet<Uuid>) -> ImportPlan + Send;
}

pub enum ImportUseCaseError<E> {
    Invalid(&'static str),
    Repository(E),
}

/// A stable user-scoped ID keeps retries idempotent while avoiding cross-user collisions.
pub fn scoped_import_habit_id(user_id: Uuid, raw_id: &str) -> Uuid {
    Uuid::new_v5(&user_id, format!("habit:{raw_id}").as_bytes())
}

/// Reuses an existing cloud habit ID owned by the importing user on re-import;
/// otherwise maps the raw ID deterministically into the user's UUIDv5 namespace.
pub fn resolve_import_habit_id(
    user_id: Uuid,
    raw_id: &str,
    existing_habit_ids: &HashSet<Uuid>,
) -> Uuid {
    match Uuid::parse_str(raw_id) {
        Ok(parsed) if existing_habit_ids.contains(&parsed) => parsed,
        _ => scoped_import_habit_id(user_id, raw_id),
    }
}

/// Resolves habit IDs and drops completions whose habit is absent from the import batch.
pub fn plan_import(
    user_id: Uuid,
    data: ValidatedImport,
    existing_habit_ids: &HashSet<Uuid>,
) -> ImportPlan {
    let mut habit_id_map = HashMap::with_capacity(data.habits.len());
    let mut planned_habits = Vec::with_capacity(data.habits.len());

    for habit in data.habits {
        let mapped_id = resolve_import_habit_id(user_id, &habit.raw_id, existing_habit_ids);
        habit_id_map.insert(habit.raw_id, mapped_id);
        planned_habits.push(PlannedImportHabit {
            id: mapped_id,
            name: habit.name,
            plant_id: habit.plant_id,
            schedule: habit.schedule,
            start_date: habit.start_date,
            archived_at: habit.archived_at,
            created_at: habit.created_at,
        });
    }

    let mut planned_completions = Vec::with_capacity(data.completions.len());
    for completion in data.completions {
        let Some(&mapped_habit_id) = habit_id_map.get(&completion.raw_habit_id) else {
            continue;
        };
        planned_completions.push(PlannedImportCompletion {
            habit_id: mapped_habit_id,
            date: completion.date,
            created_at: completion.created_at,
        });
    }

    ImportPlan {
        habits: planned_habits,
        completions: planned_completions,
        patch_timezone: data.patch_timezone,
        extra_seen_unlocks: data.extra_seen_unlocks,
    }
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

    let validated = ValidatedImport {
        habits: validated_habits,
        completions: validated_completions,
        patch_timezone,
        extra_seen_unlocks,
    };

    repo.import(user_id, move |existing_habit_ids| {
        plan_import(user_id, validated, existing_habit_ids)
    })
    .await
    .map_err(ImportUseCaseError::Repository)
}

#[cfg(test)]
mod tests {
    use std::convert::Infallible;
    use std::sync::Mutex;

    use super::*;

    fn sample_time() -> DateTime<Utc> {
        "2026-03-10T08:00:00Z".parse().expect("valid timestamp")
    }

    fn sample_date(raw: &str) -> NaiveDate {
        NaiveDate::parse_from_str(raw, "%Y-%m-%d").expect("valid date")
    }

    #[test]
    fn resolves_existing_cloud_ids_and_isolates_local_or_foreign_ids_per_user() {
        let user_a = Uuid::new_v4();
        let user_b = Uuid::new_v4();
        let owned_cloud_id = Uuid::new_v4();
        let foreign_cloud_id = Uuid::new_v4();
        let existing = HashSet::from([owned_cloud_id]);

        assert_eq!(
            resolve_import_habit_id(user_a, &owned_cloud_id.to_string(), &existing),
            owned_cloud_id
        );
        assert_eq!(
            resolve_import_habit_id(user_a, &foreign_cloud_id.to_string(), &existing),
            scoped_import_habit_id(user_a, &foreign_cloud_id.to_string())
        );

        let local_a_first = resolve_import_habit_id(user_a, "local-1", &existing);
        let local_a_second = resolve_import_habit_id(user_a, "local-1", &existing);
        let local_b = resolve_import_habit_id(user_b, "local-1", &HashSet::new());

        assert_eq!(local_a_first, local_a_second);
        assert_ne!(local_a_first, local_b);
    }

    #[test]
    fn plan_import_maps_paired_completions_and_skips_orphans() {
        let user_id = Uuid::new_v4();
        let existing_cloud_id = Uuid::new_v4();
        let existing = HashSet::from([existing_cloud_id]);
        let now = sample_time();

        let plan = plan_import(
            user_id,
            ValidatedImport {
                habits: vec![
                    ValidatedImportHabit {
                        raw_id: "local-1".to_string(),
                        name: "Drink water".to_string(),
                        plant_id: "sunflower".to_string(),
                        schedule: Schedule::Daily,
                        start_date: sample_date("2026-03-01"),
                        archived_at: None,
                        created_at: now,
                    },
                    ValidatedImportHabit {
                        raw_id: existing_cloud_id.to_string(),
                        name: "Walk".to_string(),
                        plant_id: "daisy".to_string(),
                        schedule: Schedule::Daily,
                        start_date: sample_date("2026-03-02"),
                        archived_at: None,
                        created_at: now,
                    },
                ],
                completions: vec![
                    ValidatedImportCompletion {
                        raw_habit_id: "local-1".to_string(),
                        date: sample_date("2026-03-05"),
                        created_at: now,
                    },
                    ValidatedImportCompletion {
                        raw_habit_id: "missing-habit".to_string(),
                        date: sample_date("2026-03-06"),
                        created_at: now,
                    },
                    ValidatedImportCompletion {
                        raw_habit_id: existing_cloud_id.to_string(),
                        date: sample_date("2026-03-07"),
                        created_at: now,
                    },
                ],
                patch_timezone: Some("Asia/Jakarta".to_string()),
                extra_seen_unlocks: vec!["lavender".to_string()],
            },
            &existing,
        );

        assert_eq!(plan.habits.len(), 2);
        assert_eq!(plan.habits[0].id, scoped_import_habit_id(user_id, "local-1"));
        assert_eq!(plan.habits[1].id, existing_cloud_id);
        assert_eq!(plan.completions.len(), 2);
        assert_eq!(plan.completions[0].habit_id, plan.habits[0].id);
        assert_eq!(plan.completions[0].date, sample_date("2026-03-05"));
        assert_eq!(plan.completions[1].habit_id, existing_cloud_id);
        assert_eq!(plan.completions[1].date, sample_date("2026-03-07"));
    }

    struct FakeImportRepo {
        existing_ids: HashSet<Uuid>,
        captured_plans: Mutex<Vec<ImportPlan>>,
    }

    impl ImportRepository for FakeImportRepo {
        type Error = Infallible;

        async fn import<F>(&self, user_id: Uuid, build_plan: F) -> Result<ImportResult, Self::Error>
        where
            F: FnOnce(&HashSet<Uuid>) -> ImportPlan + Send,
        {
            let plan = build_plan(&self.existing_ids);
            let imported_habits = plan.habits.len() as u64;
            let imported_completions = plan.completions.len() as u64;
            self.captured_plans.lock().unwrap().push(plan);

            Ok(ImportResult {
                imported_habits,
                imported_completions,
                habits: Vec::new(),
                completions: Vec::new(),
                user: UserDto {
                    id: user_id,
                    email: "alice@example.com".to_string(),
                    timezone: "Asia/Jakarta".to_string(),
                    seen_unlocks: vec!["lavender".to_string()],
                    is_public: false,
                    public_slug: None,
                    created_at: sample_time(),
                },
            })
        }
    }

    #[tokio::test]
    async fn import_local_data_validates_and_builds_plan_without_postgres() {
        let user_id = Uuid::new_v4();
        let now = sample_time();
        let repo = FakeImportRepo {
            existing_ids: HashSet::new(),
            captured_plans: Mutex::new(Vec::new()),
        };

        let result = import_local_data(
            &repo,
            user_id,
            ImportRequest {
                habits: vec![ImportHabitPayload {
                    id: "local-1".to_string(),
                    name: "  Read  ".to_string(),
                    plant_id: "sunflower".to_string(),
                    schedule: Schedule::Weekdays { days: vec![5, 1, 1] },
                    start_date: "2026-03-01".to_string(),
                    archived_at: None,
                    created_at: now,
                }],
                completions: vec![
                    ImportCompletionPayload {
                        habit_id: "local-1".to_string(),
                        date: "2026-03-02".to_string(),
                        created_at: now,
                    },
                    ImportCompletionPayload {
                        habit_id: "orphan-habit".to_string(),
                        date: "2026-03-03".to_string(),
                        created_at: now,
                    },
                ],
                settings: Some(ImportSettingsPayload {
                    timezone: Some(" Asia/Jakarta ".to_string()),
                    seen_unlocks: Some(vec!["lavender".to_string(), "lavender".to_string()]),
                }),
            },
        )
        .await;

        let ok = match result {
            Ok(ok) => ok,
            Err(_) => panic!("valid import payload should succeed"),
        };
        assert_eq!(ok.imported_habits, 1);
        assert_eq!(ok.imported_completions, 1);

        let plans = repo.captured_plans.lock().unwrap();
        assert_eq!(plans.len(), 1);
        assert_eq!(plans[0].habits[0].name, "Read");
        assert_eq!(
            plans[0].habits[0].schedule,
            Schedule::Weekdays { days: vec![1, 5] }
        );
        assert_eq!(plans[0].patch_timezone.as_deref(), Some("Asia/Jakarta"));
        assert_eq!(plans[0].extra_seen_unlocks, vec!["lavender".to_string()]);
    }
}

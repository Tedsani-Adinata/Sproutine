use std::collections::BTreeSet;
use std::str::FromStr;

use chrono::{DateTime, Datelike, Duration, NaiveDate, Utc};
use chrono_tz::Tz;
use serde::{Deserialize, Serialize};

pub const MAX_HABIT_NAME_LEN: usize = 60;
pub const MIN_PUBLIC_SLUG_LEN: usize = 3;
pub const MAX_PUBLIC_SLUG_LEN: usize = 32;

const RESERVED_PUBLIC_SLUGS: &[&str] = &[
    "api",
    "habits",
    "collection",
    "stats",
    "settings",
    "share",
    "g",
    "garden",
    "admin",
    "login",
    "register",
    "health",
    "manifest",
    "sw",
];

pub const VALID_PLANT_IDS: &[&str] = &[
    "sunflower",
    "daisy",
    "lavender",
    "cactus",
    "rose",
    "lotus",
    "cherry_blossom",
    "bonsai",
];

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Schedule {
    Daily,
    Weekdays { days: Vec<u8> },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WriteRuleErrorCode {
    ArchivedHabit,
    OutsideBackfillWindow,
    NotScheduledDay,
}

impl WriteRuleErrorCode {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::ArchivedHabit => "ARCHIVED_HABIT",
            Self::OutsideBackfillWindow => "OUTSIDE_BACKFILL_WINDOW",
            Self::NotScheduledDay => "NOT_SCHEDULED_DAY",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WriteRuleError {
    pub code: WriteRuleErrorCode,
    pub message: &'static str,
}

pub fn validate_habit_name(raw: &str) -> Result<String, &'static str> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Habit name is required.");
    }
    if trimmed.chars().count() > MAX_HABIT_NAME_LEN {
        return Err("Habit name must be 60 characters or fewer.");
    }
    Ok(trimmed.to_string())
}

pub fn validate_plant_id(plant_id: &str) -> Result<(), &'static str> {
    if VALID_PLANT_IDS.contains(&plant_id) {
        Ok(())
    } else {
        Err("Unknown plant species ID.")
    }
}

pub fn validate_schedule(schedule: &Schedule) -> Result<Schedule, &'static str> {
    match schedule {
        Schedule::Daily => Ok(Schedule::Daily),
        Schedule::Weekdays { days } => {
            if days.is_empty() {
                return Err("Select at least one day of the week.");
            }
            let mut normalized = BTreeSet::new();
            for &day in days {
                if !(1..=7).contains(&day) {
                    return Err("Weekday values must be between 1 (Mon) and 7 (Sun).");
                }
                normalized.insert(day);
            }
            Ok(Schedule::Weekdays {
                days: normalized.into_iter().collect(),
            })
        }
    }
}

pub fn parse_timezone(tz: &str) -> Result<Tz, &'static str> {
    let trimmed = tz.trim();
    if trimmed.is_empty() {
        return Err("Invalid IANA timezone.");
    }
    Tz::from_str(trimmed).map_err(|_| "Invalid IANA timezone.")
}

/// Strictly parses a 4-digit YYYY-MM-DD local calendar date string (matching frontend LocalDate).
pub fn parse_local_date(raw: &str) -> Result<NaiveDate, &'static str> {
    let bytes = raw.as_bytes();
    if bytes.len() != 10
        || bytes[4] != b'-'
        || bytes[7] != b'-'
        || !bytes[0..4].iter().all(u8::is_ascii_digit)
        || !bytes[5..7].iter().all(u8::is_ascii_digit)
        || !bytes[8..10].iter().all(u8::is_ascii_digit)
    {
        return Err("Invalid date format. Expected YYYY-MM-DD.");
    }

    NaiveDate::parse_from_str(raw, "%Y-%m-%d")
        .map_err(|_| "Invalid date format. Expected YYYY-MM-DD.")
}

pub fn local_date_for_instant(instant: DateTime<Utc>, tz: Tz) -> NaiveDate {
    instant.with_timezone(&tz).date_naive()
}

pub fn is_scheduled_on_date(schedule: &Schedule, start_date: NaiveDate, date: NaiveDate) -> bool {
    if date < start_date {
        return false;
    }

    match schedule {
        Schedule::Daily => true,
        Schedule::Weekdays { days } => {
            if days.is_empty() {
                return false;
            }
            let iso_weekday = date.weekday().number_from_monday() as u8;
            days.contains(&iso_weekday)
        }
    }
}

pub fn is_within_backfill_window(date: NaiveDate, today: NaiveDate) -> bool {
    let yesterday = today - Duration::days(1);
    date == today || date == yesterday
}

pub fn validate_completion_mutation(
    schedule: &Schedule,
    start_date: NaiveDate,
    archived: bool,
    date: NaiveDate,
    today: NaiveDate,
) -> Result<(), WriteRuleError> {
    if archived {
        return Err(WriteRuleError {
            code: WriteRuleErrorCode::ArchivedHabit,
            message: "Cannot modify completions for an archived habit.",
        });
    }

    if !is_within_backfill_window(date, today) {
        return Err(WriteRuleError {
            code: WriteRuleErrorCode::OutsideBackfillWindow,
            message: "Completions can only be changed for today or yesterday.",
        });
    }

    if !is_scheduled_on_date(schedule, start_date, date) {
        return Err(WriteRuleError {
            code: WriteRuleErrorCode::NotScheduledDay,
            message: "Completions can only be recorded on scheduled days on or after the habit start date.",
        });
    }

    Ok(())
}

pub fn validate_public_slug(raw: &str) -> Result<String, &'static str> {
    let normalized = raw.trim().to_ascii_lowercase();
    if normalized.len() < MIN_PUBLIC_SLUG_LEN || normalized.len() > MAX_PUBLIC_SLUG_LEN {
        return Err("Public garden slug must be between 3 and 32 characters.");
    }
    if normalized.starts_with('-')
        || normalized.ends_with('-')
        || normalized.contains("--")
        || !normalized
            .bytes()
            .all(|b| matches!(b, b'a'..=b'z' | b'0'..=b'9' | b'-'))
    {
        return Err(
            "Public garden slug can only use lowercase letters, numbers, and single hyphens.",
        );
    }
    if RESERVED_PUBLIC_SLUGS.contains(&normalized.as_str()) {
        return Err("That public garden slug is reserved. Please choose another.");
    }
    Ok(normalized)
}

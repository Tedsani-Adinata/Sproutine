use chrono::{DateTime, NaiveDate, Utc};
use serde::Deserialize;

use sproutine_backend::write_rules::{
    Schedule, local_date_for_instant, parse_timezone, validate_completion_mutation,
};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SharedFixture {
    timezone_rollover_cases: Vec<TimezoneRolloverCase>,
    completion_validation_cases: Vec<CompletionValidationCase>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TimezoneRolloverCase {
    name: String,
    instant_iso: String,
    timezone: String,
    expected_local_date: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CompletionValidationCase {
    name: String,
    schedule: Schedule,
    start_date: NaiveDate,
    archived: bool,
    today: NaiveDate,
    date: NaiveDate,
    expected_ok: bool,
    expected_code: Option<String>,
}

#[test]
fn matches_shared_write_rules_fixture() {
    let raw = include_str!("../../shared/fixtures/write-rules.json");
    let fixture: SharedFixture =
        serde_json::from_str(raw).expect("shared write-rules.json must parse");

    for case in fixture.timezone_rollover_cases {
        let instant: DateTime<Utc> = case
            .instant_iso
            .parse()
            .expect("fixture instantIso must parse");
        let tz = parse_timezone(&case.timezone).expect("fixture timezone must be valid");
        let actual = local_date_for_instant(instant, tz)
            .format("%Y-%m-%d")
            .to_string();
        assert_eq!(
            actual, case.expected_local_date,
            "timezone rollover mismatch for case: {}",
            case.name
        );
    }

    for case in fixture.completion_validation_cases {
        let result = validate_completion_mutation(
            &case.schedule,
            case.start_date,
            case.archived,
            case.date,
            case.today,
        );
        assert_eq!(
            result.is_ok(),
            case.expected_ok,
            "validation ok mismatch for case: {}",
            case.name
        );
        if let Err(err) = result {
            assert_eq!(
                Some(err.code.as_str().to_string()),
                case.expected_code,
                "validation error code mismatch for case: {}",
                case.name
            );
        }
    }
}

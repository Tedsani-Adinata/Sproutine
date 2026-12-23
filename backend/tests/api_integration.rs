use std::sync::Arc;

use axum::body::Body;
use axum::http::{Method, Request, Response, StatusCode, header};
use chrono::{DateTime, Utc};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use sqlx::PgPool;
use tower::ServiceExt;

use sproutine_backend::application::auth::{AccountRepository, RegisterAccountError, Registration};
use sproutine_backend::application::session::prepare_session;
use sproutine_backend::build_router;
use sproutine_backend::config::AppConfig;
use sproutine_backend::infrastructure::account::PgAccountRepository;
use sproutine_backend::state::{AppState, FixedClock};

fn make_app(pool: PgPool, fixed_utc: &str, rate_limit_max: usize) -> axum::Router {
    let mut config = AppConfig::for_testing();
    config.auth_rate_limit_max = rate_limit_max;
    let instant: DateTime<Utc> = fixed_utc.parse().expect("valid test timestamp");
    let state = AppState::with_clock(pool, config, Arc::new(FixedClock(instant)));
    build_router(state)
}

async fn send(
    app: &axum::Router,
    method: Method,
    uri: &str,
    cookie: Option<&str>,
    body: Option<Value>,
) -> (StatusCode, Option<String>, Value) {
    let mut builder = Request::builder().method(method).uri(uri);
    if let Some(cookie_val) = cookie {
        builder = builder.header(header::COOKIE, cookie_val);
    }
    let req = if let Some(json_body) = body {
        builder
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(json_body.to_string()))
            .unwrap()
    } else {
        builder.body(Body::empty()).unwrap()
    };

    let response: Response<Body> = app.clone().oneshot(req).await.unwrap();
    let status = response.status();
    let set_cookie = response
        .headers()
        .get(header::SET_COOKIE)
        .and_then(|v| v.to_str().ok())
        .map(ToString::to_string);

    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    let parsed = if bytes.is_empty() {
        Value::Null
    } else {
        serde_json::from_slice(&bytes).unwrap_or(Value::Null)
    };

    (status, set_cookie, parsed)
}

fn extract_cookie_pair(set_cookie: &str) -> String {
    set_cookie.split(';').next().unwrap_or_default().to_string()
}

async fn register_user(app: &axum::Router, email: &str, password: &str, timezone: &str) -> String {
    let (status, set_cookie, _) = send(
        app,
        Method::POST,
        "/api/auth/register",
        None,
        Some(json!({
            "email": email,
            "password": password,
            "timezone": timezone,
        })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    let raw = set_cookie.expect("register must set session cookie");
    assert!(raw.contains("HttpOnly"));
    assert!(raw.contains("SameSite=Lax"));
    extract_cookie_pair(&raw)
}

#[sqlx::test(migrations = "./migrations")]
async fn auth_register_login_me_patch_logout_and_rate_limit(pool: PgPool) {
    let app = make_app(pool, "2026-03-10T10:00:00Z", 5);

    // Unauthenticated /api/me fails
    let (status, _, _) = send(&app, Method::GET, "/api/me", None, None).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);

    // Register succeeds and returns cookie
    let cookie = register_user(&app, "Alice@Example.com", "strong-pass-123", "Asia/Jakarta").await;

    // Duplicate email rejected with 409
    let (dup_status, _, _) = send(
        &app,
        Method::POST,
        "/api/auth/register",
        None,
        Some(json!({
            "email": "alice@example.com",
            "password": "another-strong-password",
        })),
    )
    .await;
    assert_eq!(dup_status, StatusCode::CONFLICT);

    // /api/me returns normalized email & timezone
    let (me_status, _, me_body) = send(&app, Method::GET, "/api/me", Some(&cookie), None).await;
    assert_eq!(me_status, StatusCode::OK);
    assert_eq!(me_body["user"]["email"], "alice@example.com");
    assert_eq!(me_body["user"]["timezone"], "Asia/Jakarta");

    // PATCH /api/me updates timezone and seenUnlocks
    let (patch_status, _, patch_body) = send(
        &app,
        Method::PATCH,
        "/api/me",
        Some(&cookie),
        Some(json!({
            "timezone": "UTC",
            "seenUnlocks": ["lavender", "lavender", "cactus"],
        })),
    )
    .await;
    assert_eq!(patch_status, StatusCode::OK);
    assert_eq!(patch_body["user"]["timezone"], "UTC");
    assert_eq!(
        patch_body["user"]["seenUnlocks"],
        json!(["lavender", "cactus"])
    );

    // Logout revokes session
    let (logout_status, clear_cookie, _) =
        send(&app, Method::POST, "/api/auth/logout", Some(&cookie), None).await;
    assert_eq!(logout_status, StatusCode::NO_CONTENT);
    assert!(clear_cookie.unwrap().contains("Max-Age=0"));

    let (after_logout, _, _) = send(&app, Method::GET, "/api/me", Some(&cookie), None).await;
    assert_eq!(after_logout, StatusCode::UNAUTHORIZED);

    // Wrong password fails
    let (bad_login, _, _) = send(
        &app,
        Method::POST,
        "/api/auth/login",
        None,
        Some(json!({ "email": "alice@example.com", "password": "wrong-password" })),
    )
    .await;
    assert_eq!(bad_login, StatusCode::UNAUTHORIZED);

    // Valid login succeeds
    let (good_login, login_cookie, _) = send(
        &app,
        Method::POST,
        "/api/auth/login",
        None,
        Some(json!({ "email": "ALICE@example.com", "password": "strong-pass-123" })),
    )
    .await;
    assert_eq!(good_login, StatusCode::OK);
    let session2 = extract_cookie_pair(&login_cookie.unwrap());
    let (me2, _, _) = send(&app, Method::GET, "/api/me", Some(&session2), None).await;
    assert_eq!(me2, StatusCode::OK);

    // Exceeding auth rate limit returns 429
    for _ in 0..4 {
        let _ = send(
            &app,
            Method::POST,
            "/api/auth/login",
            None,
            Some(json!({ "email": "alice@example.com", "password": "wrong-password" })),
        )
        .await;
    }
    let (limited_status, _, limited_body) = send(
        &app,
        Method::POST,
        "/api/auth/login",
        None,
        Some(json!({ "email": "alice@example.com", "password": "wrong-password" })),
    )
    .await;
    assert_eq!(limited_status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(limited_body["code"], "RATE_LIMITED");
}

#[sqlx::test(migrations = "./migrations")]
async fn habits_completions_idempotency_and_write_rule_enforcement(pool: PgPool) {
    // 2026-03-10T17:30:00Z is 2026-03-11 00:30 WIB (Wednesday, ISO weekday 3) in Asia/Jakarta!
    let app = make_app(pool, "2026-03-10T17:30:00Z", 50);
    let cookie = register_user(&app, "gardener@example.com", "password123", "Asia/Jakarta").await;

    // Create weekday habit (Mon=1, Wed=3, Fri=5) starting 2026-03-01
    let (create_status, _, create_body) = send(
        &app,
        Method::POST,
        "/api/habits",
        Some(&cookie),
        Some(json!({
            "name": "  Morning run  ",
            "plantId": "sunflower",
            "schedule": { "type": "weekdays", "days": [5, 1, 3] },
            "startDate": "2026-03-01",
        })),
    )
    .await;
    assert_eq!(create_status, StatusCode::CREATED);
    assert_eq!(create_body["habit"]["name"], "Morning run");
    assert_eq!(create_body["habit"]["schedule"]["days"], json!([1, 3, 5]));
    let habit_id = create_body["habit"]["id"].as_str().unwrap().to_string();

    // Today in Asia/Jakarta is Wed 2026-03-11 (scheduled) -> PUT succeeds & is idempotent
    let (put1, _, c1) = send(
        &app,
        Method::PUT,
        &format!("/api/habits/{habit_id}/completions/2026-03-11"),
        Some(&cookie),
        None,
    )
    .await;
    assert_eq!(put1, StatusCode::OK);
    let (put2, _, c2) = send(
        &app,
        Method::PUT,
        &format!("/api/habits/{habit_id}/completions/2026-03-11"),
        Some(&cookie),
        None,
    )
    .await;
    assert_eq!(put2, StatusCode::OK);
    assert_eq!(c1["completion"]["id"], c2["completion"]["id"]);

    // Yesterday in Asia/Jakarta is Tue 2026-03-10 (NOT scheduled) -> rejected
    let (unsched, _, unsched_body) = send(
        &app,
        Method::PUT,
        &format!("/api/habits/{habit_id}/completions/2026-03-10"),
        Some(&cookie),
        None,
    )
    .await;
    assert_eq!(unsched, StatusCode::BAD_REQUEST);
    assert_eq!(unsched_body["code"], "NOT_SCHEDULED_DAY");

    // Mon 2026-03-09 is scheduled, but 2 days before Wed 2026-03-11 -> outside backfill window
    let (too_old, _, too_old_body) = send(
        &app,
        Method::PUT,
        &format!("/api/habits/{habit_id}/completions/2026-03-09"),
        Some(&cookie),
        None,
    )
    .await;
    assert_eq!(too_old, StatusCode::BAD_REQUEST);
    assert_eq!(too_old_body["code"], "OUTSIDE_BACKFILL_WINDOW");

    // GET /api/completions with date range returns the 1 completion
    let (list_status, _, list_body) = send(
        &app,
        Method::GET,
        "/api/completions?from=2026-03-01&to=2026-03-31",
        Some(&cookie),
        None,
    )
    .await;
    assert_eq!(list_status, StatusCode::OK);
    assert_eq!(list_body["completions"].as_array().unwrap().len(), 1);

    // DELETE completion is idempotent
    let (del1, _, _) = send(
        &app,
        Method::DELETE,
        &format!("/api/habits/{habit_id}/completions/2026-03-11"),
        Some(&cookie),
        None,
    )
    .await;
    assert_eq!(del1, StatusCode::NO_CONTENT);
    let (del2, _, _) = send(
        &app,
        Method::DELETE,
        &format!("/api/habits/{habit_id}/completions/2026-03-11"),
        Some(&cookie),
        None,
    )
    .await;
    assert_eq!(del2, StatusCode::NO_CONTENT);

    // Re-add, then archive -> further completions rejected with ARCHIVED_HABIT while history stays
    let (put3, _, _) = send(
        &app,
        Method::PUT,
        &format!("/api/habits/{habit_id}/completions/2026-03-11"),
        Some(&cookie),
        None,
    )
    .await;
    assert_eq!(put3, StatusCode::OK);

    let (arch_status, _, arch_body) = send(
        &app,
        Method::POST,
        &format!("/api/habits/{habit_id}/archive"),
        Some(&cookie),
        None,
    )
    .await;
    assert_eq!(arch_status, StatusCode::OK);
    assert!(!arch_body["habit"]["archivedAt"].is_null());

    let (after_arch, _, after_arch_body) = send(
        &app,
        Method::DELETE,
        &format!("/api/habits/{habit_id}/completions/2026-03-11"),
        Some(&cookie),
        None,
    )
    .await;
    assert_eq!(after_arch, StatusCode::BAD_REQUEST);
    assert_eq!(after_arch_body["code"], "ARCHIVED_HABIT");
}

#[sqlx::test(migrations = "./migrations")]
async fn enforces_strict_user_isolation_between_user_a_and_user_b(pool: PgPool) {
    let app = make_app(pool, "2026-03-10T10:00:00Z", 50);
    let cookie_a = register_user(&app, "user-a@example.com", "password123", "UTC").await;
    let cookie_b = register_user(&app, "user-b@example.com", "password123", "UTC").await;

    // User A creates a habit and completes today
    let (_, _, created) = send(
        &app,
        Method::POST,
        "/api/habits",
        Some(&cookie_a),
        Some(json!({
            "name": "Secret journal",
            "plantId": "daisy",
            "schedule": { "type": "daily" },
            "startDate": "2026-03-10",
        })),
    )
    .await;
    let habit_a_id = created["habit"]["id"].as_str().unwrap();

    let (comp_status, _, _) = send(
        &app,
        Method::PUT,
        &format!("/api/habits/{habit_a_id}/completions/2026-03-10"),
        Some(&cookie_a),
        None,
    )
    .await;
    assert_eq!(comp_status, StatusCode::OK);

    // User B sees 0 habits and 0 completions
    let (_, _, b_habits) = send(&app, Method::GET, "/api/habits", Some(&cookie_b), None).await;
    assert_eq!(b_habits["habits"].as_array().unwrap().len(), 0);

    let (_, _, b_comps) = send(&app, Method::GET, "/api/completions", Some(&cookie_b), None).await;
    assert_eq!(b_comps["completions"].as_array().unwrap().len(), 0);

    // User B cannot PATCH, archive, complete, or delete User A's habit/completion
    let (patch_b, _, _) = send(
        &app,
        Method::PATCH,
        &format!("/api/habits/{habit_a_id}"),
        Some(&cookie_b),
        Some(json!({ "name": "Hacked" })),
    )
    .await;
    assert_eq!(patch_b, StatusCode::NOT_FOUND);

    let (arch_b, _, _) = send(
        &app,
        Method::POST,
        &format!("/api/habits/{habit_a_id}/archive"),
        Some(&cookie_b),
        None,
    )
    .await;
    assert_eq!(arch_b, StatusCode::NOT_FOUND);

    let (put_b, _, _) = send(
        &app,
        Method::PUT,
        &format!("/api/habits/{habit_a_id}/completions/2026-03-10"),
        Some(&cookie_b),
        None,
    )
    .await;
    assert_eq!(put_b, StatusCode::NOT_FOUND);

    let (del_b, _, _) = send(
        &app,
        Method::DELETE,
        &format!("/api/habits/{habit_a_id}/completions/2026-03-10"),
        Some(&cookie_b),
        None,
    )
    .await;
    assert_eq!(del_b, StatusCode::NOT_FOUND);

    // Confirm User A's habit & completion remain completely untouched
    let (_, _, a_habits) = send(&app, Method::GET, "/api/habits", Some(&cookie_a), None).await;
    assert_eq!(a_habits["habits"][0]["name"], "Secret journal");
    assert!(a_habits["habits"][0]["archivedAt"].is_null());

    let (_, _, a_comps) = send(&app, Method::GET, "/api/completions", Some(&cookie_a), None).await;
    assert_eq!(a_comps["completions"].as_array().unwrap().len(), 1);
}

#[sqlx::test(migrations = "./migrations")]
async fn local_import_is_idempotent_across_repeated_runs_and_isolated_per_user(pool: PgPool) {
    let app = make_app(pool, "2026-03-10T10:00:00Z", 50);
    let cookie_a = register_user(&app, "import-a@example.com", "password123", "UTC").await;
    let cookie_b = register_user(&app, "import-b@example.com", "password123", "UTC").await;

    let payload = json!({
        "habits": [
            {
                "id": "local-habit-1",
                "name": "Drink water",
                "plantId": "sunflower",
                "schedule": { "type": "daily" },
                "startDate": "2026-03-01",
                "archivedAt": null,
                "createdAt": "2026-03-01T07:00:00Z"
            }
        ],
        "completions": [
            {
                "habitId": "local-habit-1",
                "date": "2026-03-01",
                "createdAt": "2026-03-01T08:00:00Z"
            },
            {
                "habitId": "local-habit-1",
                "date": "2026-03-02",
                "createdAt": "2026-03-02T08:00:00Z"
            }
        ],
        "settings": {
            "timezone": "Asia/Jakarta",
            "seenUnlocks": ["lavender"]
        }
    });

    // First import inserts 1 habit and 2 completions
    let (status1, _, body1) = send(
        &app,
        Method::POST,
        "/api/import",
        Some(&cookie_a),
        Some(payload.clone()),
    )
    .await;
    assert_eq!(status1, StatusCode::OK);
    assert_eq!(body1["importedHabits"], 1);
    assert_eq!(body1["importedCompletions"], 2);
    assert_eq!(body1["habits"].as_array().unwrap().len(), 1);
    assert_eq!(body1["completions"].as_array().unwrap().len(), 2);
    assert_eq!(body1["user"]["timezone"], "Asia/Jakarta");
    assert_eq!(body1["user"]["seenUnlocks"], json!(["lavender"]));

    // Second identical import is completely idempotent (0 duplicates)
    let (status2, _, body2) = send(
        &app,
        Method::POST,
        "/api/import",
        Some(&cookie_a),
        Some(payload.clone()),
    )
    .await;
    assert_eq!(status2, StatusCode::OK);
    assert_eq!(body2["importedHabits"], 0);
    assert_eq!(body2["importedCompletions"], 0);
    assert_eq!(body2["habits"].as_array().unwrap().len(), 1);
    assert_eq!(body2["completions"].as_array().unwrap().len(), 2);

    // User B importing the same local backup gets their own isolated rows without PK conflict
    let (status_b, _, body_b) = send(
        &app,
        Method::POST,
        "/api/import",
        Some(&cookie_b),
        Some(payload),
    )
    .await;
    assert_eq!(status_b, StatusCode::OK);
    assert_eq!(body_b["importedHabits"], 1);
    assert_eq!(body_b["importedCompletions"], 2);
    assert_ne!(body_b["habits"][0]["id"], body1["habits"][0]["id"]);
}

#[sqlx::test(migrations = "./migrations")]
async fn hardening_health_patch_reimport_date_bounds_expiry_and_rate_limit_spoof(pool: PgPool) {
    let app = make_app(pool.clone(), "2026-03-10T10:00:00Z", 3);

    // Health check works without auth
    let (health_status, _, health_body) = send(&app, Method::GET, "/api/health", None, None).await;
    assert_eq!(health_status, StatusCode::OK);
    assert_eq!(health_body["status"], "ok");

    // Rejects malformed email that would fail frontend Zod email schema
    let (bad_email_status, _, _) = send(
        &app,
        Method::POST,
        "/api/auth/register",
        None,
        Some(json!({
            "email": "user@example..com",
            "password": "valid-password-123",
        })),
    )
    .await;
    assert_eq!(bad_email_status, StatusCode::BAD_REQUEST);

    let cookie = register_user(&app, "hardening@example.com", "strong-pass-123", "UTC").await;

    // Oversized login password rejected quickly with 401
    let (huge_pw_status, _, _) = send(
        &app,
        Method::POST,
        "/api/auth/login",
        None,
        Some(json!({
            "email": "hardening@example.com",
            "password": "a".repeat(200),
        })),
    )
    .await;
    assert_eq!(huge_pw_status, StatusCode::UNAUTHORIZED);

    // Spoofing rotating X-Forwarded-For headers cannot bypass rate limit when trust_proxy=false
    for ip_octet in 1..=3 {
        let req = Request::builder()
            .method(Method::POST)
            .uri("/api/auth/login")
            .header(header::CONTENT_TYPE, "application/json")
            .header("x-forwarded-for", format!("203.0.113.{ip_octet}"))
            .body(Body::from(
                json!({
                    "email": "someone@example.com",
                    "password": "wrong-password-123",
                })
                .to_string(),
            ))
            .unwrap();
        let resp = app.clone().oneshot(req).await.unwrap();
        if ip_octet < 3 {
            assert_eq!(resp.status(), StatusCode::UNAUTHORIZED);
        } else {
            // 1st call was huge_pw_status, 2nd & 3rd consume remaining quota -> 4th hits 429
            assert_eq!(resp.status(), StatusCode::TOO_MANY_REQUESTS);
        }
    }

    // Rejects out-of-range / non-YYYY-MM-DD dates on habit creation & completion mutation
    let (bad_start_status, _, _) = send(
        &app,
        Method::POST,
        "/api/habits",
        Some(&cookie),
        Some(json!({
            "name": "Bad year",
            "plantId": "sunflower",
            "schedule": { "type": "daily" },
            "startDate": "+10000-01-01",
        })),
    )
    .await;
    assert_eq!(bad_start_status, StatusCode::BAD_REQUEST);

    // Create a cloud habit (UUIDv4), update via PATCH, and complete today
    let (create_status, _, created) = send(
        &app,
        Method::POST,
        "/api/habits",
        Some(&cookie),
        Some(json!({
            "name": "Walk",
            "plantId": "sunflower",
            "schedule": { "type": "daily" },
            "startDate": "2026-03-08",
        })),
    )
    .await;
    assert_eq!(create_status, StatusCode::CREATED);
    let habit_id = created["habit"]["id"].as_str().unwrap().to_string();

    let (patch_status, _, patched) = send(
        &app,
        Method::PATCH,
        &format!("/api/habits/{habit_id}"),
        Some(&cookie),
        Some(json!({
            "name": "Morning Walk",
            "plantId": "daisy",
            "schedule": { "type": "weekdays", "days": [2, 4] },
        })),
    )
    .await;
    assert_eq!(patch_status, StatusCode::OK);
    assert_eq!(patched["habit"]["name"], "Morning Walk");
    assert_eq!(patched["habit"]["plantId"], "daisy");
    assert_eq!(patched["habit"]["schedule"]["days"], json!([2, 4]));

    // Invalid PATCH payload rejected with 400
    let (bad_patch, _, _) = send(
        &app,
        Method::PATCH,
        &format!("/api/habits/{habit_id}"),
        Some(&cookie),
        Some(json!({ "name": "   " })),
    )
    .await;
    assert_eq!(bad_patch, StatusCode::BAD_REQUEST);

    // Non-padded date rejected with 400
    let (bad_comp_date, _, _) = send(
        &app,
        Method::PUT,
        &format!("/api/habits/{habit_id}/completions/2026-3-10"),
        Some(&cookie),
        None,
    )
    .await;
    assert_eq!(bad_comp_date, StatusCode::BAD_REQUEST);

    // Complete on Tuesday 2026-03-10 (weekday 2)
    let (comp_status, _, comp_body) = send(
        &app,
        Method::PUT,
        &format!("/api/habits/{habit_id}/completions/2026-03-10"),
        Some(&cookie),
        None,
    )
    .await;
    assert_eq!(comp_status, StatusCode::OK);

    // Re-importing exported cloud backup into the same account creates ZERO duplicates
    let reimport_payload = json!({
        "habits": [patched["habit"]],
        "completions": [comp_body["completion"]],
        "settings": { "timezone": "UTC", "seenUnlocks": [] },
    });
    let (reimport_status, _, reimport_body) = send(
        &app,
        Method::POST,
        "/api/import",
        Some(&cookie),
        Some(reimport_payload),
    )
    .await;
    assert_eq!(reimport_status, StatusCode::OK);
    assert_eq!(reimport_body["importedHabits"], 0);
    assert_eq!(reimport_body["importedCompletions"], 0);
    assert_eq!(reimport_body["habits"].as_array().unwrap().len(), 1);
    assert_eq!(reimport_body["completions"].as_array().unwrap().len(), 1);

    // Expired session returns 401
    sqlx::query("UPDATE sessions SET expires_at = '2026-03-09T00:00:00Z'")
        .execute(&pool)
        .await
        .unwrap();
    let (expired_status, _, _) = send(&app, Method::GET, "/api/me", Some(&cookie), None).await;
    assert_eq!(expired_status, StatusCode::UNAUTHORIZED);
}

#[sqlx::test(migrations = "./migrations")]
async fn public_garden_opt_in_privacy_slug_uniqueness_and_opt_out(pool: PgPool) {
    let app = make_app(pool.clone(), "2026-03-10T10:00:00Z", 20);
    let cookie_a = register_user(
        &app,
        "alice-pub@example.com",
        "strong-pass-123",
        "Asia/Jakarta",
    )
    .await;
    let cookie_b = register_user(&app, "bob-pub@example.com", "strong-pass-456", "UTC").await;

    // Create one active habit + one archived habit for User A
    let (_, _, active_habit_body) = send(
        &app,
        Method::POST,
        "/api/habits",
        Some(&cookie_a),
        Some(json!({
            "name": "Drink water",
            "plantId": "sunflower",
            "schedule": { "type": "daily" },
            "startDate": "2026-03-10",
        })),
    )
    .await;
    let active_habit_id = active_habit_body["habit"]["id"].as_str().unwrap();

    let (_, _, archived_habit_body) = send(
        &app,
        Method::POST,
        "/api/habits",
        Some(&cookie_a),
        Some(json!({
            "name": "Private archived habit",
            "plantId": "daisy",
            "schedule": { "type": "daily" },
            "startDate": "2026-03-10",
        })),
    )
    .await;
    let archived_habit_id = archived_habit_body["habit"]["id"].as_str().unwrap();

    // Complete both habits, then archive the second one
    send(
        &app,
        Method::PUT,
        &format!("/api/habits/{active_habit_id}/completions/2026-03-10"),
        Some(&cookie_a),
        None,
    )
    .await;
    send(
        &app,
        Method::PUT,
        &format!("/api/habits/{archived_habit_id}/completions/2026-03-10"),
        Some(&cookie_a),
        None,
    )
    .await;
    send(
        &app,
        Method::POST,
        &format!("/api/habits/{archived_habit_id}/archive"),
        Some(&cookie_a),
        None,
    )
    .await;

    // Default user is private (isPublic: false, publicSlug: null)
    let (me_status, _, me_body) = send(&app, Method::GET, "/api/me", Some(&cookie_a), None).await;
    assert_eq!(me_status, StatusCode::OK);
    assert_eq!(me_body["user"]["isPublic"], false);
    assert!(me_body["user"]["publicSlug"].is_null());

    // Reserved or invalid slugs rejected with 400
    for bad_slug in ["settings", "a", "bad--slug", "-leading", "has space"] {
        let (bad_status, _, _) = send(
            &app,
            Method::PATCH,
            "/api/me",
            Some(&cookie_a),
            Some(json!({ "isPublic": true, "publicSlug": bad_slug })),
        )
        .await;
        assert_eq!(
            bad_status,
            StatusCode::BAD_REQUEST,
            "slug '{bad_slug}' should fail"
        );
    }

    // Enabling isPublic without a slug auto-generates a garden-* slug
    let (auto_status, _, auto_body) = send(
        &app,
        Method::PATCH,
        "/api/me",
        Some(&cookie_a),
        Some(json!({ "isPublic": true })),
    )
    .await;
    assert_eq!(auto_status, StatusCode::OK);
    assert_eq!(auto_body["user"]["isPublic"], true);
    let generated_slug = auto_body["user"]["publicSlug"].as_str().unwrap();
    assert!(generated_slug.starts_with("garden-"));

    // Customizing slug normalizes to lowercase and exposes ONLY active habits (no PII / no archived)
    let (custom_status, _, custom_body) = send(
        &app,
        Method::PATCH,
        "/api/me",
        Some(&cookie_a),
        Some(json!({ "isPublic": true, "publicSlug": "My-Sunny-Garden" })),
    )
    .await;
    assert_eq!(custom_status, StatusCode::OK);
    assert_eq!(custom_body["user"]["publicSlug"], "my-sunny-garden");

    let (pub_status, _, pub_body) = send(
        &app,
        Method::GET,
        "/api/public/gardens/my-sunny-garden",
        None,
        None,
    )
    .await;
    assert_eq!(pub_status, StatusCode::OK);
    assert_eq!(pub_body["garden"]["slug"], "my-sunny-garden");
    assert_eq!(pub_body["garden"]["timezone"], "Asia/Jakarta");
    assert!(pub_body["garden"].get("email").is_none());
    assert!(pub_body["garden"].get("id").is_none());
    assert_eq!(pub_body["garden"]["habits"].as_array().unwrap().len(), 1);
    assert_eq!(pub_body["garden"]["habits"][0]["name"], "Drink water");
    assert_eq!(
        pub_body["garden"]["completions"].as_array().unwrap().len(),
        1
    );

    // User B claiming the same slug gets 409 Conflict
    let (conflict_status, _, _) = send(
        &app,
        Method::PATCH,
        "/api/me",
        Some(&cookie_b),
        Some(json!({ "isPublic": true, "publicSlug": "my-sunny-garden" })),
    )
    .await;
    assert_eq!(conflict_status, StatusCode::CONFLICT);

    // Opting back out immediately hides the garden (404)
    let (hide_status, _, hide_body) = send(
        &app,
        Method::PATCH,
        "/api/me",
        Some(&cookie_a),
        Some(json!({ "isPublic": false })),
    )
    .await;
    assert_eq!(hide_status, StatusCode::OK);
    assert_eq!(hide_body["user"]["isPublic"], false);

    let (hidden_status, _, _) = send(
        &app,
        Method::GET,
        "/api/public/gardens/my-sunny-garden",
        None,
        None,
    )
    .await;
    assert_eq!(hidden_status, StatusCode::NOT_FOUND);

    // Rate limiting protects public garden endpoint against rapid slug enumeration
    let rate_limited_app = make_app(pool, "2026-03-10T10:00:00Z", 2);
    let _ = send(
        &rate_limited_app,
        Method::GET,
        "/api/public/gardens/enum-1",
        None,
        None,
    )
    .await;
    let _ = send(
        &rate_limited_app,
        Method::GET,
        "/api/public/gardens/enum-2",
        None,
        None,
    )
    .await;
    let (limited_status, _, _) = send(
        &rate_limited_app,
        Method::GET,
        "/api/public/gardens/enum-3",
        None,
        None,
    )
    .await;
    assert_eq!(limited_status, StatusCode::TOO_MANY_REQUESTS);
}

#[sqlx::test(migrations = "./migrations")]
async fn registration_rolls_back_user_insert_when_session_persistence_fails(pool: PgPool) {
    let repo = PgAccountRepository::new(pool.clone());
    let now: DateTime<Utc> = "2026-03-10T10:00:00Z".parse().expect("valid timestamp");
    let first_user_id = uuid::Uuid::new_v4();

    let first = repo
        .register(
            Registration {
                user_id: first_user_id,
                email: "first@example.com".to_string(),
                password_hash: "hash-1".to_string(),
                timezone: "UTC".to_string(),
                now,
            },
            || {
                prepare_session(
                    first_user_id,
                    now,
                    30,
                    || "colliding-token".to_string(),
                    |raw| format!("fixed-hash:{raw}"),
                )
            },
        )
        .await;
    assert!(first.is_ok());

    let second_user_id = uuid::Uuid::new_v4();
    let failed = repo
        .register(
            Registration {
                user_id: second_user_id,
                email: "rolled-back@example.com".to_string(),
                password_hash: "hash-2".to_string(),
                timezone: "UTC".to_string(),
                now,
            },
            || {
                prepare_session(
                    second_user_id,
                    now,
                    30,
                    || "colliding-token".to_string(),
                    |raw| format!("fixed-hash:{raw}"),
                )
            },
        )
        .await;
    assert!(matches!(failed, Err(RegisterAccountError::Storage(_))));

    let persisted_count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM users WHERE email = $1")
        .bind("rolled-back@example.com")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(persisted_count, 0);
}

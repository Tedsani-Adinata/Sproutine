use axum::Json;
use axum::extract::{Path, State};
use axum::http::HeaderMap;
use serde::Serialize;
use sqlx::Row;
use uuid::Uuid;

use crate::auth::PeerIp;
use crate::error::ApiError;
use crate::models::{CompletionDto, HabitDto, HabitRow};
use crate::routes::auth::rate_limit_key;
use crate::state::AppState;
use crate::write_rules::validate_public_slug;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicGardenDto {
    pub slug: String,
    pub timezone: String,
    pub habits: Vec<HabitDto>,
    pub completions: Vec<CompletionDto>,
}

#[derive(Debug, Serialize)]
pub struct PublicGardenResponse {
    pub garden: PublicGardenDto,
}

/// Unauthenticated read-only endpoint returning ONLY active habits and their completions
/// for an opt-in public garden. Never exposes email, user_id, password_hash, or archived habits.
pub async fn get_public_garden(
    State(state): State<AppState>,
    PeerIp(peer_ip): PeerIp,
    headers: HeaderMap,
    Path(raw_slug): Path<String>,
) -> Result<Json<PublicGardenResponse>, ApiError> {
    if let Err(retry_after) = state.rate_limiter.check(&rate_limit_key(
        &headers,
        peer_ip,
        state.config.trust_proxy,
        "public-garden",
    )) {
        return Err(ApiError::too_many_requests(retry_after));
    }

    let Ok(slug) = validate_public_slug(&raw_slug) else {
        return Err(ApiError::not_found("Public garden not found."));
    };

    let mut tx = state.db.begin().await?;
    sqlx::query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
        .execute(&mut *tx)
        .await?;

    let owner = sqlx::query(
        "SELECT id, timezone, public_slug
         FROM users
         WHERE public_slug = $1 AND is_public = TRUE",
    )
    .bind(&slug)
    .fetch_optional(&mut *tx)
    .await?;

    let Some(owner) = owner else {
        return Err(ApiError::not_found("Public garden not found."));
    };

    let user_id: Uuid = owner.try_get("id")?;
    let timezone: String = owner.try_get("timezone")?;
    let stored_slug: String = owner.try_get("public_slug")?;

    let habit_rows: Vec<HabitRow> = sqlx::query_as(
        "SELECT id, name, plant_id, schedule, start_date, archived_at, created_at
         FROM habits
         WHERE user_id = $1 AND archived_at IS NULL
         ORDER BY created_at ASC, id ASC",
    )
    .bind(user_id)
    .fetch_all(&mut *tx)
    .await?;

    let completions: Vec<CompletionDto> = sqlx::query_as(
        "SELECT c.id, c.habit_id, c.date, c.created_at
         FROM completions c
         JOIN habits h ON h.id = c.habit_id
         WHERE c.user_id = $1 AND h.user_id = $1 AND h.archived_at IS NULL
         ORDER BY c.date ASC, c.created_at ASC",
    )
    .bind(user_id)
    .fetch_all(&mut *tx)
    .await?;

    tx.commit().await?;

    Ok(Json(PublicGardenResponse {
        garden: PublicGardenDto {
            slug: stored_slug,
            timezone,
            habits: habit_rows.into_iter().map(HabitDto::from).collect(),
            completions,
        },
    }))
}

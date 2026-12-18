use axum::Json;
use axum::extract::{Path, State};
use axum::http::HeaderMap;
use serde::Serialize;

use crate::application::public_garden::{PublicGardenLookupError, lookup_public_garden};
use crate::auth::PeerIp;
use crate::error::ApiError;
use crate::infrastructure::public_garden::PgPublicGardenReader;
use crate::models::{CompletionDto, HabitDto};
use crate::routes::auth::rate_limit_key;
use crate::state::AppState;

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

    let reader = PgPublicGardenReader::new(state.db.clone());
    let garden = lookup_public_garden(&reader, &raw_slug)
        .await
        .map_err(|error| match error {
            PublicGardenLookupError::NotFound => {
                ApiError::not_found("Public garden not found.")
            }
            PublicGardenLookupError::Repository(error) => error.into(),
        })?;

    Ok(Json(PublicGardenResponse {
        garden: PublicGardenDto {
            slug: garden.slug,
            timezone: garden.timezone,
            habits: garden.habits,
            completions: garden.completions,
        },
    }))
}

pub mod application;
pub mod auth;
pub mod config;
pub mod domain;
pub mod error;
pub mod infrastructure;
pub mod models;
pub mod rate_limit;
pub mod routes;
pub mod state;
pub mod write_rules;

use axum::Router;
use axum::routing::{get, patch, post, put};
use tower_http::trace::TraceLayer;

use crate::state::AppState;

pub fn build_router(state: AppState) -> Router {
    Router::new()
        .route("/api/health", get(routes::health))
        .route("/api/auth/register", post(routes::auth::register))
        .route("/api/auth/login", post(routes::auth::login))
        .route("/api/auth/logout", post(routes::auth::logout))
        .route(
            "/api/me",
            get(routes::auth::me).patch(routes::auth::update_me),
        )
        .route(
            "/api/habits",
            get(routes::habits::list_habits).post(routes::habits::create_habit),
        )
        .route("/api/habits/{id}", patch(routes::habits::update_habit))
        .route(
            "/api/habits/{id}/archive",
            post(routes::habits::archive_habit),
        )
        .route(
            "/api/completions",
            get(routes::completions::list_completions),
        )
        .route(
            "/api/habits/{id}/completions/{date}",
            put(routes::completions::put_completion).delete(routes::completions::delete_completion),
        )
        .route("/api/import", post(routes::import::import_local_data))
        .route(
            "/api/public/gardens/{slug}",
            get(routes::public_garden::get_public_garden),
        )
        .layer(TraceLayer::new_for_http())
        .with_state(state)
}

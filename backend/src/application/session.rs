use std::future::Future;

use chrono::{DateTime, Duration, Utc};
use uuid::Uuid;

use crate::application::auth::AuthUser;

pub trait SessionStore: Sync {
    type Error;

    fn prune(&self, now: DateTime<Utc>) -> impl Future<Output = Result<(), Self::Error>> + Send;
    fn insert(
        &self,
        user_id: Uuid,
        token_hash: String,
        expires_at: DateTime<Utc>,
        now: DateTime<Utc>,
    ) -> impl Future<Output = Result<(), Self::Error>> + Send;
    fn find(
        &self,
        token_hash: &str,
        now: DateTime<Utc>,
    ) -> impl Future<Output = Result<Option<AuthUser>, Self::Error>> + Send;
    fn delete(&self, token_hash: &str) -> impl Future<Output = Result<(), Self::Error>> + Send;
}

pub async fn issue_session<S: SessionStore>(
    store: &S,
    user_id: Uuid,
    session_ttl_days: i64,
    now: impl Fn() -> DateTime<Utc>,
    generate_token: impl FnOnce() -> String,
    hash_token: impl Fn(&str) -> String,
) -> Result<String, S::Error> {
    let _ = store.prune(now()).await;
    let token = generate_token();
    let token_hash = hash_token(&token);
    let now = now();
    store
        .insert(
            user_id,
            token_hash,
            now + Duration::days(session_ttl_days),
            now,
        )
        .await?;
    Ok(token)
}

pub async fn authenticate_session<S: SessionStore>(
    store: &S,
    token_hash: &str,
    now: DateTime<Utc>,
) -> Result<Option<AuthUser>, S::Error> {
    store.find(token_hash, now).await
}

pub async fn revoke_session<S: SessionStore>(
    store: &S,
    token_hash: &str,
) -> Result<(), S::Error> {
    store.delete(token_hash).await
}

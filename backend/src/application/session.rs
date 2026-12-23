use std::future::Future;

use chrono::{DateTime, Duration, Utc};
use uuid::Uuid;

use crate::application::auth::AuthUser;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewSession {
    pub user_id: Uuid,
    pub token_hash: String,
    pub expires_at: DateTime<Utc>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct IssuedSession {
    pub raw_token: String,
    pub record: NewSession,
}

pub fn session_expires_at(now: DateTime<Utc>, session_ttl_days: i64) -> DateTime<Utc> {
    now + Duration::days(session_ttl_days)
}

pub fn prepare_session(
    user_id: Uuid,
    now: DateTime<Utc>,
    session_ttl_days: i64,
    generate_token: impl FnOnce() -> String,
    hash_token: impl FnOnce(&str) -> String,
) -> IssuedSession {
    let raw_token = generate_token();
    let token_hash = hash_token(&raw_token);
    let expires_at = session_expires_at(now, session_ttl_days);
    IssuedSession {
        raw_token,
        record: NewSession {
            user_id,
            token_hash,
            expires_at,
            created_at: now,
        },
    }
}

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
    let issued = prepare_session(user_id, now(), session_ttl_days, generate_token, hash_token);
    store
        .insert(
            issued.record.user_id,
            issued.record.token_hash,
            issued.record.expires_at,
            issued.record.created_at,
        )
        .await?;
    Ok(issued.raw_token)
}

pub async fn authenticate_session<S: SessionStore>(
    store: &S,
    token_hash: &str,
    now: DateTime<Utc>,
) -> Result<Option<AuthUser>, S::Error> {
    store.find(token_hash, now).await
}

pub async fn revoke_session<S: SessionStore>(store: &S, token_hash: &str) -> Result<(), S::Error> {
    store.delete(token_hash).await
}

#[cfg(test)]
mod tests {
    use std::convert::Infallible;
    use std::sync::Mutex;

    use super::*;

    struct MemorySessionStore {
        pruned: Mutex<Vec<DateTime<Utc>>>,
        inserted: Mutex<Vec<NewSession>>,
    }

    impl SessionStore for MemorySessionStore {
        type Error = Infallible;

        async fn prune(&self, now: DateTime<Utc>) -> Result<(), Self::Error> {
            self.pruned.lock().unwrap().push(now);
            Ok(())
        }

        async fn insert(
            &self,
            user_id: Uuid,
            token_hash: String,
            expires_at: DateTime<Utc>,
            now: DateTime<Utc>,
        ) -> Result<(), Self::Error> {
            self.inserted.lock().unwrap().push(NewSession {
                user_id,
                token_hash,
                expires_at,
                created_at: now,
            });
            Ok(())
        }

        async fn find(
            &self,
            _token_hash: &str,
            _now: DateTime<Utc>,
        ) -> Result<Option<AuthUser>, Self::Error> {
            Ok(None)
        }

        async fn delete(&self, _token_hash: &str) -> Result<(), Self::Error> {
            Ok(())
        }
    }

    #[test]
    fn prepare_session_hashes_token_and_computes_ttl_expiry() {
        let user_id = Uuid::new_v4();
        let now: DateTime<Utc> = "2026-03-10T10:00:00Z".parse().expect("valid timestamp");
        let issued = prepare_session(
            user_id,
            now,
            30,
            || "raw-token".to_string(),
            |raw| format!("sha256:{raw}"),
        );

        assert_eq!(issued.raw_token, "raw-token");
        assert_eq!(issued.record.user_id, user_id);
        assert_eq!(issued.record.token_hash, "sha256:raw-token");
        assert_eq!(issued.record.created_at, now);
        assert_eq!(issued.record.expires_at, now + Duration::days(30));
    }

    #[tokio::test]
    async fn issue_session_prunes_then_persists_hashed_token() {
        let user_id = Uuid::new_v4();
        let now: DateTime<Utc> = "2026-03-10T10:00:00Z".parse().expect("valid timestamp");
        let store = MemorySessionStore {
            pruned: Mutex::new(Vec::new()),
            inserted: Mutex::new(Vec::new()),
        };

        let token = issue_session(
            &store,
            user_id,
            14,
            || now,
            || "secret-token".to_string(),
            |raw| format!("hashed:{raw}"),
        )
        .await
        .expect("infallible");

        assert_eq!(token, "secret-token");
        assert_eq!(&*store.pruned.lock().unwrap(), &[now]);
        let inserted = store.inserted.lock().unwrap();
        assert_eq!(inserted.len(), 1);
        assert_eq!(inserted[0].token_hash, "hashed:secret-token");
        assert_eq!(inserted[0].expires_at, now + Duration::days(14));
    }
}

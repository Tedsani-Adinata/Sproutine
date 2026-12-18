use std::sync::LazyLock;

use argon2::Argon2;
use argon2::password_hash::rand_core::{OsRng, RngCore};
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use sha2::{Digest, Sha256};

use crate::application::auth::AuthCrypto;

pub struct ArgonAuthCrypto;

impl AuthCrypto for ArgonAuthCrypto {
    type Error = CryptoError;

    async fn hash_password(&self, password: String) -> Result<String, Self::Error> {
        hash_password(password).await
    }

    async fn verify_password(
        &self,
        password: String,
        password_hash: String,
    ) -> Result<bool, Self::Error> {
        verify_password(password, password_hash).await
    }

    async fn verify_dummy_password(&self, password: String) -> Result<(), Self::Error> {
        verify_dummy_password(password).await
    }

    fn generate_session_token(&self) -> String {
        generate_session_token()
    }

    fn hash_session_token(&self, token: &str) -> String {
        hash_session_token(token)
    }
}

#[derive(Debug, thiserror::Error)]
#[error("{0}")]
pub struct CryptoError(String);

static DUMMY_PASSWORD_HASH: LazyLock<String> = LazyLock::new(|| {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(b"sproutine-dummy-timing-guard", &salt)
        .expect("Argon2id dummy hash generation should never fail")
        .to_string()
});

pub async fn hash_password(password: String) -> Result<String, CryptoError> {
    tokio::task::spawn_blocking(move || {
        let salt = SaltString::generate(&mut OsRng);
        Argon2::default()
            .hash_password(password.as_bytes(), &salt)
            .map(|hash| hash.to_string())
            .map_err(|error| CryptoError(error.to_string()))
    })
    .await
    .map_err(|error| CryptoError(error.to_string()))?
}

pub async fn verify_password(
    password: String,
    password_hash: String,
) -> Result<bool, CryptoError> {
    tokio::task::spawn_blocking(move || {
        let parsed = match PasswordHash::new(&password_hash) {
            Ok(parsed) => parsed,
            Err(_) => return false,
        };
        Argon2::default()
            .verify_password(password.as_bytes(), &parsed)
            .is_ok()
    })
    .await
    .map_err(|error| CryptoError(error.to_string()))
}

pub async fn verify_dummy_password(password: String) -> Result<(), CryptoError> {
    let dummy = DUMMY_PASSWORD_HASH.clone();
    let _ = verify_password(password, dummy).await?;
    Ok(())
}

pub fn generate_session_token() -> String {
    let mut bytes = [0u8; 32];
    OsRng.fill_bytes(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

pub fn hash_session_token(token: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(token.as_bytes());
    hex::encode(hasher.finalize())
}

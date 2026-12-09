pub mod aead;
pub mod identity;
pub mod kdf;
pub mod models;
pub mod otpauth;
pub mod password_gen;
pub mod recovery;
pub mod share;
pub mod totp;
pub mod verifier;

use thiserror::Error;

#[derive(Debug, Error)]
pub enum VaultError {
    #[error("invalid base64: {0}")]
    Base64(#[from] base64::DecodeError),
    #[error("encryption failed")]
    EncryptFailed,
    #[error("decryption failed")]
    DecryptFailed,
    #[error("invalid passphrase")]
    InvalidPassphrase,
    #[error("invalid key format: {0}")]
    InvalidKey(String),
    #[error("invalid base32 secret: {0}")]
    InvalidBase32(String),
    #[error("invalid otpauth URI: {0}")]
    InvalidOtpAuth(String),
    #[error("json error: {0}")]
    Json(#[from] serde_json::Error),
}

pub type Result<T> = std::result::Result<T, VaultError>;

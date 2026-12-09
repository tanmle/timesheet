pub mod clipboard;
pub mod dpapi;
pub mod keyring_store;
pub mod session_lock;

use thiserror::Error;

#[derive(Debug, Error)]
pub enum WinError {
    #[error("dpapi error: {0}")]
    Dpapi(String),
    #[error("keyring error: {0}")]
    Keyring(String),
    #[error("clipboard error: {0}")]
    Clipboard(String),
    #[error("io error: {0}")]
    Io(#[from] std::io::Error),
}

pub type Result<T> = std::result::Result<T, WinError>;

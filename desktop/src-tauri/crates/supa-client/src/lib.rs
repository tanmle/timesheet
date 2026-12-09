pub mod auth;
pub mod realtime;
pub mod rest;

use reqwest::Client;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum SupaError {
    #[error("http error: {0}")]
    Http(#[from] reqwest::Error),
    #[error("api error ({status}): {message}")]
    Api { status: u16, message: String },
    #[error("json error: {0}")]
    Json(#[from] serde_json::Error),
    #[error("websocket error: {0}")]
    Ws(String),
    #[error("unauthorized")]
    Unauthorized,
}

pub type Result<T> = std::result::Result<T, SupaError>;

#[derive(Debug, Clone)]
pub struct SupaConfig {
    pub url: String,
    pub anon_key: String,
}

#[derive(Debug, Clone)]
pub struct SupaClient {
    pub config: SupaConfig,
    pub http: Client,
}

impl SupaClient {
    pub fn new(url: impl Into<String>, anon_key: impl Into<String>) -> Self {
        let mut clean_url = url.into().trim().to_string();
        while clean_url.ends_with('/') {
            clean_url.pop();
        }
        Self {
            config: SupaConfig {
                url: clean_url,
                anon_key: anon_key.into().trim().to_string(),
            },
            http: Client::builder()
                .timeout(std::time::Duration::from_secs(15))
                .build()
                .unwrap_or_default(),
        }
    }
}

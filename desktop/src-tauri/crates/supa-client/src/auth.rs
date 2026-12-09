use serde::{Deserialize, Serialize};

use crate::{Result, SupaClient, SupaError};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuthUser {
    pub id: String,
    pub email: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuthSession {
    pub access_token: String,
    pub refresh_token: String,
    pub expires_at: i64,
    pub user: AuthUser,
}

#[derive(Deserialize)]
struct TokenResponse {
    access_token: String,
    refresh_token: String,
    expires_in: Option<i64>,
    expires_at: Option<i64>,
    user: AuthUser,
}

#[derive(Deserialize)]
struct ErrorBody {
    error_description: Option<String>,
    msg: Option<String>,
    message: Option<String>,
}

impl SupaClient {
    pub async fn sign_in_with_password(&self, email: &str, password: &str) -> Result<AuthSession> {
        let endpoint = format!("{}/auth/v1/token?grant_type=password", self.config.url);
        let res = self
            .http
            .post(&endpoint)
            .header("apikey", &self.config.anon_key)
            .json(&serde_json::json!({
                "email": email.trim(),
                "password": password,
            }))
            .send()
            .await?;

        self.parse_token_response(res).await
    }

    pub async fn refresh_session(&self, refresh_token: &str) -> Result<AuthSession> {
        let endpoint = format!("{}/auth/v1/token?grant_type=refresh_token", self.config.url);
        let res = self
            .http
            .post(&endpoint)
            .header("apikey", &self.config.anon_key)
            .json(&serde_json::json!({
                "refresh_token": refresh_token,
            }))
            .send()
            .await?;

        self.parse_token_response(res).await
    }

    pub async fn sign_out(&self, access_token: &str) -> Result<()> {
        let endpoint = format!("{}/auth/v1/logout", self.config.url);
        let _ = self
            .http
            .post(&endpoint)
            .header("apikey", &self.config.anon_key)
            .bearer_auth(access_token)
            .send()
            .await;
        Ok(())
    }

    pub async fn health_check(&self) -> bool {
        let endpoint = format!("{}/auth/v1/health", self.config.url);
        match self
            .http
            .get(&endpoint)
            .header("apikey", &self.config.anon_key)
            .timeout(std::time::Duration::from_secs(5))
            .send()
            .await
        {
            Ok(resp) => resp.status().is_success(),
            Err(_) => false,
        }
    }

    async fn parse_token_response(&self, res: reqwest::Response) -> Result<AuthSession> {
        let status = res.status().as_u16();
        let text = res.text().await?;
        if status >= 400 {
            let msg = serde_json::from_str::<ErrorBody>(&text)
                .ok()
                .and_then(|e| e.error_description.or(e.msg).or(e.message))
                .unwrap_or_else(|| format!("Auth failed ({status})"));
            return Err(SupaError::Api { status, message: msg });
        }
        let parsed: TokenResponse = serde_json::from_str(&text)?;
        let now = chrono::Utc::now().timestamp();
        let expires_at = parsed
            .expires_at
            .unwrap_or_else(|| now + parsed.expires_in.unwrap_or(3600));
        Ok(AuthSession {
            access_token: parsed.access_token,
            refresh_token: parsed.refresh_token,
            expires_at,
            user: parsed.user,
        })
    }
}

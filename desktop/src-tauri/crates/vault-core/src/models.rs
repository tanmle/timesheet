use serde::{Deserialize, Serialize};

use crate::totp::TotpAlgorithm;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultMetaRecord {
    pub user_id: String,
    pub salt: String,
    pub verifier_ciphertext: String,
    pub verifier_iv: String,
    pub recovery_salt: Option<String>,
    pub recovery_ciphertext: Option<String>,
    pub recovery_iv: Option<String>,
    pub public_key: Option<String>,
    pub encrypted_private_key: Option<String>,
    pub private_key_iv: Option<String>,
    #[serde(default = "default_key_version")]
    pub key_version: i32,
}

fn default_key_version() -> i32 {
    1
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EncryptedTotpRecord {
    pub id: String,
    #[serde(default)]
    pub user_id: String,
    #[serde(default)]
    pub title: String,
    pub issuer: String,
    #[serde(default)]
    pub account_label: String,
    #[serde(default = "default_category")]
    pub category: String,
    pub ciphertext: String,
    pub iv: String,
    pub digits: u8,
    pub period: u64,
    pub algorithm: TotpAlgorithm,
    #[serde(default)]
    pub is_pinned: bool,
    pub created_at: String,
}

fn default_category() -> String {
    "General".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EncryptedCredentialRecord {
    pub id: String,
    #[serde(default)]
    pub user_id: String,
    pub title: String,
    #[serde(default)]
    pub url: String,
    #[serde(default = "default_category")]
    pub category: String,
    pub ciphertext: String,
    pub iv: String,
    pub totp_entry_id: Option<String>,
    #[serde(default)]
    pub is_pinned: bool,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TotpProjectRecord {
    pub id: String,
    pub name: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultShareRecord {
    pub id: String,
    pub owner_id: String,
    pub recipient_id: String,
    pub item_type: String,
    pub credential_id: Option<String>,
    pub totp_entry_id: Option<String>,
    pub title: String,
    #[serde(default)]
    pub url: String,
    #[serde(default)]
    pub issuer: String,
    pub sender_public_key: String,
    pub ciphertext: String,
    pub iv: String,
    pub expires_at: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultAuditRow {
    pub id: String,
    pub actor_id: String,
    pub action: String,
    pub target_title: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultMemberRow {
    pub id: String,
    pub full_name: Option<String>,
    pub email: Option<String>,
    pub status: Option<String>,
    pub public_key: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CredentialSecretPayload {
    #[serde(default)]
    pub username: String,
    #[serde(default)]
    pub password: String,
    #[serde(default)]
    pub notes: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SharedTotpPayload {
    pub secret: String,
    pub digits: u8,
    pub period: u64,
    pub algorithm: TotpAlgorithm,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SharedCredentialPayload {
    #[serde(default)]
    pub username: String,
    #[serde(default)]
    pub password: String,
    #[serde(default)]
    pub notes: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub totp: Option<SharedTotpPayload>,
}

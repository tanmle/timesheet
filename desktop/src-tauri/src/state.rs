use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;
use tokio::sync::{watch, Mutex};
use vault_core::models::{TotpProjectRecord, VaultMetaRecord};
use vault_core::totp::TotpAlgorithm;
use zeroize::Zeroizing;

use supa_client::auth::AuthSession;
use supa_client::rest::FullVaultBundle;
use supa_client::SupaClient;

pub const DEFAULT_SUPABASE_URL: Option<&str> = option_env!("MYDAY_SUPABASE_URL");
pub const DEFAULT_SUPABASE_ANON_KEY: Option<&str> = option_env!("MYDAY_SUPABASE_ANON_KEY");

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub supabase_url: String,
    pub supabase_anon_key: String,
    pub auto_clear_clipboard: bool,
    pub hotkey: String,
    pub autostart: bool,
    pub start_minimized: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            supabase_url: DEFAULT_SUPABASE_URL.unwrap_or("").to_string(),
            supabase_anon_key: DEFAULT_SUPABASE_ANON_KEY.unwrap_or("").to_string(),
            auto_clear_clipboard: true,
            hotkey: "Ctrl+Alt+K".to_string(),
            autostart: false,
            start_minimized: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SavedSessionMeta {
    pub url: String,
    pub email: String,
    pub user_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OfflineCache {
    pub schema: u32,
    pub fetched_at: String,
    pub bundle: FullVaultBundle,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TodayKeyBlob {
    pub key_bytes: Vec<u8>,
    pub expires_at: i64,
    pub key_version: i32,
}

#[derive(Debug, Clone)]
pub struct UnlockedTotpInternal {
    pub id: String,
    pub title: String,
    pub issuer: String,
    pub account_label: String,
    pub category: String,
    pub secret: Zeroizing<String>,
    pub digits: u8,
    pub period: u64,
    pub algorithm: TotpAlgorithm,
    pub is_pinned: bool,
    pub decrypt_error: bool,
    pub shared_by: Option<String>,
    pub share_owner_id: Option<String>,
    pub share_expires_at: Option<String>,
}

#[derive(Debug, Clone)]
pub struct UnlockedCredInternal {
    pub id: String,
    pub title: String,
    pub url: String,
    pub category: String,
    pub username: String,
    pub password: Zeroizing<String>,
    pub notes: Zeroizing<String>,
    pub totp_entry_id: Option<String>,
    pub is_pinned: bool,
    pub decrypt_error: bool,
    pub shared_totp: Option<SharedTotpInternal>,
    pub shared_by: Option<String>,
    pub share_owner_id: Option<String>,
    pub share_expires_at: Option<String>,
}

#[derive(Debug, Clone)]
pub struct SharedTotpInternal {
    pub secret: Zeroizing<String>,
    pub digits: u8,
    pub period: u64,
    pub algorithm: TotpAlgorithm,
}

// --- View models sent to UI (NO secrets!) ---

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TotpView {
    pub id: String,
    pub title: String,
    pub issuer: String,
    pub account_label: String,
    pub category: String,
    pub digits: u8,
    pub period: u64,
    pub algorithm: TotpAlgorithm,
    pub is_pinned: bool,
    pub decrypt_error: bool,
    pub shared_by: Option<String>,
    pub share_expires_at: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CredView {
    pub id: String,
    pub title: String,
    pub url: String,
    pub category: String,
    pub username: String,
    pub has_password: bool,
    pub notes: String,
    pub totp_entry_id: Option<String>,
    pub is_pinned: bool,
    pub decrypt_error: bool,
    pub has_shared_totp: bool,
    pub shared_by: Option<String>,
    pub share_expires_at: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MemberView {
    pub id: String,
    pub full_name: String,
    pub email: Option<String>,
    pub public_key: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShareView {
    pub id: String,
    pub recipient_id: String,
    pub recipient_name: String,
    pub item_type: String,
    pub credential_id: Option<String>,
    pub totp_entry_id: Option<String>,
    pub title: String,
    pub expires_at: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AuditView {
    pub id: String,
    pub actor_name: String,
    pub action: String,
    pub target_title: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultItemsView {
    pub totp: Vec<TotpView>,
    pub credentials: Vec<CredView>,
    pub shared_totp: Vec<TotpView>,
    pub shared_credentials: Vec<CredView>,
    pub projects: Vec<TotpProjectRecord>,
    pub members: Vec<MemberView>,
    pub sent_shares: Vec<ShareView>,
    pub audit: Vec<AuditView>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TotpCodeTick {
    pub id: String,
    pub code: String,
    pub next_code: String,
    pub remaining: u64,
    pub period: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum VaultStateKind {
    SignedOut,
    NoVault,
    Locked,
    Unlocked,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultStatusView {
    pub state: VaultStateKind,
    pub offline: bool,
    pub offline_fetched_at: Option<String>,
    pub has_recovery: bool,
    pub must_change_passphrase: bool,
    pub key_version: Option<i32>,
    pub user_email: Option<String>,
    pub user_id: Option<String>,
    pub totp_count: usize,
    pub cred_count: usize,
}

pub struct InnerState {
    pub settings: AppSettings,
    pub session: Option<AuthSession>,
    pub offline: bool,
    pub offline_fetched_at: Option<String>,
    pub bundle: Option<FullVaultBundle>,

    pub vault_key: Option<Zeroizing<[u8; 32]>>,
    pub identity_public_key: Option<String>,
    pub identity_private_key: Option<Zeroizing<String>>,
    pub key_version: Option<i32>,
    pub must_change_passphrase: bool,
    pub last_activity_ms: i64,

    pub totps: Vec<UnlockedTotpInternal>,
    pub creds: Vec<UnlockedCredInternal>,
    pub shared_totps: Vec<UnlockedTotpInternal>,
    pub shared_creds: Vec<UnlockedCredInternal>,

    pub realtime_stop: Option<watch::Sender<bool>>,
    pub realtime_token: Option<watch::Sender<String>>,
    pub favicon_cache: HashMap<String, String>,
}

impl InnerState {
    pub fn new(settings: AppSettings) -> Self {
        Self {
            settings,
            session: None,
            offline: false,
            offline_fetched_at: None,
            bundle: None,
            vault_key: None,
            identity_public_key: None,
            identity_private_key: None,
            key_version: None,
            must_change_passphrase: false,
            last_activity_ms: 0,
            totps: Vec::new(),
            creds: Vec::new(),
            shared_totps: Vec::new(),
            shared_creds: Vec::new(),
            realtime_stop: None,
            realtime_token: None,
            favicon_cache: HashMap::new(),
        }
    }

    pub fn client(&self) -> Result<SupaClient, String> {
        if self.settings.supabase_url.is_empty() || self.settings.supabase_anon_key.is_empty() {
            return Err("Supabase URL and anon key must be configured in Settings".into());
        }
        Ok(SupaClient::new(
            &self.settings.supabase_url,
            &self.settings.supabase_anon_key,
        ))
    }

    pub fn lock(&mut self) {
        self.vault_key = None;
        self.identity_public_key = None;
        self.identity_private_key = None;
        self.must_change_passphrase = false;
        self.last_activity_ms = 0;
        self.totps.clear();
        self.creds.clear();
        self.shared_totps.clear();
        self.shared_creds.clear();
    }

    pub fn stop_realtime(&mut self) {
        if let Some(tx) = self.realtime_stop.take() {
            let _ = tx.send(true);
        }
        self.realtime_token = None;
    }

    pub fn status_view(&self) -> VaultStatusView {
        let Some(sess) = &self.session else {
            return VaultStatusView {
                state: VaultStateKind::SignedOut,
                offline: self.offline,
                offline_fetched_at: None,
                has_recovery: false,
                must_change_passphrase: false,
                key_version: None,
                user_email: None,
                user_id: None,
                totp_count: 0,
                cred_count: 0,
            };
        };

        let meta: Option<&VaultMetaRecord> = self.bundle.as_ref().and_then(|b| b.meta.as_ref());
        let state = if self.vault_key.is_some() {
            VaultStateKind::Unlocked
        } else if meta.is_none() {
            VaultStateKind::NoVault
        } else {
            VaultStateKind::Locked
        };

        let has_recovery = meta
            .map(|m| {
                m.recovery_salt.is_some()
                    && m.recovery_ciphertext.is_some()
                    && m.recovery_iv.is_some()
            })
            .unwrap_or(false);

        VaultStatusView {
            state,
            offline: self.offline,
            offline_fetched_at: self.offline_fetched_at.clone(),
            has_recovery,
            must_change_passphrase: self.must_change_passphrase,
            key_version: self.key_version.or_else(|| meta.map(|m| m.key_version)),
            user_email: sess.user.email.clone(),
            user_id: Some(sess.user.id.clone()),
            totp_count: self
                .bundle
                .as_ref()
                .map(|b| b.totp_entries.len())
                .unwrap_or(0),
            cred_count: self
                .bundle
                .as_ref()
                .map(|b| b.credential_entries.len())
                .unwrap_or(0),
        }
    }
}

pub type AppState = Arc<Mutex<InnerState>>;

pub fn app_data_dir() -> PathBuf {
    let base = std::env::var("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|_| std::env::temp_dir());
    let dir = base.join("MyDayVault");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

pub fn load_settings() -> AppSettings {
    let path = app_data_dir().join("settings.json");
    if let Ok(raw) = std::fs::read_to_string(&path) {
        if let Ok(mut parsed) = serde_json::from_str::<AppSettings>(&raw) {
            if parsed.supabase_url.is_empty() {
                if let Some(u) = DEFAULT_SUPABASE_URL {
                    parsed.supabase_url = u.to_string();
                }
            }
            if parsed.supabase_anon_key.is_empty() {
                if let Some(k) = DEFAULT_SUPABASE_ANON_KEY {
                    parsed.supabase_anon_key = k.to_string();
                }
            }
            return parsed;
        }
    }
    AppSettings::default()
}

pub fn save_settings(settings: &AppSettings) -> Result<(), String> {
    let path = app_data_dir().join("settings.json");
    let json = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
    std::fs::write(path, json).map_err(|e| e.to_string())
}

pub fn save_session_meta(meta: &SavedSessionMeta) {
    let path = app_data_dir().join("session.json");
    if let Ok(json) = serde_json::to_string(meta) {
        let _ = std::fs::write(path, json);
    }
}

pub fn load_session_meta() -> Option<SavedSessionMeta> {
    let path = app_data_dir().join("session.json");
    let raw = std::fs::read_to_string(path).ok()?;
    serde_json::from_str(&raw).ok()
}

pub fn delete_session_meta() {
    let _ = std::fs::remove_file(app_data_dir().join("session.json"));
}

pub fn save_offline_cache(user_id: &str, bundle: &FullVaultBundle) {
    let cache = OfflineCache {
        schema: 1,
        fetched_at: chrono::Utc::now().to_rfc3339(),
        bundle: bundle.clone(),
    };
    if let Ok(json) = serde_json::to_vec(&cache) {
        if let Ok(enc) = win_integration::dpapi::dpapi_protect(&json) {
            let _ = std::fs::write(app_data_dir().join(format!("cache-{user_id}.bin")), enc);
        }
    }
}

pub fn load_offline_cache(user_id: &str) -> Option<OfflineCache> {
    let bytes = std::fs::read(app_data_dir().join(format!("cache-{user_id}.bin"))).ok()?;
    let dec = win_integration::dpapi::dpapi_unprotect(&bytes).ok()?;
    serde_json::from_slice(&dec).ok()
}

pub fn delete_offline_cache(user_id: &str) {
    let _ = std::fs::remove_file(app_data_dir().join(format!("cache-{user_id}.bin")));
}

pub fn save_today_key(user_id: &str, key_bytes: &[u8; 32], key_version: i32) {
    let now = chrono::Local::now();
    let tomorrow = (now.date_naive() + chrono::Days::new(1))
        .and_hms_opt(0, 0, 0)
        .and_then(|dt| dt.and_local_timezone(chrono::Local).single())
        .map(|dt| dt.timestamp_millis())
        .unwrap_or_else(|| chrono::Utc::now().timestamp_millis() + 86_400_000);
    let blob = TodayKeyBlob {
        key_bytes: key_bytes.to_vec(),
        expires_at: tomorrow,
        key_version,
    };
    if let Ok(json) = serde_json::to_vec(&blob) {
        if let Ok(enc) = win_integration::dpapi::dpapi_protect(&json) {
            let _ = std::fs::write(app_data_dir().join(format!("today-{user_id}.bin")), enc);
        }
    }
}

pub fn load_today_key(user_id: &str, expected_version: i32) -> Option<[u8; 32]> {
    let path = app_data_dir().join(format!("today-{user_id}.bin"));
    let bytes = std::fs::read(&path).ok()?;
    let dec = win_integration::dpapi::dpapi_unprotect(&bytes).ok()?;
    let blob: TodayKeyBlob = serde_json::from_slice(&dec).ok()?;
    let now_ms = chrono::Utc::now().timestamp_millis();
    if now_ms >= blob.expires_at || blob.key_version != expected_version || blob.key_bytes.len() != 32 {
        let _ = std::fs::remove_file(&path);
        return None;
    }
    let mut arr = [0u8; 32];
    arr.copy_from_slice(&blob.key_bytes);
    Some(arr)
}

pub fn delete_today_key(user_id: &str) {
    let _ = std::fs::remove_file(app_data_dir().join(format!("today-{user_id}.bin")));
}

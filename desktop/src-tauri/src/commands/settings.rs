use tauri::{AppHandle, Manager, State};
use tauri_plugin_autostart::ManagerExt;

use crate::hotkey::register_palette_hotkey;
use crate::state::{save_settings, AppSettings, AppState};

#[tauri::command]
pub async fn settings_get(state: State<'_, AppState>) -> Result<AppSettings, String> {
    Ok(state.lock().await.settings.clone())
}

#[tauri::command]
pub async fn settings_set(
    app: AppHandle,
    state: State<'_, AppState>,
    input: AppSettings,
) -> Result<AppSettings, String> {
    let prev_hotkey = {
        let mut guard = state.lock().await;
        let prev = guard.settings.hotkey.clone();
        guard.settings = input.clone();
        save_settings(&guard.settings)?;
        prev
    };

    if prev_hotkey != input.hotkey {
        let _ = register_palette_hotkey(&app, &input.hotkey);
    }

    let autostart_mgr = app.autolaunch();
    if input.autostart {
        let _ = autostart_mgr.enable();
    } else {
        let _ = autostart_mgr.disable();
    }

    Ok(input)
}

#[tauri::command]
pub fn hide_palette(app: AppHandle) {
    if let Some(w) = app.get_webview_window("palette") {
        let _ = w.hide();
    }
}

#[tauri::command]
pub fn show_main_window(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GithubUpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub has_update: bool,
    pub release_url: String,
}

fn parse_semver(v: &str) -> (u64, u64, u64) {
    let clean = v
        .trim()
        .trim_start_matches("vault-v")
        .trim_start_matches('v');
    let mut parts = clean.split('.').map(|p| p.parse::<u64>().unwrap_or(0));
    (
        parts.next().unwrap_or(0),
        parts.next().unwrap_or(0),
        parts.next().unwrap_or(0),
    )
}

#[tauri::command]
pub async fn check_github_update() -> Result<GithubUpdateInfo, String> {
    let current_version = env!("CARGO_PKG_VERSION").to_string();
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(8))
        .build()
        .map_err(|e| e.to_string())?;

    let resp = client
        .get("https://api.github.com/repos/tanmle/timesheet/releases/latest")
        .header("User-Agent", "MyDayVaultDesktop")
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !resp.status().is_success() {
        return Ok(GithubUpdateInfo {
            current_version: current_version.clone(),
            latest_version: current_version,
            has_update: false,
            release_url: "https://github.com/tanmle/timesheet/releases/latest".to_string(),
        });
    }

    let json: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    let tag = json
        .get("tag_name")
        .and_then(|v| v.as_str())
        .unwrap_or(&current_version);
    let release_url = json
        .get("html_url")
        .and_then(|v| v.as_str())
        .unwrap_or("https://github.com/tanmle/timesheet/releases/latest")
        .to_string();

    let latest_clean = tag
        .trim()
        .trim_start_matches("vault-v")
        .trim_start_matches('v')
        .to_string();
    let has_update = parse_semver(&latest_clean) > parse_semver(&current_version);

    Ok(GithubUpdateInfo {
        current_version,
        latest_version: latest_clean,
        has_update,
        release_url,
    })
}

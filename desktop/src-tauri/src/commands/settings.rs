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

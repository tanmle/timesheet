use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

pub fn register_palette_hotkey(app: &AppHandle, shortcut_str: &str) -> Result<(), String> {
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    let clean = shortcut_str.trim();
    if clean.is_empty() {
        return Ok(());
    }

    gs.on_shortcut(clean, |app, _shortcut, event| {
        if event.state == ShortcutState::Pressed {
            if let Some(w) = app.get_webview_window("palette") {
                if w.is_visible().unwrap_or(false) {
                    let _ = w.hide();
                } else {
                    let _ = w.center();
                    let _ = w.show();
                    let _ = w.set_focus();
                    let _ = w.emit("palette://shown", ());
                }
            }
        }
    })
    .map_err(|e| e.to_string())
}

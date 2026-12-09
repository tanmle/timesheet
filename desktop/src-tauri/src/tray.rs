use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager};

use crate::state::AppState;

pub fn setup_tray(app: &AppHandle) -> Result<(), String> {
    let open_item =
        MenuItem::with_id(app, "open", "Open MyDay Vault", true, None::<&str>).map_err(|e| e.to_string())?;
    let palette_item =
        MenuItem::with_id(app, "palette", "Quick Copy", true, None::<&str>).map_err(|e| e.to_string())?;
    let lock_item =
        MenuItem::with_id(app, "lock", "Lock Vault", true, None::<&str>).map_err(|e| e.to_string())?;
    let quit_item =
        MenuItem::with_id(app, "quit", "Quit", true, None::<&str>).map_err(|e| e.to_string())?;

    let menu = Menu::with_items(app, &[&open_item, &palette_item, &lock_item, &quit_item])
        .map_err(|e| e.to_string())?;

    let mut builder = TrayIconBuilder::new()
        .menu(&menu)
        .tooltip("MyDay Vault")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.show();
                    let _ = w.unminimize();
                    let _ = w.set_focus();
                }
            }
            "palette" => {
                if let Some(w) = app.get_webview_window("palette") {
                    let _ = w.center();
                    let _ = w.show();
                    let _ = w.set_focus();
                    let _ = w.emit("palette://shown", ());
                }
            }
            "lock" => {
                let app_handle = app.clone();
                tauri::async_runtime::spawn(async move {
                    let state = app_handle.state::<AppState>();
                    let mut guard = state.lock().await;
                    if let Some(sess) = &guard.session {
                        crate::state::delete_today_key(&sess.user.id);
                    }
                    guard.lock();
                    let _ = app_handle.emit("vault://locked", "Locked from tray");
                    let _ = app_handle.emit("vault://changed", ());
                });
            }
            "quit" => {
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.show();
                    let _ = w.unminimize();
                    let _ = w.set_focus();
                }
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app).map_err(|e| e.to_string())?;
    Ok(())
}

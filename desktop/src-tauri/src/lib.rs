pub mod commands;
pub mod hotkey;
pub mod state;
pub mod tray;

use std::sync::Arc;
use tauri::{Emitter, Manager, WindowEvent};
use tokio::sync::Mutex;
use vault_core::totp::generate_totp;

use crate::commands::auth::{
    auth_login, auth_logout, auth_status, decrypt_bundle_into_state, open_forgot_password,
    start_realtime_for_session, try_restore_session,
};
use crate::commands::entries::{
    copy_item, cred_add, cred_delete, cred_pin, cred_update, fetch_favicon_data_url,
    otpauth_parse, password_generate, project_create, project_delete, qr_decode_clipboard,
    qr_decode_file, reveal_password, share_create, share_revoke, totp_add, totp_delete, totp_pin,
    totp_update,
};
use crate::commands::settings::{
    check_github_update, hide_palette, settings_get, settings_set, show_main_window,
};
use crate::commands::vault::{
    list_items, vault_change_passphrase, vault_lock, vault_setup, vault_status, vault_unlock,
    vault_unlock_recovery,
};
use crate::state::{load_settings, save_offline_cache, AppState, InnerState, TotpCodeTick};

const IDLE_LOCK_MS: i64 = 15 * 60 * 1000;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let settings = load_settings();
    let initial_hotkey = settings.hotkey.clone();
    let start_minimized = settings.start_minimized;
    let app_state: AppState = Arc::new(Mutex::new(InnerState::new(settings)));

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.show();
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec![]),
        ))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(app_state.clone())
        .invoke_handler(tauri::generate_handler![
            auth_login,
            auth_logout,
            auth_status,
            open_forgot_password,
            vault_status,
            vault_setup,
            vault_unlock,
            vault_unlock_recovery,
            vault_lock,
            vault_change_passphrase,
            list_items,
            totp_add,
            totp_update,
            totp_delete,
            totp_pin,
            otpauth_parse,
            qr_decode_file,
            qr_decode_clipboard,
            cred_add,
            cred_update,
            cred_delete,
            cred_pin,
            reveal_password,
            copy_item,
            password_generate,
            project_create,
            project_delete,
            share_create,
            share_revoke,
            fetch_favicon_data_url,
            settings_get,
            settings_set,
            hide_palette,
            show_main_window,
            check_github_update,
        ])
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
            } else if window.label() == "palette" {
                if let WindowEvent::Focused(false) = event {
                    let _ = window.hide();
                }
            }
        })
        .setup(move |app| {
            let handle = app.handle().clone();
            if start_minimized {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.hide();
                }
            }

            let _ = tray::setup_tray(&handle);
            let _ = hotkey::register_palette_hotkey(&handle, &initial_hotkey);

            // Windows session lock / sleep -> auto-lock vault
            let lock_handle = handle.clone();
            win_integration::session_lock::on_session_lock(move || {
                let h = lock_handle.clone();
                tauri::async_runtime::spawn(async move {
                    let state = h.state::<AppState>();
                    let mut guard = state.lock().await;
                    if guard.vault_key.is_some() {
                        guard.lock();
                        let _ = h.emit("vault://locked", "Windows session locked");
                        let _ = h.emit("vault://changed", ());
                    }
                });
            });

            // Restore session in background
            let restore_handle = handle.clone();
            let restore_state = app_state.clone();
            tauri::async_runtime::spawn(async move {
                try_restore_session(restore_handle, restore_state).await;
            });

            // 1s TOTP code ticker
            let tick_handle = handle.clone();
            let tick_state = app_state.clone();
            tauri::async_runtime::spawn(async move {
                let mut interval = tokio::time::interval(std::time::Duration::from_secs(1));
                loop {
                    interval.tick().await;
                    let now_ms = chrono::Utc::now().timestamp_millis() as u64;
                    let ticks: Option<Vec<TotpCodeTick>> = {
                        let guard = tick_state.lock().await;
                        if guard.vault_key.is_none() {
                            None
                        } else {
                            let mut out = Vec::new();
                            for t in guard.totps.iter().chain(guard.shared_totps.iter()) {
                                if t.decrypt_error || t.secret.is_empty() {
                                    continue;
                                }
                                if let Ok(snap) = generate_totp(
                                    &t.secret,
                                    t.digits,
                                    t.period,
                                    t.algorithm,
                                    now_ms,
                                ) {
                                    out.push(TotpCodeTick {
                                        id: t.id.clone(),
                                        code: snap.code,
                                        next_code: snap.next_code,
                                        remaining: snap.remaining,
                                        period: snap.period,
                                    });
                                }
                            }
                            for sc in &guard.shared_creds {
                                if let Some(st) = &sc.shared_totp {
                                    if let Ok(snap) = generate_totp(
                                        &st.secret,
                                        st.digits,
                                        st.period,
                                        st.algorithm,
                                        now_ms,
                                    ) {
                                        out.push(TotpCodeTick {
                                            id: sc.id.clone(),
                                            code: snap.code,
                                            next_code: snap.next_code,
                                            remaining: snap.remaining,
                                            period: snap.period,
                                        });
                                    }
                                }
                            }
                            Some(out)
                        }
                    };
                    if let Some(list) = ticks {
                        let _ = tick_handle.emit("vault://codes", list);
                    }
                }
            });

            // 15s idle auto-lock + offline recovery health-check
            let bg_handle = handle.clone();
            let bg_state = app_state.clone();
            tauri::async_runtime::spawn(async move {
                let mut interval = tokio::time::interval(std::time::Duration::from_secs(15));
                loop {
                    interval.tick().await;
                    let (should_lock, offline_info) = {
                        let guard = bg_state.lock().await;
                        let now_ms = chrono::Utc::now().timestamp_millis();
                        let idle_expired = guard.vault_key.is_some()
                            && guard.last_activity_ms > 0
                            && (now_ms - guard.last_activity_ms) >= IDLE_LOCK_MS;

                        let offline_check = if guard.offline {
                            guard.session.as_ref().and_then(|s| {
                                guard.client().ok().map(|c| {
                                    (
                                        c,
                                        s.refresh_token.clone(),
                                        s.user.id.clone(),
                                        guard.settings.supabase_url.clone(),
                                        guard.settings.supabase_anon_key.clone(),
                                        s.user.email.clone().unwrap_or_default(),
                                    )
                                })
                            })
                        } else {
                            None
                        };
                        (idle_expired, offline_check)
                    };

                    if should_lock {
                        let mut guard = bg_state.lock().await;
                        guard.lock();
                        let _ = bg_handle.emit("vault://locked", "Auto-locked after 15 minutes of inactivity");
                        let _ = bg_handle.emit("vault://changed", ());
                    }

                    if let Some((client, rt, uid, url, anon, email)) = offline_info {
                        if client.health_check().await {
                            if let Ok(sess) = client.refresh_session(&rt).await {
                                let _ = win_integration::keyring_store::save_refresh_token(
                                    &url,
                                    &email,
                                    &sess.refresh_token,
                                );
                                let jwt = sess.access_token.clone();
                                if let Ok(bundle) = client.get_full_vault_data(&jwt, &uid).await {
                                    save_offline_cache(&uid, &bundle);
                                    {
                                        let mut guard = bg_state.lock().await;
                                        guard.session = Some(sess);
                                        guard.offline = false;
                                        guard.offline_fetched_at = None;
                                        if let Some(key) = guard.vault_key.as_ref().map(|k| **k) {
                                            let pub_k = guard.identity_public_key.clone();
                                            let priv_k = guard.identity_private_key.as_ref().map(|p| p.to_string());
                                            let _ = decrypt_bundle_into_state(&mut guard, key, &bundle, pub_k, priv_k);
                                        }
                                        guard.bundle = Some(bundle);
                                    }
                                    start_realtime_for_session(
                                        bg_handle.clone(),
                                        bg_state.clone(),
                                        url,
                                        anon,
                                        uid,
                                        jwt,
                                    )
                                    .await;
                                    let _ = bg_handle.emit("vault://offline", false);
                                    let _ = bg_handle.emit("vault://changed", ());
                                }
                            }
                        }
                    }
                }
            });

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

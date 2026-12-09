use std::collections::HashMap;
use supa_client::auth::AuthSession;
use supa_client::realtime::{spawn_realtime_listener, RealtimeEvent};
use supa_client::rest::FullVaultBundle;
use tauri::{AppHandle, Emitter, State};
use tokio::sync::{mpsc, watch};
use vault_core::aead::decrypt_text;
use vault_core::identity::{decrypt_private_key, encrypt_private_key, generate_identity_keypair};
use vault_core::models::{CredentialSecretPayload, SharedCredentialPayload, SharedTotpPayload};
use vault_core::share::decrypt_share;
use vault_core::verifier::verify_key;
use zeroize::Zeroizing;

use crate::state::{
    delete_offline_cache, delete_session_meta, delete_today_key, load_offline_cache,
    load_session_meta, load_today_key, save_offline_cache, save_session_meta, save_today_key,
    AppState, SavedSessionMeta, SharedTotpInternal, UnlockedCredInternal, UnlockedTotpInternal,
    VaultStatusView,
};

pub async fn ensure_fresh_jwt(state: &AppState) -> Result<(supa_client::SupaClient, String, String), String> {
    let (client, sess, url, email) = {
        let guard = state.lock().await;
        if guard.offline {
            return Err("Offline mode — read-only".into());
        }
        let client = guard.client()?;
        let sess = guard
            .session
            .clone()
            .ok_or_else(|| "Not signed in".to_string())?;
        let url = guard.settings.supabase_url.clone();
        let email = sess.user.email.clone().unwrap_or_default();
        (client, sess, url, email)
    };

    let now = chrono::Utc::now().timestamp();
    if sess.expires_at - now > 60 {
        return Ok((client, sess.access_token, sess.user.id));
    }

    let refreshed = client
        .refresh_session(&sess.refresh_token)
        .await
        .map_err(|e| e.to_string())?;
    let _ = win_integration::keyring_store::save_refresh_token(
        &url,
        &email,
        &refreshed.refresh_token,
    );
    let mut guard = state.lock().await;
    if let Some(tx) = &guard.realtime_token {
        let _ = tx.send(refreshed.access_token.clone());
    }
    let jwt = refreshed.access_token.clone();
    let uid = refreshed.user.id.clone();
    guard.session = Some(refreshed);
    Ok((client, jwt, uid))
}

pub fn decrypt_bundle_into_state(
    guard: &mut crate::state::InnerState,
    key: [u8; 32],
    bundle: &FullVaultBundle,
    pub_key: Option<String>,
    priv_key: Option<String>,
) -> Result<(), String> {
    let meta = bundle
        .meta
        .as_ref()
        .ok_or_else(|| "Vault not initialized".to_string())?;
    verify_key(&key, &meta.verifier_ciphertext, &meta.verifier_iv)
        .map_err(|e| e.to_string())?;

    let mut totps = Vec::with_capacity(bundle.totp_entries.len());
    for row in &bundle.totp_entries {
        match decrypt_text(&key, &row.ciphertext, &row.iv) {
            Ok(secret) => totps.push(UnlockedTotpInternal {
                id: row.id.clone(),
                title: row.title.clone(),
                issuer: row.issuer.clone(),
                account_label: row.account_label.clone(),
                category: row.category.clone(),
                secret: Zeroizing::new(secret),
                digits: row.digits,
                period: row.period,
                algorithm: row.algorithm,
                is_pinned: row.is_pinned,
                decrypt_error: false,
                shared_by: None,
                share_owner_id: None,
                share_expires_at: None,
            }),
            Err(_) => totps.push(UnlockedTotpInternal {
                id: row.id.clone(),
                title: row.title.clone(),
                issuer: row.issuer.clone(),
                account_label: row.account_label.clone(),
                category: row.category.clone(),
                secret: Zeroizing::new(String::new()),
                digits: row.digits,
                period: row.period,
                algorithm: row.algorithm,
                is_pinned: row.is_pinned,
                decrypt_error: true,
                shared_by: None,
                share_owner_id: None,
                share_expires_at: None,
            }),
        }
    }

    let mut creds = Vec::with_capacity(bundle.credential_entries.len());
    for row in &bundle.credential_entries {
        match decrypt_text(&key, &row.ciphertext, &row.iv)
            .ok()
            .and_then(|s| serde_json::from_str::<CredentialSecretPayload>(&s).ok())
        {
            Some(payload) => creds.push(UnlockedCredInternal {
                id: row.id.clone(),
                title: row.title.clone(),
                url: row.url.clone(),
                category: row.category.clone(),
                username: payload.username,
                password: Zeroizing::new(payload.password),
                notes: Zeroizing::new(payload.notes),
                totp_entry_id: row.totp_entry_id.clone(),
                is_pinned: row.is_pinned,
                decrypt_error: false,
                shared_totp: None,
                shared_by: None,
                share_owner_id: None,
                share_expires_at: None,
            }),
            None => creds.push(UnlockedCredInternal {
                id: row.id.clone(),
                title: row.title.clone(),
                url: row.url.clone(),
                category: row.category.clone(),
                username: String::new(),
                password: Zeroizing::new(String::new()),
                notes: Zeroizing::new(String::new()),
                totp_entry_id: row.totp_entry_id.clone(),
                is_pinned: row.is_pinned,
                decrypt_error: true,
                shared_totp: None,
                shared_by: None,
                share_owner_id: None,
                share_expires_at: None,
            }),
        }
    }

    let mut name_map = HashMap::new();
    for m in &bundle.members {
        let label = m
            .full_name
            .as_deref()
            .filter(|s| !s.is_empty())
            .or(m.email.as_deref())
            .unwrap_or("Member")
            .to_string();
        name_map.insert(m.id.clone(), label);
    }

    let mut shared_totps = Vec::new();
    let mut shared_creds = Vec::new();
    if let Some(ref pkcs8) = priv_key {
        for share in &bundle.received_shares {
            let owner_name = name_map
                .get(&share.owner_id)
                .cloned()
                .unwrap_or_else(|| "Teammate".to_string());
            let Ok(plain) = decrypt_share(
                pkcs8,
                &share.sender_public_key,
                &share.ciphertext,
                &share.iv,
            ) else {
                continue;
            };
            if share.item_type == "credential" {
                if let Ok(payload) = serde_json::from_str::<SharedCredentialPayload>(&plain) {
                    shared_creds.push(UnlockedCredInternal {
                        id: format!("share-{}", share.id),
                        title: share.title.clone(),
                        url: share.url.clone(),
                        category: "Shared".to_string(),
                        username: payload.username,
                        password: Zeroizing::new(payload.password),
                        notes: Zeroizing::new(payload.notes),
                        totp_entry_id: None,
                        is_pinned: false,
                        decrypt_error: false,
                        shared_totp: payload.totp.map(|t| SharedTotpInternal {
                            secret: Zeroizing::new(t.secret),
                            digits: t.digits,
                            period: t.period,
                            algorithm: t.algorithm,
                        }),
                        shared_by: Some(owner_name),
                        share_owner_id: Some(share.owner_id.clone()),
                        share_expires_at: share.expires_at.clone(),
                    });
                }
            } else if let Ok(payload) = serde_json::from_str::<SharedTotpPayload>(&plain) {
                shared_totps.push(UnlockedTotpInternal {
                    id: format!("share-{}", share.id),
                    title: share.title.clone(),
                    issuer: if share.issuer.is_empty() {
                        share.title.clone()
                    } else {
                        share.issuer.clone()
                    },
                    account_label: format!("Shared by {owner_name}"),
                    category: "Shared".to_string(),
                    secret: Zeroizing::new(payload.secret),
                    digits: payload.digits,
                    period: payload.period,
                    algorithm: payload.algorithm,
                    is_pinned: false,
                    decrypt_error: false,
                    shared_by: Some(owner_name),
                    share_owner_id: Some(share.owner_id.clone()),
                    share_expires_at: share.expires_at.clone(),
                });
            }
        }
    }

    guard.vault_key = Some(Zeroizing::new(key));
    guard.identity_public_key = pub_key;
    guard.identity_private_key = priv_key.map(Zeroizing::new);
    guard.key_version = Some(meta.key_version);
    guard.last_activity_ms = chrono::Utc::now().timestamp_millis();
    guard.totps = totps;
    guard.creds = creds;
    guard.shared_totps = shared_totps;
    guard.shared_creds = shared_creds;
    Ok(())
}

pub async fn start_realtime_for_session(
    app: AppHandle,
    state: AppState,
    url: String,
    anon_key: String,
    user_id: String,
    jwt: String,
) {
    let (stop_tx, stop_rx) = watch::channel(false);
    let (token_tx, token_rx) = watch::channel(jwt);
    let (ev_tx, mut ev_rx) = mpsc::channel::<RealtimeEvent>(32);

    {
        let mut guard = state.lock().await;
        guard.stop_realtime();
        guard.realtime_stop = Some(stop_tx);
        guard.realtime_token = Some(token_tx);
    }

    spawn_realtime_listener(url, anon_key, user_id, token_rx, ev_tx, stop_rx);

    tauri::async_runtime::spawn(async move {
        let mut pending = false;
        let mut was_disconnected = false;
        loop {
            let ev = if pending {
                tokio::select! {
                    maybe_ev = ev_rx.recv() => match maybe_ev {
                        Some(e) => Some(e),
                        None => break,
                    },
                    _ = tokio::time::sleep(std::time::Duration::from_millis(300)) => None,
                }
            } else {
                match ev_rx.recv().await {
                    Some(e) => Some(e),
                    None => break,
                }
            };

            match ev {
                Some(RealtimeEvent::KeyVersionChanged(new_ver)) => {
                    let mut guard = state.lock().await;
                    if let Some(cur) = guard.key_version {
                        if new_ver != cur {
                            if let Some(sess) = &guard.session {
                                delete_today_key(&sess.user.id);
                            }
                            guard.lock();
                            let _ = app.emit("vault://locked", "Passphrase changed on another device");
                            let _ = app.emit("vault://changed", ());
                        }
                    }
                    pending = false;
                }
                Some(RealtimeEvent::VaultChanged) => {
                    pending = true;
                }
                Some(RealtimeEvent::Connected) => {
                    if was_disconnected {
                        was_disconnected = false;
                        pending = true;
                    }
                }
                Some(RealtimeEvent::Disconnected) => {
                    was_disconnected = true;
                }
                None => {
                    pending = false;
                    if let Ok((client, jwt, uid)) = ensure_fresh_jwt(&state).await {
                        if let Ok(bundle) = client.get_full_vault_data(&jwt, &uid).await {
                            save_offline_cache(&uid, &bundle);
                            let mut guard = state.lock().await;
                            let remote_ver = bundle.meta.as_ref().map(|m| m.key_version);
                            if let (Some(cur), Some(rem)) = (guard.key_version, remote_ver) {
                                if cur != rem {
                                    delete_today_key(&uid);
                                    guard.lock();
                                    guard.bundle = Some(bundle);
                                    let _ = app.emit("vault://locked", "Passphrase changed on another device");
                                    let _ = app.emit("vault://changed", ());
                                    continue;
                                }
                            }
                            guard.offline = false;
                            guard.offline_fetched_at = None;
                            if let Some(key) = guard.vault_key.as_ref().map(|k| **k) {
                                let pub_k = guard.identity_public_key.clone();
                                let priv_k = guard.identity_private_key.as_ref().map(|p| p.to_string());
                                let _ = decrypt_bundle_into_state(&mut guard, key, &bundle, pub_k, priv_k);
                            }
                            guard.bundle = Some(bundle);
                            let _ = app.emit("vault://changed", ());
                        }
                    }
                }
            }
        }
    });
}

pub async fn unlock_with_key_internal(
    state: &AppState,
    key: [u8; 32],
    remember_today: bool,
    force_change_pass: bool,
) -> Result<(), String> {
    let (client_opt, jwt_opt, uid, bundle, offline) = {
        let guard = state.lock().await;
        let sess = guard
            .session
            .as_ref()
            .ok_or_else(|| "Not signed in".to_string())?;
        let bundle = guard
            .bundle
            .clone()
            .ok_or_else(|| "Vault not found".to_string())?;
        (
            guard.client().ok(),
            Some(sess.access_token.clone()),
            sess.user.id.clone(),
            bundle,
            guard.offline,
        )
    };

    let meta = bundle
        .meta
        .as_ref()
        .ok_or_else(|| "Vault not initialized".to_string())?;
    verify_key(&key, &meta.verifier_ciphertext, &meta.verifier_iv).map_err(|e| e.to_string())?;

    let mut pub_key = meta.public_key.clone();
    let priv_key = if let (Some(_), Some(enc_p), Some(p_iv)) = (
        &pub_key,
        &meta.encrypted_private_key,
        &meta.private_key_iv,
    ) {
        Some(decrypt_private_key(&key, enc_p, p_iv).map_err(|e| e.to_string())?)
    } else if !offline {
        let pair = generate_identity_keypair().map_err(|e| e.to_string())?;
        let enc = encrypt_private_key(&key, &pair.private_key_pkcs8_b64).map_err(|e| e.to_string())?;
        if let (Some(c), Some(jwt)) = (client_opt, jwt_opt) {
            c.save_identity_keys(&jwt, &uid, &pair.public_key_spki_b64, &enc.ciphertext, &enc.iv)
                .await
                .map_err(|e| e.to_string())?;
        }
        pub_key = Some(pair.public_key_spki_b64);
        Some(pair.private_key_pkcs8_b64)
    } else {
        None
    };

    if remember_today {
        save_today_key(&uid, &key, meta.key_version);
    }

    let mut guard = state.lock().await;
    decrypt_bundle_into_state(&mut guard, key, &bundle, pub_key, priv_key)?;
    guard.must_change_passphrase = force_change_pass;
    Ok(())
}

pub async fn try_restore_session(app: AppHandle, state: AppState) {
    let Some(saved) = load_session_meta() else {
        return;
    };
    let Ok(Some(rt)) = win_integration::keyring_store::load_refresh_token(&saved.url, &saved.email)
    else {
        return;
    };
    let client = {
        let guard = state.lock().await;
        match guard.client() {
            Ok(c) => c,
            Err(_) => return,
        }
    };

    match client.refresh_session(&rt).await {
        Ok(sess) => {
            let _ = win_integration::keyring_store::save_refresh_token(
                &saved.url,
                &saved.email,
                &sess.refresh_token,
            );
            let uid = sess.user.id.clone();
            let jwt = sess.access_token.clone();
            if let Ok(bundle) = client.get_full_vault_data(&jwt, &uid).await {
                save_offline_cache(&uid, &bundle);
                let today_key = bundle
                    .meta
                    .as_ref()
                    .and_then(|m| load_today_key(&uid, m.key_version));
                {
                    let mut guard = state.lock().await;
                    guard.session = Some(sess);
                    guard.offline = false;
                    guard.offline_fetched_at = None;
                    guard.bundle = Some(bundle);
                }
                if let Some(k) = today_key {
                    let _ = unlock_with_key_internal(&state, k, false, false).await;
                }
                let (url, anon) = {
                    let g = state.lock().await;
                    (g.settings.supabase_url.clone(), g.settings.supabase_anon_key.clone())
                };
                start_realtime_for_session(app.clone(), state.clone(), url, anon, uid, jwt).await;
                let _ = app.emit("vault://changed", ());
            }
        }
        Err(_) => {
            if let Some(cache) = load_offline_cache(&saved.user_id) {
                let today_key = cache
                    .bundle
                    .meta
                    .as_ref()
                    .and_then(|m| load_today_key(&saved.user_id, m.key_version));
                {
                    let mut guard = state.lock().await;
                    guard.session = Some(AuthSession {
                        access_token: String::new(),
                        refresh_token: rt,
                        expires_at: 0,
                        user: supa_client::auth::AuthUser {
                            id: saved.user_id.clone(),
                            email: Some(saved.email.clone()),
                        },
                    });
                    guard.offline = true;
                    guard.offline_fetched_at = Some(cache.fetched_at);
                    guard.bundle = Some(cache.bundle);
                }
                if let Some(k) = today_key {
                    let _ = unlock_with_key_internal(&state, k, false, false).await;
                }
                let _ = app.emit("vault://offline", true);
                let _ = app.emit("vault://changed", ());
            }
        }
    }
}

#[tauri::command]
pub async fn auth_login(
    app: AppHandle,
    state: State<'_, AppState>,
    email: String,
    password: String,
) -> Result<VaultStatusView, String> {
    let (client, url, anon) = {
        let guard = state.lock().await;
        (
            guard.client()?,
            guard.settings.supabase_url.clone(),
            guard.settings.supabase_anon_key.clone(),
        )
    };

    let sess = client
        .sign_in_with_password(&email, &password)
        .await
        .map_err(|e| e.to_string())?;
    let uid = sess.user.id.clone();
    let user_email = sess.user.email.clone().unwrap_or_else(|| email.clone());
    let jwt = sess.access_token.clone();

    let _ = win_integration::keyring_store::save_refresh_token(
        &url,
        &user_email,
        &sess.refresh_token,
    );
    save_session_meta(&SavedSessionMeta {
        url: url.clone(),
        email: user_email,
        user_id: uid.clone(),
    });

    let bundle = client
        .get_full_vault_data(&jwt, &uid)
        .await
        .map_err(|e| e.to_string())?;
    save_offline_cache(&uid, &bundle);

    let today_key = bundle
        .meta
        .as_ref()
        .and_then(|m| load_today_key(&uid, m.key_version));

    {
        let mut guard = state.lock().await;
        guard.session = Some(sess);
        guard.offline = false;
        guard.offline_fetched_at = None;
        guard.bundle = Some(bundle);
    }

    if let Some(k) = today_key {
        let _ = unlock_with_key_internal(&state, k, false, false).await;
    }

    start_realtime_for_session(app.clone(), state.inner().clone(), url, anon, uid, jwt).await;
    let status = state.lock().await.status_view();
    let _ = app.emit("vault://changed", ());
    Ok(status)
}

#[tauri::command]
pub async fn auth_logout(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let (client_opt, jwt_opt, uid_opt, url, email_opt) = {
        let mut guard = state.lock().await;
        guard.stop_realtime();
        let client_opt = guard.client().ok();
        let jwt_opt = guard.session.as_ref().map(|s| s.access_token.clone());
        let uid_opt = guard.session.as_ref().map(|s| s.user.id.clone());
        let email_opt = guard.session.as_ref().and_then(|s| s.user.email.clone());
        let url = guard.settings.supabase_url.clone();
        guard.lock();
        guard.session = None;
        guard.bundle = None;
        guard.offline = false;
        guard.offline_fetched_at = None;
        (client_opt, jwt_opt, uid_opt, url, email_opt)
    };

    if let (Some(c), Some(jwt)) = (client_opt, jwt_opt) {
        if !jwt.is_empty() {
            let _ = c.sign_out(&jwt).await;
        }
    }
    if let Some(uid) = uid_opt {
        delete_offline_cache(&uid);
        delete_today_key(&uid);
    }
    if let Some(email) = email_opt {
        let _ = win_integration::keyring_store::delete_refresh_token(&url, &email);
    }
    delete_session_meta();
    let _ = app.emit("vault://changed", ());
    Ok(())
}

#[tauri::command]
pub async fn auth_status(state: State<'_, AppState>) -> Result<VaultStatusView, String> {
    Ok(state.lock().await.status_view())
}

#[allow(deprecated)]
#[tauri::command]
pub async fn open_forgot_password(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let url = state.lock().await.settings.supabase_url.clone();
    if url.is_empty() {
        return Err("Supabase URL not configured".into());
    }
    use tauri_plugin_shell::ShellExt;
    app.shell()
        .open(format!("{url}/login"), None)
        .map_err(|e| e.to_string())
}

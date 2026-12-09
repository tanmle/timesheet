use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::Deserialize;
use tauri::{AppHandle, Emitter, State};
use vault_core::aead::encrypt_text;
use vault_core::models::{CredentialSecretPayload, SharedCredentialPayload, SharedTotpPayload};
use vault_core::otpauth::{parse_otpauth_uri, ParsedOtpAuth};
use vault_core::password_gen::generate_strong_password;
use vault_core::share::encrypt_share;
use vault_core::totp::{clean_base32, generate_totp, TotpAlgorithm};
use zeroize::Zeroizing;

use crate::commands::auth::{decrypt_bundle_into_state, ensure_fresh_jwt};
use crate::state::{save_offline_cache, AppState};

async fn check_key_version_and_resync_guard(
    app: &AppHandle,
    state: &AppState,
    client: &supa_client::SupaClient,
    jwt: &str,
    uid: &str,
) -> Result<[u8; 32], String> {
    let (key, local_ver) = {
        let mut guard = state.lock().await;
        if guard.offline {
            return Err("Offline mode — read-only".into());
        }
        guard.last_activity_ms = chrono::Utc::now().timestamp_millis();
        let k = guard
            .vault_key
            .as_ref()
            .map(|z| **z)
            .ok_or_else(|| "Vault is locked".to_string())?;
        let v = guard.key_version.unwrap_or(1);
        (k, v)
    };

    if let Ok(Some(remote_ver)) = client.get_key_version(jwt, uid).await {
        if remote_ver != local_ver {
            let mut guard = state.lock().await;
            crate::state::delete_today_key(uid);
            guard.lock();
            let _ = app.emit("vault://locked", "Passphrase changed on another device");
            let _ = app.emit("vault://changed", ());
            return Err("Passphrase changed on another device — vault locked".into());
        }
    }
    Ok(key)
}

async fn refresh_bundle(app: &AppHandle, state: &AppState, client: &supa_client::SupaClient, jwt: &str, uid: &str) {
    if let Ok(bundle) = client.get_full_vault_data(jwt, uid).await {
        save_offline_cache(uid, &bundle);
        let mut guard = state.lock().await;
        if let Some(key) = guard.vault_key.as_ref().map(|k| **k) {
            let pub_k = guard.identity_public_key.clone();
            let priv_k = guard.identity_private_key.as_ref().map(|p| p.to_string());
            let _ = decrypt_bundle_into_state(&mut guard, key, &bundle, pub_k, priv_k);
        }
        guard.bundle = Some(bundle);
        let _ = app.emit("vault://changed", ());
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TotpInput {
    pub title: Option<String>,
    pub issuer: String,
    pub account_label: Option<String>,
    pub category: Option<String>,
    pub secret: Option<String>,
    pub digits: Option<u8>,
    pub period: Option<u64>,
    pub algorithm: Option<TotpAlgorithm>,
}

#[tauri::command]
pub async fn totp_add(
    app: AppHandle,
    state: State<'_, AppState>,
    input: TotpInput,
) -> Result<(), String> {
    let (client, jwt, uid) = ensure_fresh_jwt(&state).await?;
    let key = check_key_version_and_resync_guard(&app, &state, &client, &jwt, &uid).await?;
    let raw_secret = input
        .secret
        .as_deref()
        .ok_or_else(|| "Secret is required".to_string())?;
    let cleaned = clean_base32(raw_secret).map_err(|e| e.to_string())?;
    let enc = encrypt_text(&key, &cleaned).map_err(|e| e.to_string())?;

    let body = serde_json::json!({
        "user_id": uid,
        "title": input.title.unwrap_or_default().trim(),
        "issuer": input.issuer.trim(),
        "account_label": input.account_label.unwrap_or_default().trim(),
        "category": input.category.unwrap_or_else(|| "General".into()).trim(),
        "ciphertext": enc.ciphertext,
        "iv": enc.iv,
        "digits": if input.digits == Some(8) { 8 } else { 6 },
        "period": match input.period { Some(15) => 15, Some(60) => 60, _ => 30 },
        "algorithm": input.algorithm.unwrap_or_default(),
    });
    client.add_totp_entry(&jwt, &body).await.map_err(|e| e.to_string())?;
    refresh_bundle(&app, &state, &client, &jwt, &uid).await;
    Ok(())
}

#[tauri::command]
pub async fn totp_update(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    input: TotpInput,
) -> Result<(), String> {
    let (client, jwt, uid) = ensure_fresh_jwt(&state).await?;
    let key = check_key_version_and_resync_guard(&app, &state, &client, &jwt, &uid).await?;

    let mut body = serde_json::json!({
        "title": input.title.unwrap_or_default().trim(),
        "issuer": input.issuer.trim(),
        "account_label": input.account_label.unwrap_or_default().trim(),
        "category": input.category.unwrap_or_else(|| "General".into()).trim(),
        "digits": if input.digits == Some(8) { 8 } else { 6 },
        "period": match input.period { Some(15) => 15, Some(60) => 60, _ => 30 },
        "algorithm": input.algorithm.unwrap_or_default(),
        "updated_at": chrono::Utc::now().to_rfc3339(),
    });
    if let Some(sec) = input.secret.as_deref().map(|s| s.trim()).filter(|s| !s.is_empty()) {
        let cleaned = clean_base32(sec).map_err(|e| e.to_string())?;
        let enc = encrypt_text(&key, &cleaned).map_err(|e| e.to_string())?;
        body["ciphertext"] = serde_json::json!(enc.ciphertext);
        body["iv"] = serde_json::json!(enc.iv);
    }

    client
        .update_totp_entry(&jwt, &id, &uid, &body)
        .await
        .map_err(|e| e.to_string())?;
    refresh_bundle(&app, &state, &client, &jwt, &uid).await;
    Ok(())
}

#[tauri::command]
pub async fn totp_delete(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<(), String> {
    let (client, jwt, uid) = ensure_fresh_jwt(&state).await?;
    let _ = check_key_version_and_resync_guard(&app, &state, &client, &jwt, &uid).await?;
    client
        .delete_totp_entry(&jwt, &id, &uid)
        .await
        .map_err(|e| e.to_string())?;
    refresh_bundle(&app, &state, &client, &jwt, &uid).await;
    Ok(())
}

#[tauri::command]
pub async fn totp_pin(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    pinned: bool,
) -> Result<(), String> {
    let (client, jwt, uid) = ensure_fresh_jwt(&state).await?;
    let _ = check_key_version_and_resync_guard(&app, &state, &client, &jwt, &uid).await?;
    client
        .toggle_totp_pin(&jwt, &id, &uid, pinned)
        .await
        .map_err(|e| e.to_string())?;
    refresh_bundle(&app, &state, &client, &jwt, &uid).await;
    Ok(())
}

#[tauri::command]
pub fn otpauth_parse(uri: String) -> Result<ParsedOtpAuth, String> {
    parse_otpauth_uri(&uri).map_err(|e| e.to_string())
}

fn try_rqrr_luma(gray: image::GrayImage) -> Option<String> {
    let mut prepared = rqrr::PreparedImage::prepare(gray);
    for grid in prepared.detect_grids() {
        if let Ok((_meta, content)) = grid.decode() {
            return Some(content);
        }
    }
    None
}

fn decode_qr_from_rgba(width: u32, height: u32, rgba: Vec<u8>) -> Result<String, String> {
    if width == 0 || height == 0 || rgba.len() < (width as usize) * (height as usize) * 4 {
        return Err("Invalid image buffer".into());
    }
    let pad = 24u32;
    let pw = width + pad * 2;
    let ph = height + pad * 2;
    let mut luma = image::GrayImage::from_pixel(pw, ph, image::Luma([255u8]));

    // Alpha-composite onto solid white + add 24px white quiet zone
    for y in 0..height {
        for x in 0..width {
            let idx = ((y * width + x) * 4) as usize;
            let r = rgba[idx] as f32;
            let g = rgba[idx + 1] as f32;
            let b = rgba[idx + 2] as f32;
            let a = rgba[idx + 3] as f32 / 255.0;
            let lum = 0.299 * r + 0.587 * g + 0.114 * b;
            let composited = (lum * a + 255.0 * (1.0 - a)).round().clamp(0.0, 255.0) as u8;
            luma.put_pixel(x + pad, y + pad, image::Luma([composited]));
        }
    }

    if let Some(res) = try_rqrr_luma(luma.clone()) {
        return Ok(res);
    }

    // Try inverted (white-on-dark QR codes)
    let mut inverted = luma.clone();
    for p in inverted.pixels_mut() {
        p.0[0] = 255 - p.0[0];
    }
    if let Some(res) = try_rqrr_luma(inverted) {
        return Ok(res);
    }

    // Try 2x upscale for small/low-res QR screenshots
    let scaled = image::imageops::resize(
        &luma,
        pw * 2,
        ph * 2,
        image::imageops::FilterType::Nearest,
    );
    if let Some(res) = try_rqrr_luma(scaled) {
        return Ok(res);
    }

    Err("No QR code found in image".into())
}

#[tauri::command]
pub fn qr_decode_file(path: String) -> Result<String, String> {
    let img = image::open(&path).map_err(|e| format!("Failed to open image: {e}"))?;
    let rgba = img.to_rgba8();
    decode_qr_from_rgba(rgba.width(), rgba.height(), rgba.into_raw())
}

#[tauri::command]
pub fn qr_decode_clipboard() -> Result<String, String> {
    if let Ok((w, h, rgba)) = win_integration::clipboard::clipboard_get_image_rgba() {
        return decode_qr_from_rgba(w as u32, h as u32, rgba);
    }
    if let Ok(paths) = win_integration::clipboard::clipboard_get_file_paths() {
        for path in paths {
            if let Ok(decoded) = qr_decode_file(path) {
                return Ok(decoded);
            }
        }
    }
    if let Ok(txt) = win_integration::clipboard::clipboard_get_text() {
        if txt.trim().to_ascii_lowercase().starts_with("otpauth://") {
            return Ok(txt.trim().to_string());
        }
    }
    Err("No QR code image or file found in clipboard".into())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CredInput {
    pub title: String,
    pub url: Option<String>,
    pub category: Option<String>,
    pub username: Option<String>,
    pub password: Option<String>,
    pub notes: Option<String>,
    pub totp_entry_id: Option<String>,
}

#[tauri::command]
pub async fn cred_add(
    app: AppHandle,
    state: State<'_, AppState>,
    input: CredInput,
) -> Result<(), String> {
    let (client, jwt, uid) = ensure_fresh_jwt(&state).await?;
    let key = check_key_version_and_resync_guard(&app, &state, &client, &jwt, &uid).await?;
    let payload = serde_json::to_string(&CredentialSecretPayload {
        username: input.username.unwrap_or_default(),
        password: input.password.unwrap_or_default(),
        notes: input.notes.unwrap_or_default(),
    })
    .map_err(|e| e.to_string())?;
    let enc = encrypt_text(&key, &payload).map_err(|e| e.to_string())?;

    let body = serde_json::json!({
        "user_id": uid,
        "title": input.title.trim(),
        "url": input.url.unwrap_or_default().trim(),
        "category": input.category.unwrap_or_else(|| "General".into()).trim(),
        "ciphertext": enc.ciphertext,
        "iv": enc.iv,
        "totp_entry_id": input.totp_entry_id,
    });
    client
        .add_credential_entry(&jwt, &body)
        .await
        .map_err(|e| e.to_string())?;
    refresh_bundle(&app, &state, &client, &jwt, &uid).await;
    Ok(())
}

#[tauri::command]
pub async fn cred_update(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    input: CredInput,
) -> Result<(), String> {
    let (client, jwt, uid) = ensure_fresh_jwt(&state).await?;
    let key = check_key_version_and_resync_guard(&app, &state, &client, &jwt, &uid).await?;
    let payload = serde_json::to_string(&CredentialSecretPayload {
        username: input.username.unwrap_or_default(),
        password: input.password.unwrap_or_default(),
        notes: input.notes.unwrap_or_default(),
    })
    .map_err(|e| e.to_string())?;
    let enc = encrypt_text(&key, &payload).map_err(|e| e.to_string())?;

    let body = serde_json::json!({
        "title": input.title.trim(),
        "url": input.url.unwrap_or_default().trim(),
        "category": input.category.unwrap_or_else(|| "General".into()).trim(),
        "ciphertext": enc.ciphertext,
        "iv": enc.iv,
        "totp_entry_id": input.totp_entry_id,
        "updated_at": chrono::Utc::now().to_rfc3339(),
    });
    client
        .update_credential_entry(&jwt, &id, &uid, &body)
        .await
        .map_err(|e| e.to_string())?;
    refresh_bundle(&app, &state, &client, &jwt, &uid).await;
    Ok(())
}

#[tauri::command]
pub async fn cred_delete(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<(), String> {
    let (client, jwt, uid) = ensure_fresh_jwt(&state).await?;
    let _ = check_key_version_and_resync_guard(&app, &state, &client, &jwt, &uid).await?;
    client
        .delete_credential_entry(&jwt, &id, &uid)
        .await
        .map_err(|e| e.to_string())?;
    refresh_bundle(&app, &state, &client, &jwt, &uid).await;
    Ok(())
}

#[tauri::command]
pub async fn cred_pin(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    pinned: bool,
) -> Result<(), String> {
    let (client, jwt, uid) = ensure_fresh_jwt(&state).await?;
    let _ = check_key_version_and_resync_guard(&app, &state, &client, &jwt, &uid).await?;
    client
        .toggle_credential_pin(&jwt, &id, &uid, pinned)
        .await
        .map_err(|e| e.to_string())?;
    refresh_bundle(&app, &state, &client, &jwt, &uid).await;
    Ok(())
}

#[tauri::command]
pub async fn reveal_password(state: State<'_, AppState>, id: String) -> Result<String, String> {
    let mut guard = state.lock().await;
    if guard.vault_key.is_none() {
        return Err("Vault is locked".into());
    }
    guard.last_activity_ms = chrono::Utc::now().timestamp_millis();
    let cred = guard
        .creds
        .iter()
        .chain(guard.shared_creds.iter())
        .find(|c| c.id == id)
        .ok_or_else(|| "Credential not found".to_string())?;
    Ok(cred.password.to_string())
}

#[tauri::command]
pub async fn copy_item(
    state: State<'_, AppState>,
    kind: String,
    id: String,
    force_auto_clear: Option<bool>,
) -> Result<(), String> {
    let now_ms = chrono::Utc::now().timestamp_millis() as u64;
    let (text_to_copy, auto_clear, audit_info) = {
        let mut guard = state.lock().await;
        if guard.vault_key.is_none() {
            return Err("Vault is locked".into());
        }
        guard.last_activity_ms = now_ms as i64;
        let auto_clear = force_auto_clear.unwrap_or(guard.settings.auto_clear_clipboard);

        match kind.as_str() {
            "username" => {
                let c = guard
                    .creds
                    .iter()
                    .chain(guard.shared_creds.iter())
                    .find(|c| c.id == id)
                    .ok_or_else(|| "Credential not found".to_string())?;
                (Zeroizing::new(c.username.clone()), auto_clear, None)
            }
            "password" => {
                let c = guard
                    .creds
                    .iter()
                    .chain(guard.shared_creds.iter())
                    .find(|c| c.id == id)
                    .ok_or_else(|| "Credential not found".to_string())?;
                let audit = c
                    .share_owner_id
                    .as_ref()
                    .map(|owner| (owner.clone(), "copied_password".to_string(), c.title.clone()));
                (c.password.clone(), true, audit)
            }
            "totp" | "next_totp" => {
                if let Some(t) = guard
                    .totps
                    .iter()
                    .chain(guard.shared_totps.iter())
                    .find(|t| t.id == id)
                {
                    let snap = generate_totp(&t.secret, t.digits, t.period, t.algorithm, now_ms)
                        .map_err(|e| e.to_string())?;
                    let code = if kind == "next_totp" { snap.next_code } else { snap.code };
                    let title = if t.title.is_empty() { t.issuer.clone() } else { t.title.clone() };
                    let audit = t
                        .share_owner_id
                        .as_ref()
                        .map(|owner| (owner.clone(), "copied_totp".to_string(), title));
                    (Zeroizing::new(code), auto_clear, audit)
                } else if let Some(sc) = guard.shared_creds.iter().find(|c| c.id == id) {
                    let st = sc
                        .shared_totp
                        .as_ref()
                        .ok_or_else(|| "No 2FA attached".to_string())?;
                    let snap = generate_totp(&st.secret, st.digits, st.period, st.algorithm, now_ms)
                        .map_err(|e| e.to_string())?;
                    let code = if kind == "next_totp" { snap.next_code } else { snap.code };
                    let audit = sc
                        .share_owner_id
                        .as_ref()
                        .map(|owner| (owner.clone(), "copied_totp".to_string(), sc.title.clone()));
                    (Zeroizing::new(code), auto_clear, audit)
                } else {
                    return Err("Item not found".into());
                }
            }
            _ => return Err("Unknown copy kind".into()),
        }
    };

    win_integration::clipboard::clipboard_set_sensitive(&text_to_copy)
        .map_err(|e| e.to_string())?;

    if auto_clear {
        let expected = text_to_copy.to_string();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(std::time::Duration::from_secs(30)).await;
            win_integration::clipboard::clipboard_clear_if_unchanged(&expected);
        });
    }

    if let Some((owner_id, action, target_title)) = audit_info {
        let state_clone = state.inner().clone();
        tauri::async_runtime::spawn(async move {
            if let Ok((client, jwt, uid)) = ensure_fresh_jwt(&state_clone).await {
                let _ = client
                    .log_vault_audit(&jwt, &owner_id, &uid, &action, &target_title)
                    .await;
            }
        });
    }

    Ok(())
}

#[tauri::command]
pub fn password_generate(len: Option<usize>) -> String {
    generate_strong_password(len.unwrap_or(20))
}

#[tauri::command]
pub async fn project_create(
    app: AppHandle,
    state: State<'_, AppState>,
    name: String,
) -> Result<(), String> {
    let (client, jwt, uid) = ensure_fresh_jwt(&state).await?;
    let _ = check_key_version_and_resync_guard(&app, &state, &client, &jwt, &uid).await?;
    client
        .create_totp_project(&jwt, &uid, name.trim())
        .await
        .map_err(|e| e.to_string())?;
    refresh_bundle(&app, &state, &client, &jwt, &uid).await;
    Ok(())
}

#[tauri::command]
pub async fn project_delete(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<(), String> {
    let (client, jwt, uid) = ensure_fresh_jwt(&state).await?;
    let _ = check_key_version_and_resync_guard(&app, &state, &client, &jwt, &uid).await?;
    client
        .delete_totp_project(&jwt, &id, &uid)
        .await
        .map_err(|e| e.to_string())?;
    refresh_bundle(&app, &state, &client, &jwt, &uid).await;
    Ok(())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShareCreateInput {
    pub item_type: String,
    pub item_id: String,
    pub recipient_id: String,
    pub expiry: String,
    pub include_totp: bool,
}

#[tauri::command]
pub async fn share_create(
    app: AppHandle,
    state: State<'_, AppState>,
    input: ShareCreateInput,
) -> Result<(), String> {
    let (client, jwt, uid) = ensure_fresh_jwt(&state).await?;
    let _ = check_key_version_and_resync_guard(&app, &state, &client, &jwt, &uid).await?;

    let (my_pub, my_priv, recipient_pub, title, url, issuer, payload_json, cred_id, totp_id) = {
        let guard = state.lock().await;
        let my_pub = guard
            .identity_public_key
            .clone()
            .ok_or_else(|| "Identity public key missing".to_string())?;
        let my_priv = guard
            .identity_private_key
            .as_ref()
            .map(|p| p.to_string())
            .ok_or_else(|| "Identity private key missing".to_string())?;
        let recipient_pub = guard
            .bundle
            .as_ref()
            .and_then(|b| b.members.iter().find(|m| m.id == input.recipient_id))
            .and_then(|m| m.public_key.clone())
            .ok_or_else(|| "Recipient has not set up their vault".to_string())?;

        if input.item_type == "credential" {
            let c = guard
                .creds
                .iter()
                .find(|c| c.id == input.item_id)
                .ok_or_else(|| "Credential not found".to_string())?;
            let totp_payload = if input.include_totp {
                c.totp_entry_id.as_ref().and_then(|tid| {
                    guard.totps.iter().find(|t| &t.id == tid).map(|t| SharedTotpPayload {
                        secret: t.secret.to_string(),
                        digits: t.digits,
                        period: t.period,
                        algorithm: t.algorithm,
                    })
                })
            } else {
                None
            };
            let json = serde_json::to_string(&SharedCredentialPayload {
                username: c.username.clone(),
                password: c.password.to_string(),
                notes: c.notes.to_string(),
                totp: totp_payload,
            })
            .map_err(|e| e.to_string())?;
            (
                my_pub,
                my_priv,
                recipient_pub,
                c.title.clone(),
                c.url.clone(),
                String::new(),
                json,
                Some(c.id.clone()),
                None,
            )
        } else {
            let t = guard
                .totps
                .iter()
                .find(|t| t.id == input.item_id)
                .ok_or_else(|| "2FA entry not found".to_string())?;
            let json = serde_json::to_string(&SharedTotpPayload {
                secret: t.secret.to_string(),
                digits: t.digits,
                period: t.period,
                algorithm: t.algorithm,
            })
            .map_err(|e| e.to_string())?;
            let title = if t.title.is_empty() { t.issuer.clone() } else { t.title.clone() };
            (
                my_pub,
                my_priv,
                recipient_pub,
                title,
                String::new(),
                t.issuer.clone(),
                json,
                None,
                Some(t.id.clone()),
            )
        }
    };

    let enc = encrypt_share(&my_priv, &recipient_pub, &payload_json).map_err(|e| e.to_string())?;
    let expires_at = match input.expiry.as_str() {
        "24h" => Some((chrono::Utc::now() + chrono::Duration::hours(24)).to_rfc3339()),
        "7d" => Some((chrono::Utc::now() + chrono::Duration::days(7)).to_rfc3339()),
        "30d" => Some((chrono::Utc::now() + chrono::Duration::days(30)).to_rfc3339()),
        _ => None,
    };

    let body = serde_json::json!({
        "owner_id": uid,
        "recipient_id": input.recipient_id,
        "item_type": input.item_type,
        "credential_id": cred_id,
        "totp_entry_id": totp_id,
        "title": title,
        "url": url,
        "issuer": issuer,
        "sender_public_key": my_pub,
        "ciphertext": enc.ciphertext,
        "iv": enc.iv,
        "expires_at": expires_at,
    });

    client
        .create_vault_share(&jwt, &body, &uid, &title)
        .await
        .map_err(|e| e.to_string())?;
    refresh_bundle(&app, &state, &client, &jwt, &uid).await;
    Ok(())
}

#[tauri::command]
pub async fn share_revoke(
    app: AppHandle,
    state: State<'_, AppState>,
    share_id: String,
    target_title: String,
) -> Result<(), String> {
    let (client, jwt, uid) = ensure_fresh_jwt(&state).await?;
    let _ = check_key_version_and_resync_guard(&app, &state, &client, &jwt, &uid).await?;
    client
        .revoke_vault_share(&jwt, &share_id, &uid, &target_title)
        .await
        .map_err(|e| e.to_string())?;
    refresh_bundle(&app, &state, &client, &jwt, &uid).await;
    Ok(())
}

#[tauri::command]
pub async fn fetch_favicon_data_url(
    state: State<'_, AppState>,
    domain: String,
) -> Result<Option<String>, String> {
    let clean = domain.trim().to_lowercase();
    if clean.is_empty() {
        return Ok(None);
    }
    {
        let guard = state.lock().await;
        if let Some(cached) = guard.favicon_cache.get(&clean) {
            return Ok(Some(cached.clone()));
        }
    }
    let url = format!("https://www.google.com/s2/favicons?domain={clean}&sz=64");
    let resp = reqwest::Client::new()
        .get(&url)
        .timeout(std::time::Duration::from_secs(4))
        .send()
        .await
        .ok();
    let Some(r) = resp else { return Ok(None) };
    if !r.status().is_success() {
        return Ok(None);
    }
    let bytes = r.bytes().await.ok();
    let Some(b) = bytes else { return Ok(None) };
    if let Ok(img) = image::load_from_memory(&b) {
        if img.width() <= 16 {
            return Ok(None);
        }
    }
    let data_url = format!("data:image/png;base64,{}", STANDARD.encode(&b));
    let mut guard = state.lock().await;
    guard.favicon_cache.insert(clean, data_url.clone());
    Ok(Some(data_url))
}

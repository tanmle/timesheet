use std::collections::HashMap;
use supa_client::rest::{InitVaultPayload, RekeyPayload, RekeyRow};
use tauri::{AppHandle, Emitter, State};
use vault_core::aead::{decrypt_text, encrypt_text};
use vault_core::identity::{decrypt_private_key, encrypt_private_key, generate_identity_keypair};
use vault_core::kdf::{derive_vault_key, random_salt_b64};
use vault_core::recovery::{
    generate_recovery_key, unwrap_passphrase_with_recovery, wrap_passphrase_with_recovery,
};
use vault_core::verifier::{create_verifier, verify_key};

use crate::commands::auth::{
    decrypt_bundle_into_state, ensure_fresh_jwt, unlock_with_key_internal,
};
use crate::state::{
    delete_today_key, load_today_key, save_offline_cache, save_today_key, AppState, AuditView,
    CredView, MemberView, ShareView, TotpView, VaultItemsView, VaultStatusView,
};

#[tauri::command]
pub async fn vault_status(state: State<'_, AppState>) -> Result<VaultStatusView, String> {
    Ok(state.lock().await.status_view())
}

#[tauri::command]
pub async fn vault_setup(
    app: AppHandle,
    state: State<'_, AppState>,
    passphrase: String,
) -> Result<String, String> {
    if passphrase.len() < 8 {
        return Err("Passphrase must be at least 8 characters".into());
    }
    let (client, jwt, uid) = ensure_fresh_jwt(&state).await?;

    let salt = random_salt_b64(16);
    let key = derive_vault_key(&passphrase, &salt).map_err(|e| e.to_string())?;
    let verifier = create_verifier(&key).map_err(|e| e.to_string())?;

    let rk = generate_recovery_key();
    let (rk_salt, rk_blob) =
        wrap_passphrase_with_recovery(&rk, &passphrase).map_err(|e| e.to_string())?;

    let id_pair = generate_identity_keypair().map_err(|e| e.to_string())?;
    let enc_priv =
        encrypt_private_key(&key, &id_pair.private_key_pkcs8_b64).map_err(|e| e.to_string())?;

    client
        .init_vault(
            &jwt,
            &InitVaultPayload {
                user_id: &uid,
                salt: &salt,
                verifier_ciphertext: &verifier.ciphertext,
                verifier_iv: &verifier.iv,
                recovery_salt: &rk_salt,
                recovery_ciphertext: &rk_blob.ciphertext,
                recovery_iv: &rk_blob.iv,
                public_key: &id_pair.public_key_spki_b64,
                encrypted_private_key: &enc_priv.ciphertext,
                private_key_iv: &enc_priv.iv,
            },
        )
        .await
        .map_err(|e| e.to_string())?;

    let bundle = client
        .get_full_vault_data(&jwt, &uid)
        .await
        .map_err(|e| e.to_string())?;
    save_offline_cache(&uid, &bundle);

    {
        let mut guard = state.lock().await;
        decrypt_bundle_into_state(
            &mut guard,
            key,
            &bundle,
            Some(id_pair.public_key_spki_b64),
            Some(id_pair.private_key_pkcs8_b64),
        )?;
        guard.bundle = Some(bundle);
    }

    let _ = app.emit("vault://changed", ());
    Ok(rk)
}

#[tauri::command]
pub async fn vault_unlock(
    app: AppHandle,
    state: State<'_, AppState>,
    passphrase: String,
    remember_today: bool,
) -> Result<VaultStatusView, String> {
    let salt = {
        let guard = state.lock().await;
        guard
            .bundle
            .as_ref()
            .and_then(|b| b.meta.as_ref())
            .map(|m| m.salt.clone())
            .ok_or_else(|| "Vault not initialized".to_string())?
    };

    let key = derive_vault_key(&passphrase, &salt).map_err(|e| e.to_string())?;
    unlock_with_key_internal(&state, key, remember_today, false).await?;

    let status = state.lock().await.status_view();
    let _ = app.emit("vault://changed", ());
    Ok(status)
}

#[tauri::command]
pub async fn vault_unlock_recovery(
    app: AppHandle,
    state: State<'_, AppState>,
    recovery_key: String,
) -> Result<VaultStatusView, String> {
    let (salt, rk_salt, rk_ct, rk_iv) = {
        let guard = state.lock().await;
        let meta = guard
            .bundle
            .as_ref()
            .and_then(|b| b.meta.as_ref())
            .ok_or_else(|| "Vault not initialized".to_string())?;
        (
            meta.salt.clone(),
            meta.recovery_salt
                .clone()
                .ok_or_else(|| "Recovery key not configured for this vault".to_string())?,
            meta.recovery_ciphertext
                .clone()
                .ok_or_else(|| "Recovery key not configured".to_string())?,
            meta.recovery_iv
                .clone()
                .ok_or_else(|| "Recovery key not configured".to_string())?,
        )
    };

    let old_pass = unwrap_passphrase_with_recovery(&recovery_key, &rk_salt, &rk_ct, &rk_iv)
        .map_err(|_| "Invalid recovery key".to_string())?;
    let key = derive_vault_key(&old_pass, &salt).map_err(|e| e.to_string())?;
    unlock_with_key_internal(&state, key, false, true).await?;

    let status = state.lock().await.status_view();
    let _ = app.emit("vault://changed", ());
    Ok(status)
}

#[tauri::command]
pub async fn vault_lock(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    {
        let mut guard = state.lock().await;
        if let Some(sess) = &guard.session {
            delete_today_key(&sess.user.id);
        }
        guard.lock();
    }
    let _ = app.emit("vault://locked", "Locked by user");
    let _ = app.emit("vault://changed", ());
    Ok(())
}

#[tauri::command]
pub async fn vault_change_passphrase(
    app: AppHandle,
    state: State<'_, AppState>,
    current: Option<String>,
    next: String,
) -> Result<String, String> {
    if next.len() < 8 {
        return Err("New passphrase must be at least 8 characters".into());
    }
    let (client, jwt, uid) = ensure_fresh_jwt(&state).await?;

    let (old_key, forced) = {
        let guard = state.lock().await;
        let k = guard
            .vault_key
            .as_ref()
            .map(|z| **z)
            .ok_or_else(|| "Vault is locked".to_string())?;
        (k, guard.must_change_passphrase)
    };

    let latest = client
        .get_full_vault_data(&jwt, &uid)
        .await
        .map_err(|e| e.to_string())?;
    let meta = latest
        .meta
        .as_ref()
        .ok_or_else(|| "Vault metadata not found".to_string())?;

    if !forced {
        let cur_pass = current.ok_or_else(|| "Current passphrase is required".to_string())?;
        let check_key = derive_vault_key(&cur_pass, &meta.salt).map_err(|e| e.to_string())?;
        verify_key(&check_key, &meta.verifier_ciphertext, &meta.verifier_iv)
            .map_err(|_| "Current passphrase is incorrect".to_string())?;
    }

    let new_salt = random_salt_b64(16);
    let new_key = derive_vault_key(&next, &new_salt).map_err(|e| e.to_string())?;
    let new_verifier = create_verifier(&new_key).map_err(|e| e.to_string())?;

    let priv_plain = decrypt_private_key(
        &old_key,
        meta.encrypted_private_key
            .as_deref()
            .ok_or_else(|| "Private key missing".to_string())?,
        meta.private_key_iv
            .as_deref()
            .ok_or_else(|| "Private key IV missing".to_string())?,
    )
    .map_err(|e| e.to_string())?;
    let new_enc_priv = encrypt_private_key(&new_key, &priv_plain).map_err(|e| e.to_string())?;

    let mut re_totp = Vec::with_capacity(latest.totp_entries.len());
    for row in &latest.totp_entries {
        let pt = decrypt_text(&old_key, &row.ciphertext, &row.iv).map_err(|e| e.to_string())?;
        let enc = encrypt_text(&new_key, &pt).map_err(|e| e.to_string())?;
        re_totp.push(RekeyRow {
            id: row.id.clone(),
            ciphertext: enc.ciphertext,
            iv: enc.iv,
        });
    }

    let mut re_cred = Vec::with_capacity(latest.credential_entries.len());
    for row in &latest.credential_entries {
        let pt = decrypt_text(&old_key, &row.ciphertext, &row.iv).map_err(|e| e.to_string())?;
        let enc = encrypt_text(&new_key, &pt).map_err(|e| e.to_string())?;
        re_cred.push(RekeyRow {
            id: row.id.clone(),
            ciphertext: enc.ciphertext,
            iv: enc.iv,
        });
    }

    let rk_new = generate_recovery_key();
    let (rk_salt, rk_blob) =
        wrap_passphrase_with_recovery(&rk_new, &next).map_err(|e| e.to_string())?;

    let new_version = client
        .vault_rekey(
            &jwt,
            &RekeyPayload {
                expected_key_version: meta.key_version,
                salt: new_salt,
                verifier_ciphertext: new_verifier.ciphertext,
                verifier_iv: new_verifier.iv,
                recovery_salt: rk_salt,
                recovery_ciphertext: rk_blob.ciphertext,
                recovery_iv: rk_blob.iv,
                encrypted_private_key: new_enc_priv.ciphertext,
                private_key_iv: new_enc_priv.iv,
                totp: re_totp,
                credentials: re_cred,
            },
        )
        .await
        .map_err(|e| {
            let s = e.to_string();
            if s.contains("vault_rekey_conflict") || s.contains("vault_rekey_incomplete") {
                "Vault changed on another device. Please try again.".to_string()
            } else {
                s
            }
        })?;

    if load_today_key(&uid, meta.key_version).is_some() {
        delete_today_key(&uid);
        save_today_key(&uid, &new_key, new_version);
    }

    let refreshed = client
        .get_full_vault_data(&jwt, &uid)
        .await
        .map_err(|e| e.to_string())?;
    save_offline_cache(&uid, &refreshed);

    {
        let mut guard = state.lock().await;
        let pub_k = guard.identity_public_key.clone();
        decrypt_bundle_into_state(&mut guard, new_key, &refreshed, pub_k, Some(priv_plain))?;
        guard.must_change_passphrase = false;
        guard.key_version = Some(new_version);
        guard.bundle = Some(refreshed);
    }

    let _ = app.emit("vault://changed", ());
    Ok(rk_new)
}

#[tauri::command]
pub async fn list_items(state: State<'_, AppState>) -> Result<VaultItemsView, String> {
    let mut guard = state.lock().await;
    if guard.vault_key.is_none() {
        return Err("Vault is locked".into());
    }
    guard.last_activity_ms = chrono::Utc::now().timestamp_millis();

    let uid = guard
        .session
        .as_ref()
        .map(|s| s.user.id.clone())
        .unwrap_or_default();

    let mut name_map = HashMap::new();
    let mut members = Vec::new();
    if let Some(bundle) = &guard.bundle {
        for m in &bundle.members {
            let label = m
                .full_name
                .as_deref()
                .filter(|s| !s.is_empty())
                .or(m.email.as_deref())
                .unwrap_or("Member")
                .to_string();
            name_map.insert(m.id.clone(), label.clone());
            if m.id != uid && m.status.as_deref() != Some("inactive") {
                members.push(MemberView {
                    id: m.id.clone(),
                    full_name: label,
                    email: m.email.clone(),
                    public_key: m.public_key.clone(),
                });
            }
        }
    }

    let map_totp = |t: &crate::state::UnlockedTotpInternal| TotpView {
        id: t.id.clone(),
        title: t.title.clone(),
        issuer: t.issuer.clone(),
        account_label: t.account_label.clone(),
        category: t.category.clone(),
        digits: t.digits,
        period: t.period,
        algorithm: t.algorithm,
        is_pinned: t.is_pinned,
        decrypt_error: t.decrypt_error,
        shared_by: t.shared_by.clone(),
        share_expires_at: t.share_expires_at.clone(),
    };

    let map_cred = |c: &crate::state::UnlockedCredInternal| CredView {
        id: c.id.clone(),
        title: c.title.clone(),
        url: c.url.clone(),
        category: c.category.clone(),
        username: c.username.clone(),
        has_password: !c.password.is_empty(),
        notes: c.notes.to_string(),
        totp_entry_id: c.totp_entry_id.clone(),
        is_pinned: c.is_pinned,
        decrypt_error: c.decrypt_error,
        has_shared_totp: c.shared_totp.is_some(),
        shared_by: c.shared_by.clone(),
        share_expires_at: c.share_expires_at.clone(),
    };

    let totp = guard.totps.iter().map(map_totp).collect();
    let credentials = guard.creds.iter().map(map_cred).collect();
    let shared_totp = guard.shared_totps.iter().map(map_totp).collect();
    let shared_credentials = guard.shared_creds.iter().map(map_cred).collect();

    let projects = guard
        .bundle
        .as_ref()
        .map(|b| b.projects.clone())
        .unwrap_or_default();

    let sent_shares = guard
        .bundle
        .as_ref()
        .map(|b| {
            b.sent_shares
                .iter()
                .map(|s| ShareView {
                    id: s.id.clone(),
                    recipient_id: s.recipient_id.clone(),
                    recipient_name: name_map
                        .get(&s.recipient_id)
                        .cloned()
                        .unwrap_or_else(|| "Teammate".to_string()),
                    item_type: s.item_type.clone(),
                    credential_id: s.credential_id.clone(),
                    totp_entry_id: s.totp_entry_id.clone(),
                    title: s.title.clone(),
                    expires_at: s.expires_at.clone(),
                    created_at: s.created_at.clone(),
                })
                .collect()
        })
        .unwrap_or_default();

    let audit = guard
        .bundle
        .as_ref()
        .map(|b| {
            b.audit_logs
                .iter()
                .map(|a| AuditView {
                    id: a.id.clone(),
                    actor_name: name_map
                        .get(&a.actor_id)
                        .cloned()
                        .unwrap_or_else(|| "Teammate".to_string()),
                    action: a.action.clone(),
                    target_title: a.target_title.clone(),
                    created_at: a.created_at.clone(),
                })
                .collect()
        })
        .unwrap_or_default();

    Ok(VaultItemsView {
        totp,
        credentials,
        shared_totp,
        shared_credentials,
        projects,
        members,
        sent_shares,
        audit,
    })
}

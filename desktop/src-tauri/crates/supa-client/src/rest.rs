use serde::{Deserialize, Serialize};
use vault_core::models::{
    EncryptedCredentialRecord, EncryptedTotpRecord, TotpProjectRecord, VaultAuditRow,
    VaultMemberRow, VaultMetaRecord, VaultShareRecord,
};

use crate::{Result, SupaClient, SupaError};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FullVaultBundle {
    pub meta: Option<VaultMetaRecord>,
    pub totp_entries: Vec<EncryptedTotpRecord>,
    pub credential_entries: Vec<EncryptedCredentialRecord>,
    pub projects: Vec<TotpProjectRecord>,
    pub received_shares: Vec<VaultShareRecord>,
    pub sent_shares: Vec<VaultShareRecord>,
    pub audit_logs: Vec<VaultAuditRow>,
    pub members: Vec<VaultMemberRow>,
}

#[derive(Debug, Serialize)]
pub struct InitVaultPayload<'a> {
    pub user_id: &'a str,
    pub salt: &'a str,
    pub verifier_ciphertext: &'a str,
    pub verifier_iv: &'a str,
    pub recovery_salt: &'a str,
    pub recovery_ciphertext: &'a str,
    pub recovery_iv: &'a str,
    pub public_key: &'a str,
    pub encrypted_private_key: &'a str,
    pub private_key_iv: &'a str,
}

#[derive(Debug, Serialize)]
pub struct RekeyPayload {
    pub expected_key_version: i32,
    pub salt: String,
    pub verifier_ciphertext: String,
    pub verifier_iv: String,
    pub recovery_salt: String,
    pub recovery_ciphertext: String,
    pub recovery_iv: String,
    pub encrypted_private_key: String,
    pub private_key_iv: String,
    pub totp: Vec<RekeyRow>,
    pub credentials: Vec<RekeyRow>,
}

#[derive(Debug, Serialize)]
pub struct RekeyRow {
    pub id: String,
    pub ciphertext: String,
    pub iv: String,
}

impl SupaClient {
    async fn rest_get<T: serde::de::DeserializeOwned>(&self, jwt: &str, path: &str) -> Result<T> {
        let url = format!("{}/rest/v1/{}", self.config.url, path);
        let res = self
            .http
            .get(&url)
            .header("apikey", &self.config.anon_key)
            .bearer_auth(jwt)
            .send()
            .await?;
        self.parse_json(res).await
    }

    async fn rest_post<B: Serialize, T: serde::de::DeserializeOwned>(
        &self,
        jwt: &str,
        path: &str,
        body: &B,
    ) -> Result<T> {
        let url = format!("{}/rest/v1/{}", self.config.url, path);
        let res = self
            .http
            .post(&url)
            .header("apikey", &self.config.anon_key)
            .header("Prefer", "return=representation")
            .bearer_auth(jwt)
            .json(body)
            .send()
            .await?;
        self.parse_json(res).await
    }

    async fn rest_post_empty<B: Serialize>(&self, jwt: &str, path: &str, body: &B) -> Result<()> {
        let url = format!("{}/rest/v1/{}", self.config.url, path);
        let res = self
            .http
            .post(&url)
            .header("apikey", &self.config.anon_key)
            .header("Prefer", "return=minimal")
            .bearer_auth(jwt)
            .json(body)
            .send()
            .await?;
        self.check_status(res).await
    }

    async fn rest_patch<B: Serialize, T: serde::de::DeserializeOwned>(
        &self,
        jwt: &str,
        path: &str,
        body: &B,
    ) -> Result<T> {
        let url = format!("{}/rest/v1/{}", self.config.url, path);
        let res = self
            .http
            .patch(&url)
            .header("apikey", &self.config.anon_key)
            .header("Prefer", "return=representation")
            .bearer_auth(jwt)
            .json(body)
            .send()
            .await?;
        self.parse_json(res).await
    }

    async fn rest_patch_empty<B: Serialize>(&self, jwt: &str, path: &str, body: &B) -> Result<()> {
        let url = format!("{}/rest/v1/{}", self.config.url, path);
        let res = self
            .http
            .patch(&url)
            .header("apikey", &self.config.anon_key)
            .header("Prefer", "return=minimal")
            .bearer_auth(jwt)
            .json(body)
            .send()
            .await?;
        self.check_status(res).await
    }

    async fn rest_delete(&self, jwt: &str, path: &str) -> Result<()> {
        let url = format!("{}/rest/v1/{}", self.config.url, path);
        let res = self
            .http
            .delete(&url)
            .header("apikey", &self.config.anon_key)
            .bearer_auth(jwt)
            .send()
            .await?;
        self.check_status(res).await
    }

    async fn check_status(&self, res: reqwest::Response) -> Result<()> {
        let status = res.status().as_u16();
        if status >= 400 {
            let text = res.text().await.unwrap_or_default();
            return Err(SupaError::Api { status, message: text });
        }
        Ok(())
    }

    async fn parse_json<T: serde::de::DeserializeOwned>(&self, res: reqwest::Response) -> Result<T> {
        let status = res.status().as_u16();
        let text = res.text().await?;
        if status >= 400 {
            return Err(SupaError::Api { status, message: text });
        }
        Ok(serde_json::from_str(&text)?)
    }

    pub async fn get_key_version(&self, jwt: &str, user_id: &str) -> Result<Option<i32>> {
        #[derive(Deserialize)]
        struct Row {
            key_version: Option<i32>,
        }
        let rows: Vec<Row> = self
            .rest_get(jwt, &format!("totp_vault_meta?user_id=eq.{user_id}&select=key_version"))
            .await?;
        Ok(rows.into_iter().next().and_then(|r| r.key_version))
    }

    pub async fn get_full_vault_data(&self, jwt: &str, user_id: &str) -> Result<FullVaultBundle> {
        let p_meta = format!("totp_vault_meta?user_id=eq.{user_id}&select=*");
        let p_totp = format!("totp_entries?user_id=eq.{user_id}&select=id,user_id,title,issuer,account_label,category,ciphertext,iv,digits,period,algorithm,is_pinned,created_at&order=is_pinned.desc,created_at.desc");
        let p_cred = format!("credential_entries?user_id=eq.{user_id}&select=id,user_id,title,url,category,ciphertext,iv,totp_entry_id,is_pinned,created_at&order=is_pinned.desc,created_at.desc");
        let p_proj = format!("totp_projects?user_id=eq.{user_id}&select=id,name,created_at&order=name.asc");
        let p_recv = format!("vault_shares?recipient_id=eq.{user_id}&select=*&order=created_at.desc");
        let p_sent = format!("vault_shares?owner_id=eq.{user_id}&select=*&order=created_at.desc");
        let p_audit = format!("vault_audit?owner_id=eq.{user_id}&select=id,actor_id,action,target_title,created_at&order=created_at.desc&limit=30");
        let empty_json = serde_json::json!({});

        let meta_f = self.rest_get::<Vec<VaultMetaRecord>>(jwt, &p_meta);
        let totp_f = self.rest_get::<Vec<EncryptedTotpRecord>>(jwt, &p_totp);
        let cred_f = self.rest_get::<Vec<EncryptedCredentialRecord>>(jwt, &p_cred);
        let proj_f = self.rest_get::<Vec<TotpProjectRecord>>(jwt, &p_proj);
        let recv_f = self.rest_get::<Vec<VaultShareRecord>>(jwt, &p_recv);
        let sent_f = self.rest_get::<Vec<VaultShareRecord>>(jwt, &p_sent);
        let audit_f = self.rest_get::<Vec<VaultAuditRow>>(jwt, &p_audit);
        let members_f = self.rest_post::<serde_json::Value, Vec<VaultMemberRow>>(
            jwt,
            "rpc/list_vault_members",
            &empty_json,
        );

        let (meta_r, totp_r, cred_r, proj_r, recv_r, sent_r, audit_r, members_r) =
            tokio::join!(meta_f, totp_f, cred_f, proj_f, recv_f, sent_f, audit_f, members_f);

        Ok(FullVaultBundle {
            meta: meta_r?.into_iter().next(),
            totp_entries: totp_r?,
            credential_entries: cred_r.unwrap_or_default(),
            projects: proj_r.unwrap_or_default(),
            received_shares: recv_r.unwrap_or_default(),
            sent_shares: sent_r.unwrap_or_default(),
            audit_logs: audit_r.unwrap_or_default(),
            members: members_r.unwrap_or_default(),
        })
    }

    pub async fn init_vault(&self, jwt: &str, payload: &InitVaultPayload<'_>) -> Result<()> {
        self.rest_post_empty(jwt, "totp_vault_meta", payload).await?;
        let _ = self
            .rest_post_empty(
                jwt,
                "vault_public_keys",
                &serde_json::json!({
                    "user_id": payload.user_id,
                    "public_key": payload.public_key,
                }),
            )
            .await;
        Ok(())
    }

    pub async fn save_identity_keys(
        &self,
        jwt: &str,
        user_id: &str,
        public_key: &str,
        encrypted_private_key: &str,
        private_key_iv: &str,
    ) -> Result<()> {
        self.rest_patch_empty(
            jwt,
            &format!("totp_vault_meta?user_id=eq.{user_id}"),
            &serde_json::json!({
                "public_key": public_key,
                "encrypted_private_key": encrypted_private_key,
                "private_key_iv": private_key_iv,
            }),
        )
        .await?;
        let _ = self
            .rest_post_empty(
                jwt,
                "vault_public_keys",
                &serde_json::json!({
                    "user_id": user_id,
                    "public_key": public_key,
                }),
            )
            .await;
        Ok(())
    }

    pub async fn add_totp_entry(
        &self,
        jwt: &str,
        body: &serde_json::Value,
    ) -> Result<EncryptedTotpRecord> {
        let rows: Vec<EncryptedTotpRecord> = self.rest_post(jwt, "totp_entries", body).await?;
        rows.into_iter().next().ok_or_else(|| SupaError::Api {
            status: 500,
            message: "Empty insert response".into(),
        })
    }

    pub async fn update_totp_entry(
        &self,
        jwt: &str,
        id: &str,
        user_id: &str,
        body: &serde_json::Value,
    ) -> Result<EncryptedTotpRecord> {
        let rows: Vec<EncryptedTotpRecord> = self
            .rest_patch(jwt, &format!("totp_entries?id=eq.{id}&user_id=eq.{user_id}"), body)
            .await?;
        rows.into_iter().next().ok_or_else(|| SupaError::Api {
            status: 500,
            message: "Empty update response".into(),
        })
    }

    pub async fn toggle_totp_pin(&self, jwt: &str, id: &str, user_id: &str, pinned: bool) -> Result<()> {
        self.rest_patch_empty(
            jwt,
            &format!("totp_entries?id=eq.{id}&user_id=eq.{user_id}"),
            &serde_json::json!({ "is_pinned": pinned, "updated_at": chrono::Utc::now().to_rfc3339() }),
        )
        .await
    }

    pub async fn delete_totp_entry(&self, jwt: &str, id: &str, user_id: &str) -> Result<()> {
        self.rest_delete(jwt, &format!("totp_entries?id=eq.{id}&user_id=eq.{user_id}"))
            .await
    }

    pub async fn create_totp_project(
        &self,
        jwt: &str,
        user_id: &str,
        name: &str,
    ) -> Result<TotpProjectRecord> {
        let rows: Vec<TotpProjectRecord> = self
            .rest_post(
                jwt,
                "totp_projects",
                &serde_json::json!({ "user_id": user_id, "name": name }),
            )
            .await?;
        rows.into_iter().next().ok_or_else(|| SupaError::Api {
            status: 500,
            message: "Empty project insert".into(),
        })
    }

    pub async fn delete_totp_project(&self, jwt: &str, id: &str, user_id: &str) -> Result<()> {
        self.rest_delete(jwt, &format!("totp_projects?id=eq.{id}&user_id=eq.{user_id}"))
            .await
    }

    pub async fn add_credential_entry(
        &self,
        jwt: &str,
        body: &serde_json::Value,
    ) -> Result<EncryptedCredentialRecord> {
        let rows: Vec<EncryptedCredentialRecord> =
            self.rest_post(jwt, "credential_entries", body).await?;
        rows.into_iter().next().ok_or_else(|| SupaError::Api {
            status: 500,
            message: "Empty insert response".into(),
        })
    }

    pub async fn update_credential_entry(
        &self,
        jwt: &str,
        id: &str,
        user_id: &str,
        body: &serde_json::Value,
    ) -> Result<EncryptedCredentialRecord> {
        let rows: Vec<EncryptedCredentialRecord> = self
            .rest_patch(
                jwt,
                &format!("credential_entries?id=eq.{id}&user_id=eq.{user_id}"),
                body,
            )
            .await?;
        rows.into_iter().next().ok_or_else(|| SupaError::Api {
            status: 500,
            message: "Empty update response".into(),
        })
    }

    pub async fn toggle_credential_pin(
        &self,
        jwt: &str,
        id: &str,
        user_id: &str,
        pinned: bool,
    ) -> Result<()> {
        self.rest_patch_empty(
            jwt,
            &format!("credential_entries?id=eq.{id}&user_id=eq.{user_id}"),
            &serde_json::json!({ "is_pinned": pinned, "updated_at": chrono::Utc::now().to_rfc3339() }),
        )
        .await
    }

    pub async fn delete_credential_entry(&self, jwt: &str, id: &str, user_id: &str) -> Result<()> {
        self.rest_delete(
            jwt,
            &format!("credential_entries?id=eq.{id}&user_id=eq.{user_id}"),
        )
        .await
    }

    pub async fn create_vault_share(
        &self,
        jwt: &str,
        body: &serde_json::Value,
        owner_id: &str,
        title: &str,
    ) -> Result<VaultShareRecord> {
        let rows: Vec<VaultShareRecord> = self.rest_post(jwt, "vault_shares", body).await?;
        let share = rows.into_iter().next().ok_or_else(|| SupaError::Api {
            status: 500,
            message: "Empty share response".into(),
        })?;
        let _ = self
            .rest_post_empty(
                jwt,
                "vault_audit",
                &serde_json::json!({
                    "owner_id": owner_id,
                    "actor_id": owner_id,
                    "action": "shared",
                    "target_title": title,
                }),
            )
            .await;
        Ok(share)
    }

    pub async fn revoke_vault_share(
        &self,
        jwt: &str,
        share_id: &str,
        owner_id: &str,
        target_title: &str,
    ) -> Result<()> {
        self.rest_delete(
            jwt,
            &format!("vault_shares?id=eq.{share_id}&owner_id=eq.{owner_id}"),
        )
        .await?;
        let _ = self
            .rest_post_empty(
                jwt,
                "vault_audit",
                &serde_json::json!({
                    "owner_id": owner_id,
                    "actor_id": owner_id,
                    "action": "revoked",
                    "target_title": target_title,
                }),
            )
            .await;
        Ok(())
    }

    pub async fn log_vault_audit(
        &self,
        jwt: &str,
        owner_id: &str,
        actor_id: &str,
        action: &str,
        target_title: &str,
    ) -> Result<()> {
        self.rest_post_empty(
            jwt,
            "vault_audit",
            &serde_json::json!({
                "owner_id": owner_id,
                "actor_id": actor_id,
                "action": action,
                "target_title": target_title,
            }),
        )
        .await
    }

    pub async fn vault_rekey(&self, jwt: &str, payload: &RekeyPayload) -> Result<i32> {
        self.rest_post(
            jwt,
            "rpc/vault_rekey",
            &serde_json::json!({ "p": payload }),
        )
        .await
    }
}

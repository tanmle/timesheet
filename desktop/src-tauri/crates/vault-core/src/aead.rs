use aes_gcm::{
    aead::{Aead, KeyInit},
    Aes256Gcm, Nonce,
};
use base64::{engine::general_purpose::STANDARD, Engine as _};
use rand::RngCore;

use crate::{Result, VaultError};

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct EncryptedBlob {
    pub ciphertext: String,
    pub iv: String,
}

pub fn encrypt_text(key: &[u8; 32], plaintext: &str) -> Result<EncryptedBlob> {
    let mut iv = [0u8; 12];
    rand::thread_rng().fill_bytes(&mut iv);
    encrypt_with_iv(key, plaintext, &iv)
}

pub fn encrypt_with_iv(key: &[u8; 32], plaintext: &str, iv: &[u8; 12]) -> Result<EncryptedBlob> {
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|_| VaultError::EncryptFailed)?;
    let nonce = Nonce::from(*iv);
    let ct = cipher
        .encrypt(&nonce, plaintext.as_bytes())
        .map_err(|_| VaultError::EncryptFailed)?;
    Ok(EncryptedBlob {
        ciphertext: STANDARD.encode(ct),
        iv: STANDARD.encode(iv),
    })
}

pub fn decrypt_text(key: &[u8; 32], ciphertext_b64: &str, iv_b64: &str) -> Result<String> {
    let iv_bytes = STANDARD.decode(iv_b64.trim())?;
    let iv_arr: [u8; 12] = iv_bytes.try_into().map_err(|_| VaultError::DecryptFailed)?;
    let ct_bytes = STANDARD.decode(ciphertext_b64.trim())?;
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|_| VaultError::DecryptFailed)?;
    let nonce = Nonce::from(iv_arr);
    let pt = cipher
        .decrypt(&nonce, ct_bytes.as_ref())
        .map_err(|_| VaultError::DecryptFailed)?;
    String::from_utf8(pt).map_err(|_| VaultError::DecryptFailed)
}

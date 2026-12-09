use rand::RngCore;
use zeroize::Zeroize;

use crate::{
    aead::{decrypt_text, encrypt_text, EncryptedBlob},
    kdf::{derive_vault_key, random_salt_b64},
    Result,
};

const RECOVERY_ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

pub fn generate_recovery_key() -> String {
    let mut bytes = [0u8; 24];
    rand::thread_rng().fill_bytes(&mut bytes);
    let mut out = String::with_capacity(29);
    for (i, b) in bytes.iter().enumerate() {
        if i > 0 && i % 4 == 0 {
            out.push('-');
        }
        let ch = RECOVERY_ALPHABET[(*b as usize) % RECOVERY_ALPHABET.len()] as char;
        out.push(ch);
    }
    bytes.zeroize();
    out
}

pub fn normalize_recovery_key(raw: &str) -> String {
    let clean: String = raw
        .trim()
        .to_uppercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect();
    clean
        .as_bytes()
        .chunks(4)
        .map(|chunk| std::str::from_utf8(chunk).unwrap_or(""))
        .collect::<Vec<_>>()
        .join("-")
}

pub fn wrap_passphrase_with_recovery(
    recovery_key: &str,
    passphrase: &str,
) -> Result<(String, EncryptedBlob)> {
    let salt = random_salt_b64(16);
    let mut key = derive_vault_key(recovery_key, &salt)?;
    let blob = encrypt_text(&key, passphrase)?;
    key.zeroize();
    Ok((salt, blob))
}

pub fn unwrap_passphrase_with_recovery(
    recovery_key: &str,
    recovery_salt_b64: &str,
    recovery_ciphertext_b64: &str,
    recovery_iv_b64: &str,
) -> Result<String> {
    let normalized = normalize_recovery_key(recovery_key);
    let mut key = derive_vault_key(&normalized, recovery_salt_b64)?;
    let pt = decrypt_text(&key, recovery_ciphertext_b64, recovery_iv_b64)?;
    key.zeroize();
    Ok(pt)
}

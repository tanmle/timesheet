use base64::{engine::general_purpose::STANDARD, Engine as _};
use hmac::Hmac;
use pbkdf2::pbkdf2;
use rand::RngCore;
use sha2::Sha256;
use zeroize::Zeroize;

use crate::Result;

pub const PBKDF2_ITERATIONS: u32 = 310_000;

pub fn random_salt_b64(byte_len: usize) -> String {
    let mut buf = vec![0u8; byte_len];
    rand::thread_rng().fill_bytes(&mut buf);
    STANDARD.encode(&buf)
}

pub fn derive_vault_key(passphrase: &str, salt_b64: &str) -> Result<[u8; 32]> {
    let mut salt = STANDARD.decode(salt_b64.trim())?;
    let mut key = [0u8; 32];
    pbkdf2::<Hmac<Sha256>>(passphrase.as_bytes(), &salt, PBKDF2_ITERATIONS, &mut key)
        .map_err(|_| crate::VaultError::EncryptFailed)?;
    salt.zeroize();
    Ok(key)
}

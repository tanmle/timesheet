use base64::{engine::general_purpose::STANDARD, Engine as _};
use p256::{
    pkcs8::{DecodePrivateKey, EncodePrivateKey, EncodePublicKey},
    SecretKey,
};
use rand::RngCore;
use zeroize::Zeroize;

use crate::{
    aead::{decrypt_text, encrypt_text, EncryptedBlob},
    Result, VaultError,
};

#[derive(Debug, Clone)]
pub struct IdentityKeyPair {
    pub public_key_spki_b64: String,
    pub private_key_pkcs8_b64: String,
}

pub fn generate_identity_keypair() -> Result<IdentityKeyPair> {
    let sk = loop {
        let mut raw = [0u8; 32];
        rand::thread_rng().fill_bytes(&mut raw);
        let res = SecretKey::from_slice(&raw);
        raw.zeroize();
        if let Ok(k) = res {
            break k;
        }
    };
    let pk = sk.public_key();

    let spki = pk
        .to_public_key_der()
        .map_err(|e| VaultError::InvalidKey(e.to_string()))?;
    let pkcs8 = sk
        .to_pkcs8_der()
        .map_err(|e| VaultError::InvalidKey(e.to_string()))?;

    Ok(IdentityKeyPair {
        public_key_spki_b64: STANDARD.encode(spki.as_bytes()),
        private_key_pkcs8_b64: STANDARD.encode(pkcs8.as_bytes()),
    })
}

pub fn encrypt_private_key(vault_key: &[u8; 32], priv_pkcs8_b64: &str) -> Result<EncryptedBlob> {
    encrypt_text(vault_key, priv_pkcs8_b64)
}

pub fn decrypt_private_key(
    vault_key: &[u8; 32],
    ciphertext_b64: &str,
    iv_b64: &str,
) -> Result<String> {
    let priv_b64 = decrypt_text(vault_key, ciphertext_b64, iv_b64)?;
    let der = STANDARD.decode(priv_b64.trim())?;
    SecretKey::from_pkcs8_der(&der).map_err(|e| VaultError::InvalidKey(e.to_string()))?;
    Ok(priv_b64)
}

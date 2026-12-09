use crate::{
    aead::{decrypt_text, encrypt_text, EncryptedBlob},
    Result, VaultError,
};

pub const VAULT_VERIFIER_PLAINTEXT: &str = "MYDAY_2FA_VAULT_V1";

pub fn create_verifier(key: &[u8; 32]) -> Result<EncryptedBlob> {
    encrypt_text(key, VAULT_VERIFIER_PLAINTEXT)
}

pub fn verify_key(key: &[u8; 32], ciphertext_b64: &str, iv_b64: &str) -> Result<()> {
    let plain = decrypt_text(key, ciphertext_b64, iv_b64).map_err(|_| VaultError::InvalidPassphrase)?;
    if plain != VAULT_VERIFIER_PLAINTEXT {
        return Err(VaultError::InvalidPassphrase);
    }
    Ok(())
}

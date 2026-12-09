use base64::{engine::general_purpose::STANDARD, Engine as _};
use p256::{
    pkcs8::{DecodePrivateKey, DecodePublicKey},
    PublicKey, SecretKey,
};
use zeroize::Zeroize;

use crate::{
    aead::{decrypt_text, encrypt_text, EncryptedBlob},
    Result, VaultError,
};

pub fn derive_ecdh_shared_key(
    my_priv_pkcs8_b64: &str,
    peer_pub_spki_b64: &str,
) -> Result<[u8; 32]> {
    let mut priv_der = STANDARD.decode(my_priv_pkcs8_b64.trim())?;
    let sk = SecretKey::from_pkcs8_der(&priv_der)
        .map_err(|e| VaultError::InvalidKey(e.to_string()))?;
    priv_der.zeroize();

    let pub_der = STANDARD.decode(peer_pub_spki_b64.trim())?;
    let pk = PublicKey::from_public_key_der(&pub_der)
        .map_err(|e| VaultError::InvalidKey(e.to_string()))?;

    let shared = p256::ecdh::diffie_hellman(sk.to_nonzero_scalar(), pk.as_affine());
    let mut key = [0u8; 32];
    key.copy_from_slice(&shared.raw_secret_bytes()[..]);
    Ok(key)
}

pub fn encrypt_share(
    my_priv_pkcs8_b64: &str,
    peer_pub_spki_b64: &str,
    payload_json: &str,
) -> Result<EncryptedBlob> {
    let mut shared_key = derive_ecdh_shared_key(my_priv_pkcs8_b64, peer_pub_spki_b64)?;
    let blob = encrypt_text(&shared_key, payload_json);
    shared_key.zeroize();
    blob
}

pub fn decrypt_share(
    my_priv_pkcs8_b64: &str,
    sender_pub_spki_b64: &str,
    ciphertext_b64: &str,
    iv_b64: &str,
) -> Result<String> {
    let mut shared_key = derive_ecdh_shared_key(my_priv_pkcs8_b64, sender_pub_spki_b64)?;
    let plain = decrypt_text(&shared_key, ciphertext_b64, iv_b64);
    shared_key.zeroize();
    plain
}

use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use vault_core::{
    aead::{decrypt_text, encrypt_text, encrypt_with_iv},
    identity::{decrypt_private_key, encrypt_private_key, generate_identity_keypair},
    kdf::{derive_vault_key, random_salt_b64},
    otpauth::{parse_otpauth_uri, ParsedOtpAuth},
    password_gen::generate_strong_password,
    recovery::{
        generate_recovery_key, normalize_recovery_key, unwrap_passphrase_with_recovery,
        wrap_passphrase_with_recovery,
    },
    share::{decrypt_share, encrypt_share},
    totp::{generate_totp, TotpAlgorithm},
    verifier::{create_verifier, verify_key},
};

#[derive(Deserialize)]
struct Vectors {
    kdf_verifier: KdfVerifierVec,
    aead: AeadVec,
    recovery: RecoveryVec,
    identity_share: IdentityShareVec,
    totp: Vec<TotpVec>,
    otpauth: Vec<OtpAuthVec>,
}

#[derive(Deserialize)]
struct KdfVerifierVec {
    passphrase: String,
    salt: String,
    verifier_ciphertext: String,
    verifier_iv: String,
    sample_plaintext: String,
    sample_ciphertext: String,
    sample_iv: String,
}

#[derive(Deserialize)]
struct AeadVec {
    passphrase: String,
    salt: String,
    iv: String,
    plaintext: String,
    ciphertext: String,
}

#[derive(Deserialize)]
struct RecoveryVec {
    recovery_key: String,
    recovery_salt: String,
    recovery_ciphertext: String,
    recovery_iv: String,
    passphrase: String,
}

#[derive(Deserialize)]
struct IdentityShareVec {
    alice_pub: String,
    alice_priv: String,
    alice_enc_priv: String,
    alice_enc_priv_iv: String,
    bob_priv: String,
    cred_payload: String,
    cred_ciphertext: String,
    cred_iv: String,
    cred_no_totp_payload: String,
    cred_no_totp_ciphertext: String,
    cred_no_totp_iv: String,
    totp_payload: String,
    totp_ciphertext: String,
    totp_iv: String,
}

#[derive(Deserialize)]
struct TotpVec {
    secret: String,
    digits: u8,
    period: u64,
    algorithm: TotpAlgorithm,
    timestamp_ms: u64,
    code: String,
    next_code: String,
    remaining: u64,
}

#[derive(Deserialize)]
struct OtpAuthVec {
    uri: String,
    expected: ParsedOtpAuth,
}

#[derive(Serialize)]
struct RustOut {
    passphrase: String,
    salt: String,
    verifier_ciphertext: String,
    verifier_iv: String,
    recovery_key: String,
    recovery_salt: String,
    recovery_ciphertext: String,
    recovery_iv: String,
    rust_pub: String,
    rust_priv: String,
    rust_enc_priv: String,
    rust_enc_priv_iv: String,
    ts_pub: String,
    ts_priv: String,
    share_ciphertext: String,
    share_iv: String,
    expected_share_payload: String,
    sample_ciphertext: String,
    sample_iv: String,
    expected_sample_plaintext: String,
}

fn compat_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .unwrap()
        .parent()
        .unwrap()
        .parent()
        .unwrap()
        .join("compat")
}

#[test]
fn compat_vectors_forward_and_reverse() {
    let vec_path = compat_dir().join("vectors.json");
    let raw = std::fs::read_to_string(&vec_path).expect("vectors.json must exist");
    let v: Vectors = serde_json::from_str(&raw).expect("valid vectors.json");

    // 1. kdf_verifier
    let key = derive_vault_key(&v.kdf_verifier.passphrase, &v.kdf_verifier.salt).unwrap();
    verify_key(
        &key,
        &v.kdf_verifier.verifier_ciphertext,
        &v.kdf_verifier.verifier_iv,
    )
    .expect("verifier must succeed");
    assert!(verify_key(
        &[0u8; 32],
        &v.kdf_verifier.verifier_ciphertext,
        &v.kdf_verifier.verifier_iv
    )
    .is_err());

    let sample_pt = decrypt_text(
        &key,
        &v.kdf_verifier.sample_ciphertext,
        &v.kdf_verifier.sample_iv,
    )
    .unwrap();
    assert_eq!(sample_pt, v.kdf_verifier.sample_plaintext);

    // 2. aead deterministic IV
    let aead_key = derive_vault_key(&v.aead.passphrase, &v.aead.salt).unwrap();
    let aead_pt = decrypt_text(&aead_key, &v.aead.ciphertext, &v.aead.iv).unwrap();
    assert_eq!(aead_pt, v.aead.plaintext);
    let iv_bytes: [u8; 12] = STANDARD
        .decode(&v.aead.iv)
        .unwrap()
        .try_into()
        .unwrap();
    let re_enc = encrypt_with_iv(&aead_key, &v.aead.plaintext, &iv_bytes).unwrap();
    assert_eq!(re_enc.ciphertext, v.aead.ciphertext);

    // 3. recovery
    let unwrapped = unwrap_passphrase_with_recovery(
        &v.recovery.recovery_key,
        &v.recovery.recovery_salt,
        &v.recovery.recovery_ciphertext,
        &v.recovery.recovery_iv,
    )
    .unwrap();
    assert_eq!(unwrapped, v.recovery.passphrase);
    let no_dashes = v.recovery.recovery_key.replace('-', "").to_lowercase();
    assert_eq!(normalize_recovery_key(&no_dashes), v.recovery.recovery_key);

    // 4. identity_share
    let alice_priv = decrypt_private_key(
        &key,
        &v.identity_share.alice_enc_priv,
        &v.identity_share.alice_enc_priv_iv,
    )
    .unwrap();
    assert_eq!(alice_priv, v.identity_share.alice_priv);

    let dec_cred = decrypt_share(
        &v.identity_share.bob_priv,
        &v.identity_share.alice_pub,
        &v.identity_share.cred_ciphertext,
        &v.identity_share.cred_iv,
    )
    .unwrap();
    assert_eq!(dec_cred, v.identity_share.cred_payload);

    let dec_cred_no_totp = decrypt_share(
        &v.identity_share.bob_priv,
        &v.identity_share.alice_pub,
        &v.identity_share.cred_no_totp_ciphertext,
        &v.identity_share.cred_no_totp_iv,
    )
    .unwrap();
    assert_eq!(dec_cred_no_totp, v.identity_share.cred_no_totp_payload);

    let dec_totp = decrypt_share(
        &v.identity_share.bob_priv,
        &v.identity_share.alice_pub,
        &v.identity_share.totp_ciphertext,
        &v.identity_share.totp_iv,
    )
    .unwrap();
    assert_eq!(dec_totp, v.identity_share.totp_payload);

    // 5. totp
    for tc in &v.totp {
        let snap = generate_totp(&tc.secret, tc.digits, tc.period, tc.algorithm, tc.timestamp_ms)
            .unwrap();
        assert_eq!(snap.code, tc.code, "code mismatch for {}", tc.secret);
        assert_eq!(
            snap.next_code, tc.next_code,
            "next_code mismatch for {}",
            tc.secret
        );
        assert_eq!(
            snap.remaining, tc.remaining,
            "remaining mismatch for {}",
            tc.secret
        );
    }

    // 6. otpauth
    for oa in &v.otpauth {
        let parsed = parse_otpauth_uri(&oa.uri).unwrap();
        assert_eq!(parsed, oa.expected, "otpauth mismatch for {}", oa.uri);
    }

    // 7. password_gen sanity
    let pw = generate_strong_password(20);
    assert_eq!(pw.len(), 20);

    // 8. Reverse output for verify-rust-output.ts
    let pass = "Rust_To_TS_2026!🔐".to_string();
    let salt = random_salt_b64(16);
    let rkey = derive_vault_key(&pass, &salt).unwrap();
    let verifier = create_verifier(&rkey).unwrap();
    let sample_plain = "{\"username\":\"rust@myday.app\",\"password\":\"pw\",\"notes\":\"ok\"}".to_string();
    let sample_blob = encrypt_text(&rkey, &sample_plain).unwrap();

    let rk = generate_recovery_key();
    let (rk_salt, rk_blob) = wrap_passphrase_with_recovery(&rk, &pass).unwrap();

    let rust_id = generate_identity_keypair().unwrap();
    let rust_enc_priv = encrypt_private_key(&rkey, &rust_id.private_key_pkcs8_b64).unwrap();
    let share_payload = "{\"username\":\"shared\",\"password\":\"s3cr3t\",\"notes\":\"from-rust\"}".to_string();
    let share_blob = encrypt_share(
        &rust_id.private_key_pkcs8_b64,
        &v.identity_share.alice_pub,
        &share_payload,
    )
    .unwrap();

    let out = RustOut {
        passphrase: pass,
        salt,
        verifier_ciphertext: verifier.ciphertext,
        verifier_iv: verifier.iv,
        recovery_key: rk,
        recovery_salt: rk_salt,
        recovery_ciphertext: rk_blob.ciphertext,
        recovery_iv: rk_blob.iv,
        rust_pub: rust_id.public_key_spki_b64,
        rust_priv: rust_id.private_key_pkcs8_b64,
        rust_enc_priv: rust_enc_priv.ciphertext,
        rust_enc_priv_iv: rust_enc_priv.iv,
        ts_pub: v.identity_share.alice_pub,
        ts_priv: v.identity_share.alice_priv,
        share_ciphertext: share_blob.ciphertext,
        share_iv: share_blob.iv,
        expected_share_payload: share_payload,
        sample_ciphertext: sample_blob.ciphertext,
        sample_iv: sample_blob.iv,
        expected_sample_plaintext: sample_plain,
    };

    let out_path = compat_dir().join("rust-out.json");
    std::fs::write(&out_path, serde_json::to_string_pretty(&out).unwrap()).unwrap();
}

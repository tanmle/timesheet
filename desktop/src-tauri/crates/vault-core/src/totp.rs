use data_encoding::BASE32_NOPAD;
use hmac::{Hmac, Mac};
use serde::{Deserialize, Serialize};
use sha1::Sha1;
use sha2::{Sha256, Sha512};

use crate::{Result, VaultError};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "UPPERCASE")]
pub enum TotpAlgorithm {
    SHA1,
    SHA256,
    SHA512,
}

impl Default for TotpAlgorithm {
    fn default() -> Self {
        Self::SHA1
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TotpSnapshot {
    pub code: String,
    pub next_code: String,
    pub remaining: u64,
    pub period: u64,
}

pub fn clean_base32(input: &str) -> Result<String> {
    let cleaned: String = input
        .to_uppercase()
        .chars()
        .filter(|c| !c.is_whitespace() && *c != '-' && *c != '=')
        .collect();
    if cleaned.is_empty() {
        return Err(VaultError::InvalidBase32("Secret is empty".into()));
    }
    base32_to_bytes(&cleaned)?;
    Ok(cleaned)
}

pub fn base32_to_bytes(input: &str) -> Result<Vec<u8>> {
    let cleaned: String = input
        .to_uppercase()
        .chars()
        .filter(|c| !c.is_whitespace() && *c != '-' && *c != '=')
        .collect();
    if cleaned.is_empty() {
        return Err(VaultError::InvalidBase32("Secret is empty".into()));
    }
    // Match TS base32ToBytes: decode full 8-bit bytes even if trailing bits aren't padded
    // data_encoding::BASE32_NOPAD checks trailing bits strictly; let's match TS bit-accumulator exactly.
    const ALPHABET: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    let mut bits: u32 = 0;
    let mut value: u32 = 0;
    let mut out = Vec::with_capacity((cleaned.len() * 5) / 8);
    for ch in cleaned.bytes() {
        let idx = ALPHABET
            .iter()
            .position(|&b| b == ch)
            .ok_or_else(|| VaultError::InvalidBase32("Invalid Base32 character in secret".into()))?;
        value = (value << 5) | (idx as u32);
        bits += 5;
        if bits >= 8 {
            out.push(((value >> (bits - 8)) & 0xff) as u8);
            bits -= 8;
        }
    }
    let _ = BASE32_NOPAD;
    Ok(out)
}

fn hotp_at_counter(
    key: &[u8],
    counter: u64,
    digits: u8,
    algorithm: TotpAlgorithm,
) -> Result<String> {
    let counter_bytes = counter.to_be_bytes();
    let sig: Vec<u8> = match algorithm {
        TotpAlgorithm::SHA1 => {
            let mut mac =
                Hmac::<Sha1>::new_from_slice(key).map_err(|_| VaultError::EncryptFailed)?;
            mac.update(&counter_bytes);
            mac.finalize().into_bytes().to_vec()
        }
        TotpAlgorithm::SHA256 => {
            let mut mac =
                Hmac::<Sha256>::new_from_slice(key).map_err(|_| VaultError::EncryptFailed)?;
            mac.update(&counter_bytes);
            mac.finalize().into_bytes().to_vec()
        }
        TotpAlgorithm::SHA512 => {
            let mut mac =
                Hmac::<Sha512>::new_from_slice(key).map_err(|_| VaultError::EncryptFailed)?;
            mac.update(&counter_bytes);
            mac.finalize().into_bytes().to_vec()
        }
    };

    let offset = (sig[sig.len() - 1] & 0x0f) as usize;
    let binary: u32 = (((sig[offset] & 0x7f) as u32) << 24)
        | (((sig[offset + 1] & 0xff) as u32) << 16)
        | (((sig[offset + 2] & 0xff) as u32) << 8)
        | ((sig[offset + 3] & 0xff) as u32);

    let d = if digits == 8 { 8 } else { 6 };
    let modulo = 10_u32.pow(d as u32);
    Ok(format!("{:0width$}", binary % modulo, width = d as usize))
}

pub fn generate_totp(
    secret_base32: &str,
    digits: u8,
    period: u64,
    algorithm: TotpAlgorithm,
    timestamp_ms: u64,
) -> Result<TotpSnapshot> {
    let period = if period == 0 { 30 } else { period };
    let digits = if digits == 8 { 8 } else { 6 };
    let now_sec = timestamp_ms / 1000;
    let counter = now_sec / period;
    let remaining = period - (now_sec % period);

    let key = base32_to_bytes(secret_base32)?;
    let code = hotp_at_counter(&key, counter, digits, algorithm)?;
    let next_code = hotp_at_counter(&key, counter + 1, digits, algorithm)?;

    Ok(TotpSnapshot {
        code,
        next_code,
        remaining,
        period,
    })
}

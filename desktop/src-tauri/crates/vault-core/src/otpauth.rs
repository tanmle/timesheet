use serde::{Deserialize, Serialize};
use url::Url;

use crate::{
    totp::{base32_to_bytes, TotpAlgorithm},
    Result, VaultError,
};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParsedOtpAuth {
    pub issuer: String,
    pub account_label: String,
    pub secret: String,
    pub algorithm: TotpAlgorithm,
    pub digits: u8,
    pub period: u64,
}

pub fn parse_otpauth_uri(raw: &str) -> Result<ParsedOtpAuth> {
    let trimmed = raw.trim();
    let url = Url::parse(trimmed).map_err(|_| VaultError::InvalidOtpAuth("Invalid otpauth:// URI".into()))?;
    if url.scheme() != "otpauth"
        || url
            .host_str()
            .map(|h| h.to_ascii_lowercase())
            .as_deref()
            != Some("totp")
    {
        return Err(VaultError::InvalidOtpAuth(
            "Only otpauth://totp/ URIs are supported".into(),
        ));
    }

    let mut secret = String::new();
    let mut issuer_param = String::new();
    let mut alg_param = String::from("SHA1");
    let mut digits_param: u8 = 6;
    let mut period_param: u64 = 30;

    for (k, v) in url.query_pairs() {
        match k.as_ref() {
            "secret" => secret = v.trim().to_uppercase(),
            "issuer" => issuer_param = v.trim().to_string(),
            "algorithm" => alg_param = v.to_uppercase(),
            "digits" => {
                if let Ok(d) = v.parse::<u8>() {
                    digits_param = d;
                }
            }
            "period" => {
                if let Ok(p) = v.parse::<u64>() {
                    period_param = p;
                }
            }
            _ => {}
        }
    }

    if secret.is_empty() {
        return Err(VaultError::InvalidOtpAuth("Missing secret in otpauth URI".into()));
    }
    base32_to_bytes(&secret)?;

    let raw_path = url.path().trim_start_matches('/');
    let raw_label = percent_decode(raw_path);

    let mut issuer = issuer_param;
    let mut account_label = raw_label.clone();

    if let Some((prefix, rest)) = raw_label.split_once(':') {
        if issuer.is_empty() {
            issuer = prefix.trim().to_string();
        }
        account_label = rest.trim().to_string();
    }

    let algorithm = match alg_param.as_str() {
        "SHA256" => TotpAlgorithm::SHA256,
        "SHA512" => TotpAlgorithm::SHA512,
        _ => TotpAlgorithm::SHA1,
    };
    let digits = if digits_param == 8 { 8 } else { 6 };
    let period = match period_param {
        15 => 15,
        60 => 60,
        _ => 30,
    };

    let final_issuer = if !issuer.is_empty() {
        issuer
    } else if !account_label.is_empty() {
        account_label.clone()
    } else {
        "Unknown".to_string()
    };

    Ok(ParsedOtpAuth {
        issuer: final_issuer,
        account_label,
        secret,
        algorithm,
        digits,
        period,
    })
}

fn percent_decode(input: &str) -> String {
    let mut out = Vec::with_capacity(input.len());
    let bytes = input.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(val) = u8::from_str_radix(hex, 16) {
                    out.push(val);
                    i += 3;
                    continue;
                }
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

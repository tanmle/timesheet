use keyring::Entry;

use crate::{Result, WinError};

fn entry_for(url: &str, email: &str) -> Result<Entry> {
    let target = format!("MyDayVault/{}/{}", url.trim(), email.trim().to_lowercase());
    Entry::new("MyDayVault", &target).map_err(|e| WinError::Keyring(e.to_string()))
}

pub fn save_refresh_token(url: &str, email: &str, refresh_token: &str) -> Result<()> {
    let entry = entry_for(url, email)?;
    entry
        .set_password(refresh_token)
        .map_err(|e| WinError::Keyring(e.to_string()))
}

pub fn load_refresh_token(url: &str, email: &str) -> Result<Option<String>> {
    let entry = entry_for(url, email)?;
    match entry.get_password() {
        Ok(pw) => Ok(Some(pw)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(WinError::Keyring(e.to_string())),
    }
}

pub fn delete_refresh_token(url: &str, email: &str) -> Result<()> {
    let entry = entry_for(url, email)?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(WinError::Keyring(e.to_string())),
    }
}

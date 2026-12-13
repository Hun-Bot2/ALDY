//! OS keychain entries. Versions before 0.1.0 stored them under the old app identifier;
//! a missing entry is copied once from there (the old entry is kept).
pub const SERVICE: &str = "dev.hun-bot.aldy";
const LEGACY_SERVICE: &str = "local.algorithm-mastery.da0.tauri";

pub fn entry(key: &str) -> keyring::Result<keyring::Entry> {
    let current = keyring::Entry::new(SERVICE, key)?;
    if matches!(current.get_password(), Err(keyring::Error::NoEntry)) {
        if let Ok(value) = keyring::Entry::new(LEGACY_SERVICE, key).and_then(|e| e.get_password()) {
            let _ = current.set_password(&value);
        }
    }
    Ok(current)
}

/// Deleting also removes the legacy copy so a signed-out key does not come back.
pub fn delete(key: &str) -> keyring::Result<()> {
    if let Ok(legacy) = keyring::Entry::new(LEGACY_SERVICE, key) {
        let _ = legacy.delete_credential();
    }
    keyring::Entry::new(SERVICE, key)?.delete_credential()
}

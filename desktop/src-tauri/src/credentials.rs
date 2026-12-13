//! Every ALDY secret lives in one OS keychain item, read once per app session and then served
//! from memory. macOS asks for approval per item and per process, so one item read by one
//! process means at most one approval per installed version (an ad-hoc signed update changes
//! the code hash, which macOS treats as a new app).
use serde_json::{Map, Value};
use std::sync::Mutex;

pub const SERVICE: &str = "dev.hun-bot.aldy";
const STORE: &str = "credentials";
pub const KEYS: [&str; 2] = ["github", "solvedac"];

static CACHE: Mutex<Option<Map<String, Value>>> = Mutex::new(None);

fn store() -> keyring::Result<keyring::Entry> {
    keyring::Entry::new(SERVICE, STORE)
}

/// 0.1.0 kept one item per key; they are folded into the single item once and then removed.
/// A read error other than "absent" (e.g. approval not allowed right now) stops the migration,
/// so a locked keychain is never mistaken for a signed-out user.
fn migrate(target: &keyring::Entry) -> keyring::Result<Map<String, Value>> {
    let mut values = Map::new();
    for key in KEYS {
        match keyring::Entry::new(SERVICE, key)?.get_password() {
            Ok(value) if !value.is_empty() => {
                values.insert(key.into(), Value::String(value));
            }
            Ok(_) | Err(keyring::Error::NoEntry) => {}
            Err(error) => return Err(error),
        }
    }
    if !values.is_empty() {
        target.set_password(&Value::Object(values.clone()).to_string())?;
        for key in KEYS {
            let _ = keyring::Entry::new(SERVICE, key).and_then(|entry| entry.delete_credential());
        }
    }
    Ok(values)
}

fn load() -> keyring::Result<Map<String, Value>> {
    let entry = store()?;
    match entry.get_password() {
        Ok(text) => Ok(serde_json::from_str(&text).unwrap_or_default()),
        Err(keyring::Error::NoEntry) => migrate(&entry),
        Err(error) => Err(error),
    }
}

fn with_cache<T>(
    action: impl FnOnce(&mut Map<String, Value>) -> keyring::Result<T>,
) -> keyring::Result<T> {
    let mut cache = CACHE
        .lock()
        .map_err(|_| keyring::Error::PlatformFailure("credential cache poisoned".into()))?;
    if cache.is_none() {
        *cache = Some(load()?);
    }
    action(cache.as_mut().expect("cache loaded"))
}

/// The stored value, or None when absent. Reads the keychain only on the first call of a session.
pub fn get(key: &str) -> keyring::Result<Option<String>> {
    with_cache(|values| {
        Ok(values
            .get(key)
            .and_then(Value::as_str)
            .filter(|value| !value.is_empty())
            .map(str::to_owned))
    })
}

/// Stores (Some) or removes (None) one value and rewrites the single item.
pub fn set(key: &str, value: Option<&str>) -> keyring::Result<()> {
    with_cache(|values| {
        let mut next = values.clone();
        match value {
            Some(value) => next.insert(key.into(), Value::String(value.into())),
            None => next.remove(key),
        };
        let entry = store()?;
        if next.is_empty() {
            match entry.delete_credential() {
                Ok(()) | Err(keyring::Error::NoEntry) => {}
                Err(error) => return Err(error),
            }
        } else {
            entry.set_password(&Value::Object(next.clone()).to_string())?;
        }
        *values = next;
        Ok(())
    })
}

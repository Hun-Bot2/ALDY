//! Every ALDY secret lives in one OS keychain item, read at most once per app session by this
//! process and then served from memory (the Node engine asks over its stdio pipe).
//!
//! Why one item read once (macOS, measured 2026-12-14 with a probe run under
//! `SecKeychain::disable_user_interaction`): an item created by an app without an Apple team ID
//! carries the partition `cdhash:<code hash of the creating build>`. Any other build, including the
//! next release signed with the same certificate, needs the user's approval for every item and every
//! operation; the same build never does. `keyring`'s delete and overwrite read the secret first, so
//! each of them costs two approvals on a foreign item. Hence:
//! - a fresh install and every restart of the same version: 0 approvals (the app created the item);
//! - after an update: 1 approval for the one read (항상 허용 keeps it for that version). Only an Apple
//!   Developer ID (team-ID partition) removes this one;
//! - from 0.1.0 (one item per key): 2 reads, once. The old items are left in place, never deleted,
//!   since deleting a foreign item costs two more approvals each.
//!
//! A read that fails (approval denied or cancelled, keychain locked) is remembered for the session:
//! background requests then fail fast instead of opening a new dialog each time. Only an explicit user
//! action (다시 확인, signing in, saving a key) tries again.
use serde_json::{Map, Value};
use std::sync::Mutex;

pub const SERVICE: &str = "dev.hun-bot.aldy";
const STORE: &str = "credentials";
pub const KEYS: [&str; 2] = ["github", "solvedac"];

enum State {
    Unloaded,
    Loaded(Map<String, Value>),
    Failed,
}
static STATE: Mutex<State> = Mutex::new(State::Unloaded);

fn store() -> keyring::Result<keyring::Entry> {
    keyring::Entry::new(SERVICE, STORE)
}

/// Copies the 0.1.0 per-key items into the single item. Read-only on the old items.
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

fn unavailable() -> keyring::Error {
    keyring::Error::PlatformFailure("keychain approval needed: use 다시 확인".into())
}

/// Runs `action` on the loaded values. `explicit` (a user action) retries after a failed read.
fn with_values<T>(
    explicit: bool,
    action: impl FnOnce(&mut Map<String, Value>) -> keyring::Result<T>,
) -> keyring::Result<T> {
    with_state(&STATE, load, explicit, action)
}

fn with_state<T>(
    state: &Mutex<State>,
    load: impl FnOnce() -> keyring::Result<Map<String, Value>>,
    explicit: bool,
    action: impl FnOnce(&mut Map<String, Value>) -> keyring::Result<T>,
) -> keyring::Result<T> {
    let mut state = state.lock().map_err(|_| unavailable())?;
    if matches!(*state, State::Failed) {
        if !explicit {
            return Err(unavailable());
        }
        *state = State::Unloaded;
    }
    if matches!(*state, State::Unloaded) {
        match load() {
            Ok(values) => *state = State::Loaded(values),
            Err(error) => {
                *state = State::Failed;
                return Err(error);
            }
        }
    }
    match &mut *state {
        State::Loaded(values) => action(values),
        _ => Err(unavailable()),
    }
}

/// The stored value, or None when absent. `explicit` = the user asked to check again.
pub fn get(key: &str, explicit: bool) -> keyring::Result<Option<String>> {
    with_values(explicit, |values| {
        Ok(values
            .get(key)
            .and_then(Value::as_str)
            .filter(|value| !value.is_empty())
            .map(str::to_owned))
    })
}

/// Stores (Some) or removes (None) one value and rewrites the single item. Always a user action.
pub fn set(key: &str, value: Option<&str>) -> keyring::Result<()> {
    with_values(true, |values| {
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

/// Like `set`, for a value that replaced the old one at its issuer: memory takes it even when the keychain refuses.
pub fn keep(key: &str, value: Option<&str>) -> keyring::Result<()> {
    with_values(false, |values| {
        match value {
            Some(value) => values.insert(key.into(), Value::String(value.into())),
            None => values.remove(key),
        };
        store()?.set_password(&Value::Object(values.clone()).to_string())
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;
    #[test]
    fn reads_once_and_a_failed_read_waits_for_an_explicit_retry() {
        let state = Mutex::new(State::Unloaded);
        let loads = Cell::new(0);
        let deny = || { loads.set(loads.get() + 1); Err(keyring::Error::PlatformFailure("denied".into())) };
        let allow = || { loads.set(loads.get() + 1); Ok(Map::from_iter([("github".to_string(), Value::from("t"))])) };
        let read = |values: &mut Map<String, Value>| Ok(values.get("github").cloned());
        assert!(with_state(&state, deny, false, read).is_err());
        // Background requests after a denied read never touch the keychain again.
        assert!(with_state(&state, allow, false, read).is_err());
        assert!(with_state(&state, allow, false, read).is_err());
        assert_eq!(loads.get(), 1);
        // 다시 확인 (explicit) reads again; afterwards the value is served from memory.
        assert_eq!(with_state(&state, allow, true, read).unwrap(), Some(Value::from("t")));
        assert_eq!(with_state(&state, deny, false, read).unwrap(), Some(Value::from("t")));
        assert_eq!(loads.get(), 2);
    }
}

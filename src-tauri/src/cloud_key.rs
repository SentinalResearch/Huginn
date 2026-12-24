//! `cloud_key`, part of the model_settings module: keeps the OpenRouter key in the macOS Keychain.
//! The only file that uses the `security-framework` library. Called by cloud.rs and model_client.rs.
//!
//! The Keychain and not model-settings.json: that file is plain text any program can read.
//! Passing the key to the `security` command-line tool was rejected, because other programs can
//! see a command's arguments while it runs.

use std::sync::Mutex;

/// The key once read, so macOS asks for permission at most once per run of the app: a rebuilt or
/// unsigned app gets a "wants to use your confidential information" question on every read.
/// The one piece of shared state here; only this file touches it.
static REMEMBERED: Mutex<Option<String>> = Mutex::new(None);

/// Saves `key`, replacing an older one. Errors: the Keychain refuses.
pub(crate) fn save(key: &str) -> Result<(), String> {
    keychain::save(key)?;
    remember(Some(key.to_string()));
    Ok(())
}

/// The saved key, or None when cloud models are off. Errors: the Keychain refuses.
pub(crate) fn load() -> Result<Option<String>, String> {
    if let Some(key) = REMEMBERED.lock().map_err(|_| "The saved key is busy.")?.clone() {
        return Ok(Some(key));
    }
    let key = keychain::load()?;
    remember(key.clone());
    Ok(key)
}

/// Deletes the saved key, if any. Forgets it first, so it stops being used even if the Keychain refuses.
pub(crate) fn delete() -> Result<(), String> {
    remember(None);
    keychain::delete()
}

/// Changes the remembered key.
fn remember(key: Option<String>) {
    if let Ok(mut remembered) = REMEMBERED.lock() {
        *remembered = key;
    }
}

/// The Keychain itself.
#[cfg(target_os = "macos")]
mod keychain {
    use security_framework::base::Error;
    use security_framework::passwords::{delete_generic_password, get_generic_password, set_generic_password};

    /// The entry's name, as Keychain Access shows it: the app's identifier and the service.
    const SERVICE: &str = "com.sentinalresearch.learneditor";
    const ACCOUNT: &str = "openrouter";
    /// macOS's code for "no such entry" (errSecItemNotFound).
    const NOT_FOUND: i32 = -25300;

    pub fn save(key: &str) -> Result<(), String> {
        set_generic_password(SERVICE, ACCOUNT, key.as_bytes()).map_err(|e| describe(&e))
    }

    pub fn load() -> Result<Option<String>, String> {
        match get_generic_password(SERVICE, ACCOUNT) {
            Ok(bytes) => String::from_utf8(bytes).map(Some).map_err(|_| "The saved OpenRouter key can't be read.".into()),
            Err(error) if error.code() == NOT_FOUND => Ok(None),
            Err(error) => Err(describe(&error)),
        }
    }

    pub fn delete() -> Result<(), String> {
        match delete_generic_password(SERVICE, ACCOUNT) {
            Err(error) if error.code() != NOT_FOUND => Err(describe(&error)),
            _ => Ok(()),
        }
    }

    fn describe(error: &Error) -> String {
        format!("The macOS Keychain said: {error}")
    }
}

/// Huginn is a macOS app; elsewhere (tests on Linux) there is no place to keep a key, so cloud
/// models stay off.
#[cfg(not(target_os = "macos"))]
mod keychain {
    pub fn save(_key: &str) -> Result<(), String> {
        Err("The OpenRouter key can only be kept in the macOS Keychain.".into())
    }
    pub fn load() -> Result<Option<String>, String> {
        Ok(None)
    }
    pub fn delete() -> Result<(), String> {
        Ok(())
    }
}

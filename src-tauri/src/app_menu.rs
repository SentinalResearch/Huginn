//! The Mac menu bar: macOS's standard menus (Huginn, File, Edit, View, Window, Help) plus a
//! "Settings…" item (⌘,) in the Huginn menu, where every Mac app keeps it.
//!
//! Choosing Settings… sends the "open-settings" event to the UI, which opens (or closes) the
//! Settings screen (src/App.tsx). The standard menus come from Tauri's `Menu::default`, so copy,
//! paste, undo, full screen and quit keep working as in any Mac app. Called once from `lib.rs`.

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::{App, Emitter};

/// The Settings… item's id, used to recognise it in menu events.
const SETTINGS_ID: &str = "settings";
/// Where Settings… goes in the Huginn menu: after "About Huginn" and its divider, as in Apple's apps.
const SETTINGS_POSITION: usize = 2;

/// Puts the menu bar in place and answers its Settings… item.
///
/// Errors: any Tauri menu error (the app then keeps Tauri's plain default menu).
/// Side effects: replaces the app's menu bar; registers a menu event handler.
pub fn install(app: &App) -> tauri::Result<()> {
    let handle = app.handle();
    let menu = Menu::default(handle)?;
    // On macOS the first submenu is the app's own (named after the app).
    if let Some(app_submenu) = menu.items()?.first().and_then(|item| item.as_submenu().cloned()) {
        let settings = MenuItem::with_id(handle, SETTINGS_ID, "Settings…", true, Some("CmdOrCtrl+,"))?;
        app_submenu.insert(&settings, SETTINGS_POSITION)?;
        app_submenu.insert(&PredefinedMenuItem::separator(handle)?, SETTINGS_POSITION + 1)?;
    }
    app.set_menu(menu)?;
    app.on_menu_event(|app, event| {
        if event.id() == SETTINGS_ID {
            // A failed emit only means Settings doesn't open; nothing to recover.
            let _ = app.emit("open-settings", ());
        }
    });
    Ok(())
}

//! Window buttons (macOS only): keeps the red, yellow and green buttons centred in the app's
//! 44 px header, like Safari, and leaves them to macOS in full screen.
//!
//! Why our own code instead of Tauri's `trafficLightPosition` setting: Tauri moves the buttons
//! only when the window's own view redraws. macOS puts them back in their default place on
//! other events (pointing at the top of the window, focus changes, leaving full screen), so they
//! jumped between the two places. In full screen Tauri also kept stretching the title bar, which
//! drew a black strip over the header when the mouse reached the top of the screen.
//!
//! What this does instead:
//! - It watches the buttons' frames. Whenever macOS moves them, they are put back at once,
//!   before anything is drawn, so they never visibly move.
//! - In full screen it does nothing: macOS shows its own title bar, with the buttons, when the
//!   mouse reaches the top of the screen, as in every other Mac app.
//!
//! Depends on: AppKit through the objc2 crates (the same ones Tauri itself uses). Called once,
//! from `lib.rs`, when the main window is created. The header's room for the buttons is in
//! `src/styles/app.css`.

use std::ptr::NonNull;

use block2::RcBlock;
use objc2_app_kit::{NSView, NSViewFrameDidChangeNotification, NSWindow, NSWindowButton, NSWindowStyleMask};
use objc2_foundation::{NSNotification, NSNotificationCenter, NSOperationQueue};

/// Left edge of the red button, from the window's left edge (points). Safari uses about this.
const BUTTONS_X: f64 = 18.0;
/// How far down the buttons sit (points). The title bar container is made `button height + 22`
/// tall; macOS keeps the buttons near its bottom, which puts their middle on the 44 pt header's
/// middle line. Same value as the old `trafficLightPosition.y`, which was checked on screen.
const BUTTONS_Y: f64 = 22.0;
/// Distance between the left edges of neighbouring buttons (points), macOS's own spacing.
const BUTTON_SPACING: f64 = 20.0;

/// Places the window buttons for the header and keeps them there for the life of the window.
///
/// Input: the app's main window. Must be called on the main thread (AppKit's rule); `lib.rs`
/// calls it from Tauri's `setup`, which runs there. Errors: none; if the window has no buttons
/// (it never happens for our window) nothing is done.
/// Side effects: moves the buttons and registers frame observers that last until the app quits.
pub fn keep_in_header(window: &NSWindow) {
    place(window);
    watch(window);
}

/// Puts the buttons at `BUTTONS_X`, `BUTTONS_Y` unless the window is in full screen.
/// Only changes a frame that is wrong, so the frame observers below do not loop forever.
fn place(window: &NSWindow) {
    if window.styleMask().contains(NSWindowStyleMask::FullScreen) {
        return; // Full screen: macOS owns the title bar; see the file header.
    }
    let buttons = [NSWindowButton::CloseButton, NSWindowButton::MiniaturizeButton, NSWindowButton::ZoomButton]
        .map(|kind| window.standardWindowButton(kind));
    let [Some(close), Some(minimize), Some(zoom)] = buttons else { return };
    // The buttons sit in a small view inside the title bar's container view. Making the
    // container taller (it hangs from the top of the window) moves the buttons down.
    let Some(container) = title_bar_container(&close) else { return };
    grow_title_bar(window, &container, close.frame().size.height + BUTTONS_Y);
    for (index, button) in [close, minimize, zoom].iter().enumerate() {
        let mut origin = button.frame().origin;
        let left = BUTTONS_X + index as f64 * BUTTON_SPACING;
        if origin.x != left {
            origin.x = left;
            button.setFrameOrigin(origin);
        }
    }
}

/// The title bar's container view: the button's parent's parent (the same view Tauri used).
fn title_bar_container(close: &NSView) -> Option<objc2::rc::Retained<NSView>> {
    // SAFETY: `superview` only reads AppKit's view tree; we are on the main thread.
    unsafe { close.superview().and_then(|holder| holder.superview()) }
}

/// Sets the title bar container to `height` points, hanging from the top of the window.
fn grow_title_bar(window: &NSWindow, container: &NSView, height: f64) {
    let mut frame = container.frame();
    let top = window.frame().size.height - height;
    if frame.size.height == height && frame.origin.y == top {
        return;
    }
    frame.size.height = height;
    frame.origin.y = top;
    container.setFrame(frame);
}

/// Re-places the buttons whenever macOS moves a button or resizes the title bar.
/// The observers are kept for the app's lifetime on purpose (there is one window, and the app
/// quits when it closes), so their tokens are leaked rather than stored somewhere.
fn watch(window: &NSWindow) {
    let Some(close) = window.standardWindowButton(NSWindowButton::CloseButton) else { return };
    let Some(container) = title_bar_container(&close) else { return };
    // The window outlives the observers (see above), so a plain address is safe to keep here;
    // the block cannot hold a reference because it must be 'static.
    let window_address = window as *const NSWindow as usize;
    let block = RcBlock::new(move |_note: NonNull<NSNotification>| {
        // SAFETY: the address is our main window, which lives until the app quits, and the
        // main queue (below) runs this block on the main thread, as AppKit requires.
        let window = unsafe { &*(window_address as *const NSWindow) };
        place(window);
    });
    let center = NSNotificationCenter::defaultCenter();
    let main_queue = NSOperationQueue::mainQueue();
    for view in [&*close as &NSView, &*container] {
        view.setPostsFrameChangedNotifications(true);
        // SAFETY: the notification name is AppKit's own constant, read only.
        let name = unsafe { NSViewFrameDidChangeNotification };
        let token = unsafe { center.addObserverForName_object_queue_usingBlock(Some(name), Some(view), Some(&main_queue), &block) };
        std::mem::forget(token);
    }
}

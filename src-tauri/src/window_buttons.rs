//! Window buttons (macOS only): keeps the red, yellow and green buttons centred in the app's
//! 44 px header, like Safari, in a window and in full screen.
//!
//! Why our own code instead of Tauri's `trafficLightPosition` setting: Tauri moves the buttons
//! only when the window's own view redraws. macOS puts them back in their default place on
//! other events (pointing at the top of the window, focus changes, leaving full screen), so they
//! jumped between the two places. In full screen Tauri also kept stretching the title bar, which
//! drew a black strip over the header when the mouse reached the top of the screen.
//!
//! What this does instead:
//! - It centres the buttons on the header's middle line, measured in the window, so they line
//!   up with the header's text and controls.
//! - It watches the buttons' frames. Whenever macOS moves them, they are put back at once,
//!   before anything is drawn, so they never visibly move.
//! - In full screen macOS slides its own title bar in at the top when the mouse gets there.
//!   `full_screen.rs` makes that bar see-through and tells the UI how far it came down, so the
//!   header slides down with it and the buttons show inside the header's row, like Safari's
//!   address bar, rather than on a strip of their own.
//!
//! Depends on: AppKit through the objc2 crates (the same ones Tauri itself uses). Called once,
//! from `lib.rs`, when the main window is created. The header's room for the buttons is in
//! `src/styles/app.css`.

mod full_screen;

use std::ptr::NonNull;

use block2::RcBlock;
use objc2_app_kit::{NSView, NSViewFrameDidChangeNotification, NSWindow, NSWindowButton, NSWindowStyleMask};
use objc2_foundation::{NSNotification, NSNotificationCenter, NSOperationQueue};

/// Left edge of the red button, from the window's left edge (points). Safari uses about this.
pub(crate) const BUTTONS_X: f64 = 18.0;
/// Height of the app's header (points), `.hd2` in the design. The buttons' middle goes on its
/// middle line, so they line up with the project name, the Plan/Code/Project switch and search.
pub(crate) const HEADER_HEIGHT: f64 = 44.0;
/// Distance between the left edges of neighbouring buttons (points), macOS's own spacing.
pub(crate) const BUTTON_SPACING: f64 = 20.0;
/// Frames closer than this (points) count as already in place. Stops the frame observers below
/// from re-placing forever over rounding.
const CLOSE_ENOUGH: f64 = 0.25;

/// Places the window buttons for the header and keeps them there for the life of the window.
///
/// Input: the app's main window. Must be called on the main thread (AppKit's rule); `lib.rs`
/// calls it from Tauri's `setup`, which runs there. Errors: none; if the window has no buttons
/// (it never happens for our window) nothing is done.
/// Side effects: moves the buttons and registers frame observers that last until the app quits.
///
/// `on_reveal` is called (on the main thread) with how far, in points, the header should move
/// down because macOS's full-screen title bar slid in; 0 when it is gone.
pub fn keep_in_header(window: &NSWindow, on_reveal: impl Fn(f64) + 'static) {
    MAIN_WINDOW.with(|main| main.set(window as *const NSWindow as usize));
    full_screen::set_reveal_listener(on_reveal);
    place(window);
    watch(window);
}

thread_local! {
    /// Address of the main window, so `place_again` can be called without one (main thread only;
    /// the window lives as long as the app).
    static MAIN_WINDOW: std::cell::Cell<usize> = std::cell::Cell::new(0);
}

/// The main window, once `keep_in_header` has run. Main thread only.
pub(crate) fn main_window() -> Option<&'static NSWindow> {
    let address = MAIN_WINDOW.with(std::cell::Cell::get);
    // SAFETY: set from our main window, which lives until the app quits.
    (address != 0).then(|| unsafe { &*(address as *const NSWindow) })
}

/// Puts the buttons back in place now. For moments macOS moves them without a frame-change
/// notice we can see: after leaving full screen, on resize and on focus (`lib.rs` calls it
/// from Tauri's window events). Must run on the main thread. Does nothing before setup.
pub fn place_again() {
    let address = MAIN_WINDOW.with(std::cell::Cell::get);
    if address == 0 {
        return;
    }
    // SAFETY: set by `keep_in_header` from our main window, which lives until the app quits.
    place(unsafe { &*(address as *const NSWindow) });
}

/// Centres the buttons on the header's middle line, from `BUTTONS_X`, unless in full screen.
///
/// Positions are worked out in window coordinates (points, y counted up from the window's
/// bottom edge), not in the buttons' own parent view. Newer macOS versions lay the title bar
/// out from the top, so the old trick of only making the title bar taller no longer moved the
/// buttons down; measuring in the window works whichever way the views are laid out.
fn place(window: &NSWindow) {
    let buttons = [NSWindowButton::CloseButton, NSWindowButton::MiniaturizeButton, NSWindowButton::ZoomButton]
        .map(|kind| window.standardWindowButton(kind));
    let [Some(close), Some(minimize), Some(zoom)] = buttons else { return };
    if window.styleMask().contains(NSWindowStyleMask::FullScreen) {
        // In full screen macOS moves the buttons into a window of their own (the bar).
        // Give the bar its taller row straight away, so the first hover already looks right.
        full_screen::add_toolbar_soon(window);
        // If some macOS version kept them in our own window, there is no bar to fit.
        let is_bar = |bar: &NSWindow| !std::ptr::eq(bar, window);
        if let Some(bar) = close.window().filter(|bar| is_bar(bar)) {
            full_screen::fit_bar(window, &bar, [&close, &minimize, &zoom]);
        }
        return;
    }
    full_screen::report_gone();
    // The title bar's views must reach the header's bottom edge, or the moved buttons are cut off.
    let (Some(holder), Some(container)) = (parent_of(&close), title_bar_container(&close)) else { return };
    hang_from_top(&container, window.frame().size.height, HEADER_HEIGHT);
    hang_from_top(&holder, container.frame().size.height, HEADER_HEIGHT);
    let middle_line = window.frame().size.height - HEADER_HEIGHT / 2.0;
    for (index, button) in [close, minimize, zoom].iter().enumerate() {
        move_button(button, BUTTONS_X + index as f64 * BUTTON_SPACING, middle_line);
    }
}

/// Moves one button so its left edge is at `left` and its middle at `middle_y`, both in window
/// coordinates. Does nothing when it is already there.
pub(crate) fn move_button(button: &NSView, left: f64, middle_y: f64) {
    let Some(holder) = parent_of(button) else { return };
    let frame = button.frame();
    let in_window = holder.convertRect_toView(frame, None);
    let shift_x = left - in_window.origin.x;
    let shift_y = middle_y - (in_window.origin.y + in_window.size.height / 2.0);
    if shift_x.abs() < CLOSE_ENOUGH && shift_y.abs() < CLOSE_ENOUGH {
        return;
    }
    let mut origin = frame.origin;
    origin.x += shift_x;
    // A "flipped" parent counts y downwards, so the same move goes the other way.
    origin.y += if holder.isFlipped() { -shift_y } else { shift_y };
    button.setFrameOrigin(origin);
}

/// The view a button sits in.
pub(crate) fn parent_of(view: &NSView) -> Option<objc2::rc::Retained<NSView>> {
    // SAFETY: `superview` only reads AppKit's view tree; we are on the main thread.
    unsafe { view.superview() }
}

/// The title bar's container view: the button's parent's parent (the same view Tauri used).
pub(crate) fn title_bar_container(close: &NSView) -> Option<objc2::rc::Retained<NSView>> {
    parent_of(close).and_then(|holder| parent_of(&holder))
}

/// Makes `view` at least `height` points tall, keeping its top edge at the top of its parent
/// (`parent_height` tall). Never shrinks it, so macOS's own taller layouts are left alone.
pub(crate) fn hang_from_top(view: &NSView, parent_height: f64, height: f64) {
    let Some(parent) = parent_of(view) else { return };
    let mut frame = view.frame();
    if frame.size.height >= height - CLOSE_ENOUGH {
        return;
    }
    frame.size.height = height;
    // In a flipped parent the top edge is y = 0; otherwise it is the parent's height.
    frame.origin.y = if parent.isFlipped() { 0.0 } else { parent_height - height };
    view.setFrame(frame);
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

//! Window buttons in full screen (macOS only): makes the title bar macOS slides in at the top of
//! the screen see-through, keeps the buttons in its middle, and reports how far it came down.
//!
//! In full screen macOS moves the title bar (and so the buttons) into a small window of its own,
//! "the bar" here. It hides above the screen and slides down, under the menu bar, when the mouse
//! reaches the top. Normally it is painted (white, black or grey), which looked like an extra
//! strip over the app's header. Safari instead shows its buttons inside its address bar row.
//! To do the same:
//! - the bar's painted background views are hidden, so only the three buttons show;
//! - whenever the bar moves, the listener gets how far the header must move down so that the
//!   header's middle line meets the buttons' middle (the UI slides the header by that much, see
//!   src/shell/useFullscreen.ts).
//!
//! The listener and the bar being watched are kept in thread-local state: AppKit calls us only
//! on the main thread, there is one window, and the observers live as long as the app.
//! Used by `window_buttons.rs` (its parent module).

use std::cell::{Cell, RefCell};
use std::ptr::NonNull;

use block2::RcBlock;
use objc2::MainThreadMarker;
use objc2_app_kit::{NSApplication, NSColor, NSView, NSWindow, NSWindowDidMoveNotification};
use objc2_foundation::{NSNotification, NSNotificationCenter, NSOperationQueue};

use super::{move_button, BUTTONS_X, BUTTON_SPACING, HEADER_HEIGHT};

/// Words in the class names of the views that paint the bar's background (AppKit's own private
/// classes, such as NSTitlebarBackgroundView and NSVisualEffectView). Hiding these leaves the
/// buttons. If a macOS update renames them, the bar is simply painted again; nothing breaks.
const PAINTED_VIEW_WORDS: [&str; 3] = ["Background", "VisualEffect", "Separator"];

thread_local! {
    /// Called with the header's slide distance in points (0 when the bar is gone).
    static REVEAL_LISTENER: RefCell<Option<Box<dyn Fn(f64)>>> = RefCell::new(None);
    /// The last distance reported, so the UI only hears about changes.
    static LAST_REPORTED: Cell<f64> = Cell::new(0.0);
    /// Where the bar's top was last time (see `report_position`), to tell its direction.
    static LAST_TOP_GAP: Cell<f64> = Cell::new(f64::MIN);
    /// Address of the bar window we already observe (macOS may make a new one per full screen).
    static WATCHED_BAR: Cell<usize> = Cell::new(0);
}

/// Sets who hears how far the header should slide. Called once by `keep_in_header`.
pub fn set_reveal_listener(listener: impl Fn(f64) + 'static) {
    REVEAL_LISTENER.with(|slot| *slot.borrow_mut() = Some(Box::new(listener)));
}

/// Makes `bar` see-through, puts the buttons in its middle, and starts watching it slide.
/// Called by `place` every time the buttons move while in full screen.
pub fn fit_bar(bar: &NSWindow, buttons: [&NSView; 3]) {
    make_see_through(bar);
    make_header_tall(bar, buttons[0]);
    // Window coordinates count y upwards, so "22 pt below the bar's top" is `height - 22`.
    let middle = bar.frame().size.height - button_drop(bar);
    for (index, button) in buttons.into_iter().enumerate() {
        move_button(button, BUTTONS_X + index as f64 * BUTTON_SPACING, middle);
    }
    watch_bar(bar);
    report_position(bar);
}

/// Tells the listener the bar is gone (out of full screen), once.
pub fn report_gone() {
    report(0.0);
}

/// Hides the views that paint the bar, and makes the bar window itself clear.
fn make_see_through(bar: &NSWindow) {
    bar.setOpaque(false);
    bar.setBackgroundColor(Some(&NSColor::clearColor()));
    if let Some(content) = bar.contentView() {
        hide_painted_views(&content);
    }
}

/// Walks the bar's views and hides the ones that only paint a background (see the constant).
fn hide_painted_views(view: &NSView) {
    let class_name = view.class().name().to_string_lossy();
    if PAINTED_VIEW_WORDS.iter().any(|word| class_name.contains(word)) {
        view.setHidden(true);
        return; // Everything inside a hidden view is hidden too.
    }
    for child in view.subviews().iter() {
        hide_painted_views(&child);
    }
}

/// Starts observing the bar's moves (once per bar window).
fn watch_bar(bar: &NSWindow) {
    let address = bar as *const NSWindow as usize;
    if WATCHED_BAR.with(|watched| watched.replace(address)) == address {
        return;
    }
    let block = RcBlock::new(move |_note: NonNull<NSNotification>| {
        // SAFETY: AppKit keeps the bar window alive while it can move, and the main queue runs
        // this block on the main thread.
        let bar = unsafe { &*(address as *const NSWindow) };
        // macOS may give the bar its own height back as it slides; the buttons' frame observer
        // then re-places them in the taller bar.
        if let Some(close) = bar.standardWindowButton(objc2_app_kit::NSWindowButton::CloseButton) {
            make_header_tall(bar, &close);
        }
        report_position(bar);
    });
    let center = NSNotificationCenter::defaultCenter();
    // SAFETY: the notification name is AppKit's own constant, read only.
    let name = unsafe { NSWindowDidMoveNotification };
    let token = unsafe { center.addObserverForName_object_queue_usingBlock(Some(name), Some(bar), Some(&NSOperationQueue::mainQueue()), &block) };
    std::mem::forget(token); // Lives as long as the app; see the file header.
}

/// Works out where the header should end up for the bar's movement, and reports it.
///
/// The UI animates to the reported place with one smooth transition, in step with macOS's own
/// slide, so this reports the *end* of the move as soon as it starts, never the frames between
/// (chasing each frame made the header stutter):
/// - the bar moving down (coming in): the whole header slides down by the menu bar's height, so
///   it sits fully under the menu bar at its normal 44 pt (sliding less tucked its top under the
///   menu bar, which looked like the header shrinking); the buttons are placed 22 pt below the
///   bar's top (`button_drop`), on the header's middle line;
/// - the bar moving up (going away), or fully above the screen: back to 0.
///
/// Screen coordinates count y upwards; `top_gap` is how far the bar's top is below the screen's
/// top edge (negative while it is above the screen).
fn report_position(bar: &NSWindow) {
    let Some(screen) = bar.screen() else { return };
    let screen_top = screen.frame().origin.y + screen.frame().size.height;
    let frame = bar.frame();
    let top_gap = screen_top - (frame.origin.y + frame.size.height);
    let moving_down = LAST_TOP_GAP.with(|last| top_gap > last.replace(top_gap));
    let on_screen = frame.origin.y < screen_top;
    if !(moving_down && on_screen) {
        return report(0.0);
    }
    report(menu_bar_height());
}

/// Makes the bar (and the title bar views inside it) at least as tall as the header, keeping
/// its top edge where macOS put it. macOS's bar is shorter than our 44 pt header, so without
/// this the buttons could not reach the header's middle line and sat a few points high.
/// The bar is see-through, so the extra height shows nothing of its own.
fn make_header_tall(bar: &NSWindow, close: &NSView) {
    let mut frame = bar.frame();
    if frame.size.height < HEADER_HEIGHT {
        frame.origin.y -= HEADER_HEIGHT - frame.size.height; // Grow downwards: the top stays put.
        frame.size.height = HEADER_HEIGHT;
        bar.setFrame_display(frame, false);
    }
    let Some(container) = super::title_bar_container(close) else { return };
    let Some(holder) = super::parent_of(close) else { return };
    let bar_height = bar.frame().size.height;
    if let Some(content) = super::parent_of(&container) {
        super::hang_from_top(&container, content.frame().size.height, HEADER_HEIGHT);
    } else {
        super::hang_from_top(&container, bar_height, HEADER_HEIGHT);
    }
    super::hang_from_top(&holder, container.frame().size.height, HEADER_HEIGHT);
}

/// How far below the bar's top the buttons' middle goes (points): the header's middle line
/// (22 pt), so they line up with it once the header has slid down by the menu bar's height.
/// If the bar is too short for that, as low as it allows without cutting the 14 pt buttons off.
fn button_drop(bar: &NSWindow) -> f64 {
    const HALF_BUTTON: f64 = 7.0;
    (HEADER_HEIGHT / 2.0).min(bar.frame().size.height - HALF_BUTTON)
}

/// The menu bar's height (points), which the bar comes to rest under. 24 if it can't be read.
fn menu_bar_height() -> f64 {
    const USUAL_MENU_BAR_HEIGHT: f64 = 24.0;
    let Some(main_thread) = MainThreadMarker::new() else { return USUAL_MENU_BAR_HEIGHT };
    NSApplication::sharedApplication(main_thread)
        .mainMenu()
        .map(|menu| menu.menuBarHeight())
        .filter(|height| *height > 0.0)
        .unwrap_or(USUAL_MENU_BAR_HEIGHT)
}

/// Calls the listener with `slide` points if it changed since last time.
fn report(slide: f64) {
    let rounded = slide.round();
    if LAST_REPORTED.with(|last| last.replace(rounded)) == rounded {
        return;
    }
    REVEAL_LISTENER.with(|slot| {
        if let Some(listener) = slot.borrow().as_ref() {
            listener(rounded);
        }
    });
}

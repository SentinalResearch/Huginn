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
use objc2::rc::Retained;
use objc2::{MainThreadMarker, MainThreadOnly};
use objc2_app_kit::{NSApplication, NSColor, NSLayoutAttribute, NSTitlebarAccessoryViewController, NSView, NSWindow, NSWindowDidMoveNotification};
use objc2_foundation::{NSNotification, NSNotificationCenter, NSOperationQueue, NSPoint, NSRect, NSSize, NSTimer};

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
    /// Measured minus estimated slide from the last reveal (points); see `settle_after_slide`.
    static CORRECTION: Cell<f64> = Cell::new(0.0);
    /// Address of the main window's close button, for measuring (set by `fit_bar`).
    static CLOSE_BUTTON: Cell<usize> = Cell::new(0);
    /// The empty title bar accessory that makes the full-screen bar header-tall (see
    /// `make_room_soon`), while in full screen.
    static ROOM: RefCell<Option<Retained<NSTitlebarAccessoryViewController>>> = RefCell::new(None);
    /// True while `make_room_soon` has a timer waiting, so only one is ever scheduled.
    static ROOM_PENDING: Cell<bool> = Cell::new(false);
    /// Address of the bar window we already observe (macOS may make a new one per full screen).
    static WATCHED_BAR: Cell<usize> = Cell::new(0);
}

/// Sets who hears how far the header should slide. Called once by `keep_in_header`.
pub fn set_reveal_listener(listener: impl Fn(f64) + 'static) {
    REVEAL_LISTENER.with(|slot| *slot.borrow_mut() = Some(Box::new(listener)));
}

/// Makes `bar` see-through, puts the buttons in its middle, and starts watching it slide.
/// Called by `place` every time the buttons move while in full screen.
pub fn fit_bar(window: &NSWindow, bar: &NSWindow, buttons: [&NSView; 3]) {
    CLOSE_BUTTON.with(|close| close.set(buttons[0] as *const NSView as usize));
    make_room_soon(window, bar.frame().size.height);
    make_see_through(bar);
    // Window coordinates count y upwards, so "22 pt below the bar's top" is `height - 22`.
    let middle = bar.frame().size.height - button_drop(bar);
    for (index, button) in buttons.into_iter().enumerate() {
        move_button(button, BUTTONS_X + index as f64 * BUTTON_SPACING, middle);
    }
    watch_bar(bar);
    report_position(bar);
    // The buttons moved while the bar is in (for example the extra room arrived): line the
    // header up with where they are now.
    if bar_is_in(bar) {
        settle_after_slide(bar, estimated_slide(bar));
    }
}

/// Tells the listener the bar is gone (out of full screen), once, and takes away the extra
/// title bar room `make_room_soon` added (it is only wanted in full screen).
pub fn report_gone() {
    report(0.0);
    let Some(accessory) = ROOM.with(|room| room.borrow_mut().take()) else { return };
    // Removed a moment later, like it was added: never inside AppKit's own layout callbacks.
    let block = RcBlock::new(move |_timer: NonNull<NSTimer>| {
        accessory.removeFromParentViewController();
        // Taking the accessory away lays the title bar out again, which puts the buttons back
        // in macOS's default place; put them back on the header's line straight after.
        super::place_again();
    });
    // SAFETY: a one-shot timer on the main run loop; the block owns the accessory.
    unsafe { NSTimer::scheduledTimerWithTimeInterval_repeats_block(0.0, false, &block) };
}

/// Makes macOS's full-screen bar tall enough for the buttons to sit on the header's middle line.
///
/// The bar is only about 28 pt tall, so the buttons could not come down the 22 pt to the 44 pt
/// header's middle. Resizing AppKit's title bar views directly crashed (endless re-layout), so
/// this uses Apple's supported way to make a title bar taller: an empty, see-through title bar
/// accessory view under it. It is added a moment later (a zero-second timer), not inside the
/// frame-change callback that noticed full screen, so AppKit is never re-laid-out mid-layout.
fn make_room_soon(window: &NSWindow, bar_height: f64) {
    if bar_height >= HEADER_HEIGHT || ROOM.with(|room| room.borrow().is_some()) || ROOM_PENDING.with(|pending| pending.replace(true)) {
        return;
    }
    let extra = HEADER_HEIGHT - bar_height;
    let window_address = window as *const NSWindow as usize;
    let block = RcBlock::new(move |_timer: NonNull<NSTimer>| {
        ROOM_PENDING.with(|pending| pending.set(false));
        // SAFETY: our main window lives as long as the app; timers fire on the main thread.
        let window = unsafe { &*(window_address as *const NSWindow) };
        if !window.styleMask().contains(objc2_app_kit::NSWindowStyleMask::FullScreen) {
            return; // Left full screen in the meantime.
        }
        let Some(main_thread) = MainThreadMarker::new() else { return };
        let accessory = NSTitlebarAccessoryViewController::new(main_thread);
        let empty = NSView::initWithFrame(NSView::alloc(main_thread), NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(1.0, extra)));
        accessory.setView(&empty);
        accessory.setLayoutAttribute(NSLayoutAttribute::Bottom);
        window.addTitlebarAccessoryViewController(&accessory);
        ROOM.with(|room| *room.borrow_mut() = Some(accessory));
    });
    // SAFETY: a one-shot timer on the main run loop; the block owns everything it uses.
    unsafe { NSTimer::scheduledTimerWithTimeInterval_repeats_block(0.0, false, &block) };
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
/// - the bar moving down (coming in): the header slides down by the menu bar's height, less any
///   tuck needed to line its middle up with the buttons (see below and `button_drop`);
/// - the bar moving up (going away), or fully above the screen: back to 0.
///
/// Screen coordinates count y upwards; `top_gap` is how far the bar's top is below the screen's
/// top edge (negative while it is above the screen).
fn report_position(bar: &NSWindow) {
    let Some(screen) = bar.screen() else { return };
    let screen_top = screen.frame().origin.y + screen.frame().size.height;
    let frame = bar.frame();
    let top_gap = screen_top - (frame.origin.y + frame.size.height);
    let last_gap = LAST_TOP_GAP.with(|last| last.replace(top_gap));
    // Only the top edge says which way the bar is going. A move with the top where it was is
    // macOS (or our extra room) changing the bar's height: keep the header where it is.
    if top_gap == last_gap {
        return;
    }
    let on_screen = frame.origin.y < screen_top;
    if top_gap < last_gap || !on_screen {
        return report(0.0);
    }
    // Slide so the header's middle line meets the buttons' middle. Where the buttons really
    // sit is measured (macOS may lay them out differently from what we asked); when they sit
    // higher than 22 pt below the bar's top, the header's top tucks under the menu bar by the
    // difference (a few points; the header's content sits well inside its 44 pt).
    let estimate = estimated_slide(bar);
    let correction = CORRECTION.with(Cell::get);
    report((estimate + correction).max(0.0));
    settle_after_slide(bar, estimate);
}

/// The slide worked out from the menu bar's height and where we asked macOS to put the buttons.
fn estimated_slide(bar: &NSWindow) -> f64 {
    menu_bar_height() + button_drop(bar) - HEADER_HEIGHT / 2.0
}

/// Once macOS's slide has finished, measures where the buttons really are on screen and moves
/// the header to match exactly. The difference from the estimate is kept as `CORRECTION`, so
/// the next reveal starts at the right place and needs no second move.
///
/// Why: the estimate relies on the menu bar's height and on macOS leaving the buttons where we
/// put them; on some Macs one of those is a few points off, which left the buttons visibly high.
fn settle_after_slide(bar: &NSWindow, estimate: f64) {
    /// Long enough for macOS's slide (about a quarter of a second) to finish.
    const SLIDE_SECONDS: f64 = 0.4;
    let bar_address = bar as *const NSWindow as usize;
    let block = RcBlock::new(move |_timer: NonNull<NSTimer>| {
        // SAFETY: as in `watch_bar`: the bar outlives the slide, and timers fire on the main thread.
        let bar = unsafe { &*(bar_address as *const NSWindow) };
        if !bar_is_in(bar) {
            return; // The bar already went away again.
        }
        let Some(actual) = measured_slide(bar) else { return };
        CORRECTION.with(|correction| correction.set(actual - estimate));
        report(actual.max(0.0));
    });
    // SAFETY: a one-shot timer on the main run loop; the block owns everything it uses.
    unsafe { NSTimer::scheduledTimerWithTimeInterval_repeats_block(SLIDE_SECONDS, false, &block) };
}

/// True when the bar has slid in: its top edge is at or below the screen's top edge.
fn bar_is_in(bar: &NSWindow) -> bool {
    let Some(screen) = bar.screen() else { return false };
    let screen_top = screen.frame().origin.y + screen.frame().size.height;
    bar.frame().origin.y + bar.frame().size.height <= screen_top + 0.5
}

/// The slide that puts the header's middle line exactly on the close button's middle, measured
/// on screen (points from the screen's top edge, minus the 22 pt to the header's middle).
fn measured_slide(bar: &NSWindow) -> Option<f64> {
    let close_address = CLOSE_BUTTON.with(Cell::get);
    if close_address == 0 {
        return None;
    }
    // SAFETY: the close button lives as long as the main window (the app's lifetime).
    let close = unsafe { &*(close_address as *const NSView) };
    let holder = super::parent_of(close)?;
    let screen = bar.screen()?;
    let in_bar = holder.convertRect_toView(close.frame(), None);
    let on_screen = bar.convertRectToScreen(in_bar);
    let screen_top = screen.frame().origin.y + screen.frame().size.height;
    let middle_from_top = screen_top - (on_screen.origin.y + on_screen.size.height / 2.0);
    Some(middle_from_top - HEADER_HEIGHT / 2.0)
}

/// How far below the bar's top the buttons' middle goes (points): the header's middle line
/// (22 pt), so they line up with it once the header has slid down by the menu bar's height.
/// If the bar is too short for that, as low as it allows without cutting the 14 pt buttons off.
///
/// Never resize macOS's bar or its title bar views to make room: in full screen AppKit lays
/// them out itself, and changing their frames sent it into endless re-layout (a crash).
/// Moving only the buttons is safe.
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

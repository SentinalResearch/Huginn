# ui_kit

Small display pieces used by more than one module, so each looks and behaves the same
everywhere.

## Why it exists

Model loading and streamed answers show progress in the Models screen and in the Mentor chat.
Rather than each module drawing its own bar, they share this one.

The concept art (a program writing itself, with four milestone rings) is shared by the Start
screen and the Setup check's arrival view, each with its own ring names.

Split panes are shared the same way: the Code screen lays out editor groups (files side by
side) and the terminal module lays out several shells with the same layout, dividers and drag.

## Public interface

From `src/modules/ui_kit` (index.ts):

| Name | What it does |
| --- | --- |
| `Icon` | Props: `name`. optional `className`. One of the app's icons, in the colour of the text around it. The drawings and the rules for adding one are in `iconArt.tsx`; don't draw icons inline. |
| `FileIcon` | Props: `name` (a file name). The icon for its type, blue for Python and grey for the rest; `fileIconFor.ts` picks it. |
| `HuginnMark` | The app's mark. No props; the caller's CSS sets the size (`.hmark`). |
| `TitleText` | Props: `text`. A title's words ending in the brand's blue full stop; goes inside an h1 or h2. |
| `ProgressBar` | Props: `value` (0 to 1, or `null` for an animated "end unknown" bar), optional `label`, optional `tone` (`clay` or `sage`). |
| `SplitView` | Draws a split layout: each pane in its rectangle and a draggable 1 px divider between neighbours. Props: `name` (the view's name, for drags), `layout`, `renderPane(id)`, `onResize(splitId, index, boundary, minShare)`, optional `dropTarget` (highlights where a drag would land), `paneClassName(id)`, `minPanePx` (default 160), `className`. Every pane is a direct child keyed by its id, so moving a pane never remounts it (a shell keeps running). |
| `splitLayout.ts` functions | The layout as plain data, all pure: `singleLeaf`, `splitLeaf(layout, target, newId, side)`, `removeLeaf`, `moveLeaf`, `resizeSplit`, `leafIds`, `hasLeaf`, `leafRects`, `layoutDividers`, `dropSideAt(x, y)`, `isLayoutNode` (checks a saved layout). Types `LayoutNode`, `DropSide` (`left`, `right`, `top`, `bottom`, `center`). |
| `useConceptArt(active, theme, names?)` | Runs the concept art on a `<canvas>` (returns its ref) while `active`, a still frame under reduced motion; `names` labels the four rings. Files: `conceptArt.ts` (the clock), `conceptArtScene.ts` (one cycle's layout, pure, tested), `conceptArtDraw.ts` (painting). A port of the `Art` script in docs/design/mentor-editor.html. |
| `createConceptArt(canvas, names?)`, `DEFAULT_MILESTONE_NAMES` | The art without React, and the Start screen's generic ring names. |
| `trackPaneDrag(press, view, handlers)` | Turns a press into a drag onto panes of a SplitView (after 4 px of movement, so a click stays a click). Reports `onHover(target)` for the highlight and `onDrop(target)`; optional `sidesFor(paneId)` limits where a drop may land. Uses pointer events, not HTML drag and drop, which is unreliable inside the Tauri window. |

## Depends on

React only. The concept art reads the design's colours from CSS variables on `<html>`. Styles are in `src/styles/app.css`: `.progress`, and `.splitview`, `.splitpane`,
`.splitdivider`, `.splitdrop` for split panes (`html.resizing-panes` and `html.dragging-pane`
while dragging).

## Data it owns

None.

## Example

```tsx
import { ProgressBar } from "../ui_kit";

<ProgressBar value={null} label="Loading qwen3.8-27b… 8 s" />
<ProgressBar value={0.4} label="Writing… 30 tokens/s" />
```

```tsx
import { SplitView, singleLeaf, splitLeaf, resizeSplit } from "../ui_kit";

const [layout, setLayout] = useState(splitLeaf(singleLeaf("a"), "a", "b", "right"));
<SplitView name="demo" layout={layout} renderPane={(id) => <p>pane {id}</p>}
  onResize={(split, index, at, min) => setLayout((now) => resizeSplit(now, split, index, at, min))} />
```

## Tests

`splitLayout.test.ts` shows every layout change; `fileIconFor.test.ts` which file gets which icon.

## Rules for adding here

Only display pieces with no feature logic and no Tauri calls. If a piece is used by one module
only, it belongs in that module.

# Design reference

`mentor-editor.html` is the **"Mentor editor, new design"** mockup. The app must behave like it,
and takes its page structure from it. How it looks (colours, type, panels, controls) follows
opencode; see "The opencode look" below. Open the mockup in a browser to see every screen (Start,
Plan, Code, Mentor, Terminal, Files, Project, Close) in light and dark.

When the mockup and the app differ in what they do, the mockup wins, unless the difference comes
from real data (the mockup shows sample content; the app shows the person's real project).

## The rules (from the top of the mockup's stylesheet)

The opencode look replaces the type, radius, colour and voice rows; grid and focus still hold.

| Rule | Value |
| --- | --- |
| Grid | 4 px base. Spacing only 4, 8, 12, 16, 24, 32, 48, 64. |
| Type | 12, 14, 16, 20, 28, 40 px. Line heights are multiples of 4. |
| Radius | 6 controls, 10 cards, 14 sheets, 999 pills. Inner radius = outer minus padding. |
| Colour | Warm paper, ink, one blue for action, one soft yellow to highlight words. |
| Voice | Serif (Source Serif 4) for big titles; sans (Inter) for everything you read, the mentor included; mono (JetBrains Mono) for code. |
| Focus | Only the code is on screen. Everything else comes when called. |

## Where it lives in the code

- `src/styles/design/`: every colour, font and shared piece, copied from the mockup.
- `src/styles/opencode/`: the look on top of it.
- `src/shell/`: the header (changes per screen) and the footer bar.
- `src/screens/<screen>/`: one folder per screen, each with its own stylesheet.
- Panels called up over the code (Files, Terminal, Mentor, Commit, Ticket, quick open) live in
  the module that owns their feature.

Copy class names and values from the mockup where you can, so the two stay easy to compare.

## The Map page

The Map page (Plan · Code · **Map** · Project) is not in `mentor-editor.html`. It comes from the
newer "Huginn: design directions" mockup (claude.ai artifact `RrKmj1Fd7kSDnSRLj3LLxt`, Map tab):
the diagram of the whole project, the picked function line by line with notes ("Concept 2"),
and its facts on the right. Its CSS is copied into `src/styles/design/14-map.css` (with the
few scoping changes listed at the top of that file). That mockup uses a violet brand colour;
the app keeps the blue of `mentor-editor.html`, so `src/styles/app.css` points the Map's
`--brand` tokens at `--accent`.

## The opencode look

`src/styles/opencode/` restyles the app after [opencode](https://github.com/anomalyco/opencode)'s
Mac app. opencode draws that app with its own Rust graphics engine and its web parts with
SolidJS, so its screens can't be used here. What came over, under its MIT licence
(`src/styles/opencode/LICENSE`):

| File | What it is |
| --- | --- |
| `01-palette.css` | opencode's colours and shadows, copied (commit 325012a1). Don't edit; copy again to update. |
| `02-tokens.css` | Points the mockup's variables (`--bg`, `--ink`, `--accent`…) at that palette. |
| `03-window.css` | Rounded panels with 8 px gaps on a deep background; header, dialogs and menus. |
| `04-controls.css` | Buttons, switches, tabs, fields, icons, lists, in opencode's sizes (28 px controls). |
| `05-pages.css` | Titles, conversations, cards and diffs on each page. |
| `modules/ui_kit/Icon.tsx`, `fileIcons/` | opencode's line icons and file-type icons. |

`src/main.tsx` loads the layer last, so it wins over the design files and the modules' own CSS
without editing them. Monaco and xterm.js can't read CSS variables, so their colours are repeated
in `editor/monacoSetup.ts` and `terminal/TerminalPanel.tsx`: change them together.

| Rule | Value |
| --- | --- |
| Type | Inter only, 13 px for controls, 14 px for conversations, 24 px for page titles; weight 440, or 530 for emphasis. |
| Radius | 4 chips, 6 controls, 10 panels, 12 dialogs. |
| Colour | Neutral greys, one blue for action, the soft yellow for highlighted words. |
| Edges | Half-pixel hairlines and small shadows (`--v2-elevation-*`), not 1 px borders. |

opencode's name and logo are its own and are not used.

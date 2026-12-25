# Design reference

`mentor-editor.html` is the **"Mentor editor, new design"** mockup. The app must behave like it,
and takes its page structure from it. How it looks (colours, type, panels, controls) follows
our website; see "The brand look" below. Open the mockup in a browser to see every screen (Start,
Plan, Code, Mentor, Terminal, Files, Project, Close) in light and dark.

When the mockup and the app differ in what they do, the mockup wins, unless the difference comes
from real data (the mockup shows sample content; the app shows the person's real project).

## The rules (from the top of the mockup's stylesheet)

The brand look replaces the type, radius, colour and voice rows; grid and focus still hold.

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
- `src/styles/brand/`: the look on top of it.
- `src/shell/`: the header (changes per screen).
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

## The brand look

`src/styles/brand/` gives the app the look of [sentinalresearch.com](https://sentinalresearch.com):
warm paper, near-black ink, one blue, bold tight Archivo titles with a blue full stop, small
JetBrains Mono labels, square corners, and thin rules instead of boxes and shadows.

| File | What it is |
| --- | --- |
| `01-tokens.css` | The mockup's variables (`--bg`, `--ink`, `--accent`…) with the website's values, light and dark. |
| `02-window.css` | The header, the panels, dialogs and menus. |
| `03-controls.css` | Buttons, fields, tabs, the file list, icons, labels. |
| `04-pages.css` | Titles, conversations and sections on each page. |

`src/main.tsx` loads the layer last, so it wins over the design files and the modules' own CSS
without editing them. Monaco and xterm.js can't read CSS variables, so their colours are repeated
in `editor/monacoSetup.ts` and `terminal/TerminalPanel.tsx`: change them together.

| Rule | Value |
| --- | --- |
| Type | Archivo: 13 px controls, 14 px conversations, 48 px page titles (700, tracking -0.055em). JetBrains Mono 11 px for labels and facts. |
| Corners | Square. Only message bubbles are rounded (10 px). |
| Colour | Ink on paper. Blue marks one thing at a time: the current page, the front tab, the full stop. |
| Mark | `HuginnMark` (ui_kit): the ink disc with the blue one behind it. |

### Room for the code

The code is the brightest surface on screen, and each bar has one job:

- The header holds what you reach for while coding: pages, the open file and function (opens
  search), Run and tests, the Mentor, Settings. A header without a footer was tried and got crowded.
- The footer (28 px) holds what you glance at: the Files and Terminal buttons, the branch and
  changed files (opens Commit), the current task, the cursor's place, Python and the mode.
- "Just the code" (⇧⌘B) closes every panel, and brings the same ones back.
- Panels touch, with one rule between them. Files is 220 px wide, the Mentor 360 px.
- Code lines are 1.6 times the font size.

### Icons

Our own set (`ui_kit/iconArt.tsx`), drawn like the rest of the page: straight thin lines, square
corners, and full circles taken from the mark. One line weight (1.25 px) and square ends, set in
`03-controls.css`.

- Icons are in the colour of the text around them. Blue is kept for a few things: the Mentor's
  disc, the part of a panel button whose panel is open, Python files, and "stop here" dots.
- File types use the same lines, not each language's logo.

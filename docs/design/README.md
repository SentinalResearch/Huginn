# Design reference

`mentor-editor.html` is the **"Mentor editor, new design"** mockup. The app must look and
behave exactly like it. Open it in a browser to see every screen (Start, Plan, Code, Mentor,
Terminal, Files, Project, Close) in light and dark.

When the mockup and the app differ, the mockup wins, unless the difference comes from real data
(the mockup shows sample content; the app shows the person's real project).

## The rules (from the top of the mockup's stylesheet)

| Rule | Value |
| --- | --- |
| Grid | 4 px base. Spacing only 4, 8, 12, 16, 24, 32, 48, 64. |
| Type | 12, 14, 16, 20, 28, 40 px. Line heights are multiples of 4. |
| Radius | 6 controls, 10 cards, 14 sheets, 999 pills. Inner radius = outer minus padding. |
| Colour | Warm paper, ink, one blue for action, one soft yellow to highlight words. |
| Voice | Serif (Source Serif 4) for big titles; sans (Inter) for everything you read, the mentor included; mono (JetBrains Mono) for code. |
| Focus | Only the code is on screen. Everything else comes when called. |

## Where it lives in the code

- `src/styles/tokens.css`: every colour, font and shared piece, copied from the mockup.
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

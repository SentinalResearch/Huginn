# Huginn brand

**Huginn** is named after Odin's raven of thought: it flies out, watches, and comes back with
what it learned, as the Mentor does with your code.

## The mark

The same mark as the Start screen's logo (`.logo` in docs/design/mentor-editor.html): an ink
rounded square holding a paper circle, with the one blue accent tucked behind it like a second
thought. Colours come from the design tokens: ink `#1c1b19`, paper `#f7f6f2`, blue `#2a44e0`.

| File | What |
| --- | --- |
| `huginn-icon-1024.png` | The app icon at 1024 px, on the macOS icon grid (artwork 824 px). |
| `draw_icon.py` | Draws it from the logo's CSS measurements (needs Pillow). |

## Remaking the app icons

```bash
python3 docs/brand/draw_icon.py docs/brand/huginn-icon-1024.png
npx tauri icon docs/brand/huginn-icon-1024.png -o src-tauri/icons
```

Then remove what macOS doesn't use (`android/`, `ios/`, `Square*.png`, `StoreLogo.png`).

The bundle identifier stays `com.sentinalresearch.learneditor` on purpose: macOS keys the Local
Network permission, saved settings and the session database to it, so changing it would reset
them for everyone.

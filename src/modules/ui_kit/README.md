# ui_kit

Small display pieces used by more than one module, so each looks and behaves the same
everywhere.

## Why it exists

Model loading and streamed answers show progress in the Models screen and in the Mentor chat.
Rather than each module drawing its own bar, they share this one.

## Public interface

From `src/modules/ui_kit` (index.ts):

| Name | What it does |
| --- | --- |
| `ProgressBar` | Props: `value` (0 to 1, or `null` for an animated "end unknown" bar), optional `label`, optional `tone` (`clay` or `sage`). |

## Depends on

React only. Styles are in `src/App.css` under `.progress`.

## Data it owns

None.

## Example

```tsx
import { ProgressBar } from "../ui_kit";

<ProgressBar value={null} label="Loading qwen3.8-27b… 8 s" />
<ProgressBar value={0.4} label="Writing… 30 tokens/s" />
```

## Rules for adding here

Only display pieces with no feature logic and no Tauri calls. If a piece is used by one module
only, it belongs in that module.

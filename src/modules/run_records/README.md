# run_records

What the terminal showed lately, as a short clean record the Mentor can read.

## Why it exists

The Mentor used to see only pytest and Ruff results. A learner who runs `python tracker.py` and
gets a traceback needs help with exactly that traceback. With **Include terminal** on (the
Mentor composer's toggle), each question now carries the newest terminal output too.

## What it does now (first part)

- `recentOutput(lines)`: the newest 40 lines, at most 3,000 characters, without trailing
  spaces or a blank tail. When older output was cut, the record starts with a note saying so.
- `joinWrappedRows(rows)`: joins screen rows the terminal wrapped, so a long error line is one
  line again.

The terminal module reads its own screen (`TerminalPanel.tsx`, the only xterm.js code) and
hands a reader up through `TerminalSheet`'s `onReader` prop. The Code screen keeps that reader
and gives the Mentor `getTerminalOutput()`, which runs the lines through `recentOutput`.

## Not built yet

The plan (AGENTS.md) is one record per run: the command, its exit code, trimmed output and the
code version it ran against. The terminal now knows when each command starts, ends and with what
exit code (zsh marks, see the terminal README), so this can be built on them. Today's record is
still what is on screen.

## Public interface

From `src/modules/run_records` (index.ts): `recentOutput`, `joinWrappedRows`,
`MAX_RECORD_LINES`, `MAX_RECORD_CHARS`.

## Depends on

Nothing. Pure functions.

## Data it owns

None. The text is read when a question is sent and goes only to the person's own Mentor model,
and only while **Include terminal** is on.

## Example

```ts
import { recentOutput } from "../run_records";

const forMentor = recentOutput(["$ python tracker.py", "KeyError: 'walk'", "$ "]);
// "$ python tracker.py\nKeyError: 'walk'\n$"
```

## Tests

`runRecords.test.ts`.

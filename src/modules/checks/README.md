# checks

Runs the project's tests (pytest) and linter (Ruff), and keeps the latest results for every
screen that shows them: the header's tests count, the Terminal panel's Tests and Problems tabs,
the Mentor, and the Project and Close pages.

## Status

Foundation placeholder: `useChecks` returns empty results. The real runs are being built.

## Public interface

| Name | What it does |
| --- | --- |
| `useChecks(root)` | Hook: `{ tests, problems, running, runTests(), refreshProblems() }`. |
| `TestRun`, `TestResult`, `Problem`, `ChecksState` | The result shapes (see `types.ts`). |

## Depends on

Nothing yet.

## Data it owns

The latest results, in memory.

# Plan: step through code

Status: stage 1 built (`src/modules/debugger/README.md`), with the crash pause of stage 2, because
debugpy gives no other sign that a program failed. debugpy (MIT, by Microsoft; VS Code uses it) was
approved for it. The buttons went into a bar of their own above the tabs: with words on them they
did not fit in the tab row. debugpy is kept per Python version in Huginn's own folder.

## Goal

A beginner can run a program one line at a time and see what every variable holds, without
knowing what a breakpoint is. When a program crashes, they see the values that made it crash.

## What the person sees

1. **Step through** (beside Run) starts the file and pauses on its first line. Nothing to set up.
2. The line about to run is highlighted. In the tab row, while stepping: **Next line**,
   **Into the function**, **Out**, **Run on**, **Stop**. The header stays as it is.
3. The Files panel shows **Values** while stepping: this function's variables, then the
   program's. A value that just changed gets the yellow highlight. Lists and dicts open on a click.
   Above them, where we are: `main.py › streak()`.
4. A click beside a line number sets a dot, "stop here". Run on goes to the next dot.
5. On a crash it stops on the line that failed, with the error's name and the values at that moment.
6. `print` and `input()` work in the Terminal as always, because the program runs there.

## Stages

Each is useful by itself, and gets its own pull request.

| Stage | What works at the end | Done when |
| --- | --- | --- |
| 1. Step | Step through, the five buttons, the highlighted line, Values | A program with a loop, a function and `input()` can be stepped from first to last line |
| 1b. Explain (built) | What each line does and just did, in plain words; what an error means; "Explain this" for the Mentor, moved here from stage 3 | A beginner can follow a loop and a `KeyError` by reading the bar |
| 2. Stop where it matters | Dots, Run on to the next dot, stepping into other files, dots saved per project | Run on pauses at each dot, in any file |
| 3. Tests | Step through a failing test from the Tests tab | A failing test can be followed to the line that breaks it |
| 4. Learn mode | Now and then, before a step: "What will `count` be?" Then the answer | Tried with real beginners first; dropped if it annoys |

## How it works

```
Monaco, Values ── useDebugger ── session.ts ── api.ts ══ Tauri ══ debugger.rs ── TCP 127.0.0.1 ── debugpy ── the program, in our Terminal
```

- The Terminal runs `python -m debugpy --listen 127.0.0.1:<port> --wait-for-client habits.py`, with
  the project's own Python. In plain sight, like Run.
- `debugger.rs` connects to that port and passes whole messages on, unread. debugpy's messages
  (Debug Adapter Protocol) are framed exactly like the language server's, so
  `message_framing.rs` serves both.
- `session.ts` speaks the protocol: about ten requests. No new npm package.
- debugpy is found like basedpyright: the project's environment, then Huginn's tools environment.
  If missing, the button offers to install it, on a click.

## Tried on 2026-12-24 (Linux, Python 3.13, debugpy 1.8.23)

- Ready to step 0.7 s after starting. The slowest step, with its variables read, took 0.18 s.
- `input()` worked while the debugger was attached.
- An uncaught `IndexError` stopped on the right line.
- debugpy started a program from another environment that doesn't have it installed, so the
  project's own environment can stay untouched.
- It takes 17 MB on disk; the Mac download is 2.5 MB.

## Risks

| Risk | Answer |
| --- | --- |
| Python versions other than the one tried, and conda | 3.10 to 3.14 tested on Linux; conda and the Mac still to try |
| A crash's traceback also shows debugpy's own lines | Their file names are grey in the Terminal, as library code already is. Leaving them out is a job for stage 2 |
| Another program on the Mac could connect to the port | This Mac only, a random free port, and one connection, which Huginn takes at once |
| A huge list or DataFrame makes Values slow | Ask for the first 100 items; the rest on a click |
| Values can hold private data | With a cloud Mentor, "Explain this" only writes the question; the person reads and sends it |
| Editing the file while stepping puts lines out of step | Say "Changed since this run" and offer to start again |

## Left out on purpose

Conditional stops, watch expressions, changing values, threads, and attaching to a running
program. Beginners don't need them, and each adds a control to the screen.

# project_space

A project's plan: milestones, tasks (tickets), layout, notes and what was learned. The spine
every screen hangs off.

## Why it exists

The design doc says "the plan is the spine": Kickoff makes it, Build works through it, and the
project manager measures progress against it. This module owns its shape and where it is saved.

## Data it owns

Two files in the project folder, versioned with the code:

- `project.plan.json`: the plan as the app reads it (`Plan` in `plan.ts`).
- `PLAN.md`: the same plan as Markdown for people, rewritten on every save.

## Public interface

From `src/modules/project_space` (index.ts):

| Name | What it does |
| --- | --- |
| `Plan`, `Milestone`, `Task` | The plan's shape. |
| `emptyPlan(idea, now)` | A new plan for an idea. |
| `milestoneProgress(m)`, `currentMilestoneIndex(plan)`, `nextTask(plan)` | Where the project stands. |
| `planToMarkdown(plan)`, `parsePlan(json)` | Convert to and from saved text. |
| `loadPlan(root)`, `savePlan(root, plan)` | Read and write the two files. |

## Depends on

The `read_file` and `write_file` Tauri commands (files module's Rust half). No other module.

## Example

```ts
import { loadPlan, nextTask } from "../project_space";

const plan = await loadPlan("/Users/me/Projects/habit-tracker");
const next = plan && nextTask(plan); // "Save a habit check-in"
```

## Tests

`plan.test.ts`.

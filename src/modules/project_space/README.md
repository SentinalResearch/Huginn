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
| `PlanChange`, `applyPlanChange(latest, change)` | A change is a whole plan or a function of the latest plan; App applies it. Screens use the function form after any wait, so edits made meanwhile are kept. |
| `milestoneProgress(m)`, `currentMilestoneIndex(plan)`, `nextTask(plan)` | Where the project stands. |
| `planToMarkdown(plan)`, `parsePlan(json)` | Convert to and from saved text. |
| `loadPlan(root)`, `savePlan(root, plan)` | Read and write the two files. Saves of one project run one after another, so `PLAN.md` always matches the JSON. `loadPlan` gives null when there is no plan file, and throws `PlanUnreadableError` when there is one it can't read: a damaged plan must never look like "no plan yet", or the next save would replace it. |
| `setBrokenPlanAside(root, now)` | Renames an unreadable plan file to `project.plan.broken-<date>.json`, so planning can start again without losing it. App.tsx does this when opening a project, and tells the person. |
| `parsePlanReply(text, revising?)` | Reads the Planner's JSON reply into a `PlanDraft`, even with prose, fences, thinking tags or trailing commas around it. Null if nothing usable. With `revising`, a reply that only renames the plan or removes something is usable too. |
| `extractJsonObject(text)` | Finds and parses the first JSON object in a model reply, repairing trailing commas and missing closing brackets. |
| `planForRevision(plan, withDetails)`, `planSummary(plan)` | The current plan as text for the Planner: lines with ids, to point at when revising, or one line per milestone (for the chat prompt). |
| `mergeDraft(previous, draft, context)` | Builds a `Plan` from a draft, keeping ids, task statuses, ticked steps, notes and history of the plan so far. Milestones and tasks match by id first (the model copies them back), then by name or title. What a revision leaves out stays; only what it lists in `remove` goes, and finished tasks never do. |
| `rebaseDraft(draft, base, latest)`, `hasUnsavedChanges(draft, base)` | Keeps an unsaved plan revision when the saved plan changed elsewhere meanwhile: a three-way merge that keeps the revision's shape and takes the latest task progress, new tasks, notes and learned (`planRebase.ts`). |
| `layoutLines(rootName, paths)` | Draws planned paths as the tree in `layout` ("├ main.py"). |
| `plannedFiles(plan)`, `fileBrief(plan, path)`, `fileHeader(path, brief)`, `languageOf(path)`, `stripCodeFence(reply)` | What new files start with when the person starts coding. |

## The plan's shape

`project.plan.json` (`Plan` in `plan.ts`):

```jsonc
{
  "version": 2,
  "title": "A habit tracker for the command line",
  "idea": "the person's first message",
  "milestones": [
    {
      "id": "M-1",
      "name": "Add and list habits",
      "learn": "Functions and lists",
      "learnMarks": ["lists"],          // optional: words drawn with <mark>
      "files": ["main.py", "habits.py"],
      "tasks": [
        { "id": "T-1", "title": "Add a habit", "what": "…", "doneWhen": ["…"], "steps": ["…"],
          "files": ["habits.py"], "learn": ["lists"], "status": "doing" }   // todo | doing | review | done
      ],
      "doneAt": "2026-11-28T…"          // optional
    }
  ],
  "layout": ["habit-tracker/", "├ main.py", "└ tests/", "  └ test_habits.py"],
  "layoutFiles": ["main.py", "tests/test_habits.py"],   // optional: the same files as plain paths
  "sessions": 6,                                         // optional: about how many one-hour sessions
  "suggestions": ["Make streaks optional"],              // optional: chips on the Plan screen
  "notes": "", "learned": [], "backlog": [],
  "mode": "build", "starterFiles": false,                // "build" or "learn" (plans before v2 had learningMode)
  "createdAt": "2026-11-28T…"
}
```

`mode` is how the AI works with the person on this project (`ProjectMode`, `isLearning`):
**build** (the default) answers directly from their code, offers Apply and whole-line
suggestions, and ticks a task done when its named tests start passing; **learn** guides step
by step and leaves ticking to the person. Plans saved before version 2 had `learningMode`
(true/false) instead; `parsePlan` turns it into `mode`.

Ids are "M-n" for milestones and "T-n" for tasks, numbered across the whole plan and kept
through revisions. A new plan starts with the first task of milestone 1 as "doing".

The Planner writes a smaller shape (`PlanDraft` in `planDraft.ts`; prompt in
`src/modules/prompts/planning.ts`): `title`, `sessions`, `milestones[]` with `name`, `learn`
(key words in `**stars**`), `files` and `tasks[]`, plus `layout` (plain paths) and `suggestions`.
That is the whole plan only the first time. A revision holds just what changes: existing items by
`id` with the changed fields, new items in full, and `remove` (ids, names or file paths to drop).
Everything left out stays.
When revising, the current plan goes along as plain lines with ids, with finished tasks marked, so
the model can point at what changes; an id the old plan never had is
ignored. Each task's first "Done when" line names a pytest test ("test_add_habit: …") so a
passing test can tick it on the Project page.

## Depends on

The `read_file`, `write_file`, `list_dir` and `rename_path` Tauri commands (files module's Rust half), in `api.ts` only.
No other module.

## Example

```ts
import { loadPlan, nextTask } from "../project_space";

const plan = await loadPlan("/Users/me/Projects/habit-tracker");
const next = plan && nextTask(plan); // "Save a habit check-in"
```

Reading a planner reply and revising a plan:

```ts
import { mergeDraft, parsePlanReply } from "../project_space";

const draft = parsePlanReply(reply.text); // null if the model wrote nothing usable
if (draft) plan = mergeDraft(plan, draft, { idea, rootName: "habit-tracker", now: new Date() });
```

## Tests

`api.test.ts` (with the Tauri commands faked), `plan.test.ts`, `planDraft.test.ts`, `modelJson.test.ts`, `planMerge.test.ts` (also covers `layoutTree.ts`), `planRebase.test.ts`,
`starterFiles.test.ts`.

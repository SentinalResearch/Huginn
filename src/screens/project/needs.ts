/**
 * Project screen: the "Needs you" list, built from the checks, git and the plan.
 *
 * Each item is something only the person can settle: failing tests, work not committed, Ruff
 * problems, and tasks the mentor added (tagged, e.g. "mentor found this"). Pure; used by
 * NeedsYou.tsx and tested in needs.test.ts.
 */
import type { Problem, TestRun } from "../../modules/checks";
import type { Plan } from "../../modules/project_space";
import type { CodeRequest } from "../types";
import { count } from "./projectText";

/**
 * What pressing an item's link does: show something on the Code screen (the first failing
 * test, the Commit page, the first problem's line; see CodeRequest), or open a ticket here.
 */
export type NeedAction = { kind: "code"; request: CodeRequest } | { kind: "ticket"; taskId: string };

/** One "Needs you" item. */
export interface NeedItem {
  /** Dot colour: "err" red, "warn" amber, "" grey (the mockup's `.nd` classes). */
  tone: "err" | "warn" | "";
  title: string;
  /** Small mono line under the title. */
  detail: string;
  /** The link's text, e.g. "Open". */
  link: string;
  action: NeedAction;
}

/** Uncommitted work, as the git module reports it (summed over files). */
export interface ChangeSummary {
  files: number;
  added: number;
  removed: number;
}

/** At most this many tasks from the mentor are listed, so the list stays short. */
const MAX_TAGGED_TASKS = 3;

/** The failing-tests item, or null when nothing fails. */
function failingItem(tests: TestRun | null): NeedItem | null {
  if (!tests || tests.failed === 0) return null;
  const failing = tests.tests.filter((t) => !t.passed);
  const names = failing.map((t) => t.name);
  const title = `${count(tests.failed, "test")} ${tests.failed === 1 ? "fails" : "fail"}`;
  // "Open" goes to the first failing test; if the run named none, to the Tests tab.
  const first = failing[0];
  const request: CodeRequest = first ? { kind: "test", file: first.file, name: first.name } : { kind: "tests" };
  return { tone: "err", title, detail: names.slice(0, 2).join(", "), link: "Open", action: { kind: "code", request } };
}

/** The uncommitted-changes item, or null when everything is committed. */
function changesItem(changes: ChangeSummary | null): NeedItem | null {
  if (!changes || changes.files === 0) return null;
  const title = `${count(changes.files, "change")} not committed`;
  return { tone: "warn", title, detail: `+${changes.added} −${changes.removed}`, link: "Commit…", action: { kind: "code", request: { kind: "commit" } } };
}

/** The Ruff item, or null when there are no errors or warnings (hints are left out). */
function problemsItem(problems: Problem[]): NeedItem | null {
  const serious = problems.filter((p) => p.severity !== "hint");
  if (serious.length === 0) return null;
  const first = serious[0];
  const title = serious.length === 1 ? first.message : `${count(serious.length, "problem")} in the code`;
  const request: CodeRequest = { kind: "file", path: first.file, line: first.line };
  return { tone: "", title, detail: `${first.file}:${first.line}`, link: "See", action: { kind: "code", request } };
}

/** Open tasks the mentor added, which the person has not looked at yet. */
function taggedItems(plan: Plan | null): NeedItem[] {
  if (!plan) return [];
  const tagged = plan.milestones.flatMap((m) => m.tasks).filter((t) => t.tag && t.status !== "done");
  return tagged.slice(0, MAX_TAGGED_TASKS).map((task) => ({
    tone: "",
    title: task.title,
    detail: task.tag ?? "",
    link: "Open",
    action: { kind: "ticket", taskId: task.id },
  }));
}

/** Everything that needs the person, most urgent first. Empty when nothing does. */
export function needsYou(tests: TestRun | null, changes: ChangeSummary | null, problems: Problem[], plan: Plan | null): NeedItem[] {
  const items = [failingItem(tests), changesItem(changes), problemsItem(problems), ...taggedItems(plan)];
  return items.filter((item): item is NeedItem => item !== null);
}

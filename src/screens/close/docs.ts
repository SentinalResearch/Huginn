/**
 * Close screen: the project's docs (README, how it works, changelog, learning journal) and the
 * prompt that asks the Mentor to draft a missing one. Pure; tested in docs.test.ts.
 *
 * The Close screen only ever drafts a doc that does not exist yet; it never replaces a file the
 * person has (see CloseScreen's `draftDoc`, which checks the disk again right before writing).
 */
import type { ChatMessage } from "../../modules/model_settings";
import type { Plan } from "../../modules/project_space";
import { builtList } from "./closeData";
import { CodeFile, codeBlock } from "./wrapUp";

/** One doc the wrap-up looks for. */
export interface DocSpec {
  /** Path relative to the project folder. */
  path: string;
  /** Name shown in the list (the path, unless it reads better as words). */
  title: string;
  /** What it holds, shown under the name. */
  about: string;
  /** What to ask the model for when drafting it. */
  ask: string;
}

/** The four docs of the mockup's `.docs` list. */
export const DOCS: DocSpec[] = [
  { path: "README.md", title: "README.md", about: "How to install, run and test it", ask: "a README: what the program does, how to install and run it, and how to run the tests" },
  { path: "docs/how-it-works.md", title: "docs/how-it-works.md", about: "How the code fits together", ask: "a short explanation of how the code works: the main files, the main functions, and how data flows between them" },
  { path: "CHANGELOG.md", title: "CHANGELOG.md", about: "What changed, milestone by milestone", ask: "a changelog with one section per finished milestone, listing its finished tasks" },
  {
    path: "docs/learning-journal.md",
    title: "Learning journal",
    about: "What you learned and what clicked",
    ask: "a learning journal in the student's voice: per milestone, the concepts learned and one sentence on what clicked. Keep it honest and modest",
  },
];

/** The messages asking the Mentor to draft `doc` for this project, as plain Markdown, with at most `maxCodeTokens` of code. */
export function docPrompt(doc: DocSpec, plan: Plan, files: CodeFile[], maxCodeTokens?: number): ChatMessage[] {
  const milestones = plan.milestones.map((m, i) => `${i + 1}. ${m.name}${m.doneAt ? " (done)" : ""}: ${m.tasks.map((t) => t.title).join("; ")}`);
  const system =
    `You write ${doc.ask}. Answer with the Markdown file only, no code fence around it, no notes before or after. ` +
    "Write plainly for a beginner. Describe only what the code and plan below really contain.";
  const user = [
    `Project: ${plan.title || "a Python project"}`,
    `Idea: ${plan.idea}`,
    `Milestones:\n${milestones.join("\n")}`,
    `Finished: ${builtList(plan).join("; ") || "nothing yet"}`,
    `Concepts learned: ${plan.learned.join(", ") || "none recorded"}`,
    `Code:${codeBlock(files, maxCodeTokens)}`,
  ].join("\n\n");
  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

/**
 * Close screen: "Export report", the wrap-up page as a Markdown file (REPORT.md in the project).
 * Pure; tested in report.test.ts. CloseScreen writes the text with the files module.
 */
import type { Plan } from "../../modules/project_space";
import { CheckLine, Stat, builtList, shortDay, skills } from "./closeData";
import type { WrapUp } from "./wrapUp";

/** Where the report is saved, relative to the project folder. */
export const REPORT_FILE = "REPORT.md";

/** Everything the report is written from. */
export interface ReportInputs {
  projectName: string;
  plan: Plan;
  checks: CheckLine[];
  stats: Stat[];
  /** The mentor's wrap-up, or null when it is not ready. */
  wrapUp: WrapUp | null;
  today: Date;
}

/** The report as Markdown. */
export function reportMarkdown({ projectName, plan, checks, stats, wrapUp, today }: ReportInputs): string {
  const lines = [`# ${projectName}: project report`, "", `${plan.title || plan.idea}`, "", `Written ${shortDay(today.toISOString())}.`, ""];
  lines.push("## Final checks", "", ...checks.map((c) => `- [${c.ok ? "x" : " "}] ${c.label} (${c.detail})`), "");
  lines.push("## In numbers", "", ...stats.map((s) => `- ${s.value} ${s.label}`), "");
  lines.push("## Journey", "");
  plan.milestones.forEach((m, i) => lines.push(`${i + 1}. ${m.name}${m.doneAt ? `, done ${shortDay(m.doneAt)}` : ", not done"}`));
  lines.push("", "## What you built", "", ...listOrNone(builtList(plan)), "");
  lines.push("## What you learned", "", ...listOrNone(skills(plan).map((s) => `${s.concept} (${Math.round(s.now * 100)}% of its tasks done)`)), "");
  if (wrapUp) {
    lines.push("## The mentor's review", "", `Verdict: ${wrapUp.verdict}.`, "", ...wrapUp.reasons.map((r) => `- ${r}`), "");
    if (wrapUp.brief) lines.push(wrapUp.brief.replace(/==(.+?)==/g, "**$1**"), "");
  }
  return lines.join("\n");
}

/** A Markdown list, or one line saying it is empty. */
function listOrNone(items: string[]): string[] {
  return items.length ? items.map((item) => `- ${item}`) : ["Nothing yet."];
}

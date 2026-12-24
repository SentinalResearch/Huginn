/**
 * Screen: Close. The wrap-up: final checks on the left; on the right "You built <project>.",
 * the mentor's brief, the numbers, a report of the journey, the docs, shipping and what's next.
 *
 * Matches the mockup's `#v-close` (docs/design/mentor-editor.html): `.pj.cl` with `.pjl`
 * (CloseRail.tsx) and `.pjc` (CloseTop, CloseReport, CloseSections). All of it is real data:
 * the plan, the `checks` prop (tests run when the page opens if there is no recent run), the
 * code and git (useCloseFacts.ts), and one review by the Mentor model (useWrapUp.ts).
 *
 * Side effects: may run the tests; "Export report" writes REPORT.md into the project; "Draft"
 * writes a missing doc (never replacing an existing file); "Close project" calls `onCloseProject`.
 */
import { useEffect, useRef, useState } from "react";
import { readFile, writeFile } from "../../modules/files";
import { chat } from "../../modules/model_settings";
import { Plan, stripCodeFence } from "../../modules/project_space";
import type { CloseScreenProps } from "../types";
import { builtList, count, finalChecks, finishedOn, leadParts, skills, stats } from "./closeData";
import { CloseRail } from "./CloseRail";
import { CloseStats, ReportSection } from "./CloseReport";
import { DocState, DocsSection, NextSection, ShipSection } from "./CloseSections";
import { CloseTop } from "./CloseTop";
import { DOCS, DocSpec, docPrompt } from "./docs";
import { REPORT_FILE, reportMarkdown } from "./report";
import { useCloseFacts } from "./useCloseFacts";
import { reviewState, useWrapUp } from "./useWrapUp";
import { codeRoom, wrapUpFacts } from "./wrapUp";
import "./close.css";
import { TitleText } from "../../modules/ui_kit";

/** A test run younger than this counts as recent; an older one is run again when the page opens. */
const RECENT_TESTS_MS = 10 * 60 * 1000;

/** The Close screen. Props: see CloseScreenProps in ../types.ts. */
export function CloseScreen(props: CloseScreenProps) {
  const { active, project, plan } = props;
  if (!project || !plan) return <EmptyClose active={active} onPlan={() => props.navigate(project ? "plan" : "start")} />;
  return <WrapUpPage {...props} plan={plan} root={project.root} name={project.name} />;
}

/** The page for an open project with a plan. */
function WrapUpPage({ active, plan, root, name, models, checks, navigate, openInCode, onCloseProject }: CloseScreenProps & { plan: Plan; root: string; name: string }) {
  const facts = useCloseFacts(root, active);
  const visit = useVisits(active);
  const [drafting, setDrafting] = useState<Record<string, DocState>>({});
  const [exportNote, setExportNote] = useState("");
  const replaceArmed = useRef(false);

  // Run the tests when the page opens, unless a recent run exists (they run the person's code).
  useEffect(() => {
    const stale = !checks.tests || Date.now() - checks.tests.ranAt > RECENT_TESTS_MS;
    if (active && stale && !checks.running) checks.runTests().catch(() => undefined);
    // Once per visit (`visit` grows only when the page is shown); re-running on every change
    // of `checks` would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visit]);

  // The review waits for the tests to finish, so it sees their result.
  const factsText = facts.code && !checks.running ? wrapUpFacts(plan, checks.tests, checks.problems, facts.uncommitted) : null;
  const wrapUp = useWrapUp(models, factsText, facts.code, active);
  const lines = finalChecks({
    plan,
    tests: checks.tests,
    testsRunning: checks.running,
    problems: checks.problems,
    problemsNote: checks.problemsNote,
    uncommitted: facts.uncommitted,
    branch: facts.branch,
    review: reviewState(wrapUp),
  });
  const numbers = stats(plan, checks.tests, facts.pythonLines, facts.work);
  const allPassed = lines.every((line) => line.ok);
  const done = finishedOn(plan);

  /** Writes REPORT.md; asks once before replacing one that is already there. */
  async function exportReport() {
    if (facts.files?.has(REPORT_FILE) && !replaceArmed.current) {
      replaceArmed.current = true;
      return setExportNote(`${REPORT_FILE} is already in the project. Press Export report again to replace it.`);
    }
    replaceArmed.current = false;
    const text = reportMarkdown({ projectName: name, plan, checks: lines, stats: numbers, wrapUp: wrapUp.state === "done" ? wrapUp.wrapUp : null, today: new Date() });
    try {
      await writeFile(`${root}/${REPORT_FILE}`, text);
      setExportNote(`Saved to ${root}/${REPORT_FILE}`);
      facts.refresh();
    } catch (error) {
      setExportNote(`Could not save the report: ${String(error)}`);
    }
  }

  /** Asks the Mentor to draft a missing doc and saves it. Checks the disk first: never replaces a file. */
  async function draftDoc(doc: DocSpec) {
    const call = models.choiceFor("mentor");
    const path = `${root}/${doc.path}`;
    const mark = (state: DocState) => setDrafting((d) => ({ ...d, [doc.path]: state }));
    if (!call) return setExportNote("Choose a Mentor model in Settings (⌘,) to draft docs.");
    const exists = await readFile(path).then(() => true, () => false);
    if (exists) return facts.refresh();
    mark("drafting");
    try {
      const messages = docPrompt(doc, plan, facts.code ?? [], codeRoom(call, docPrompt(doc, plan, [])));
      const reply = await chat(call.endpoint, call.model, messages, call.options);
      const text = stripCodeFence(reply.text);
      if (!text) throw new Error("empty draft");
      await writeFile(path, text);
      setDrafting(({ [doc.path]: _finished, ...rest }) => rest);
      facts.refresh();
    } catch {
      mark("failed");
    }
  }

  const docStates: Record<string, DocState> = {};
  for (const doc of DOCS) {
    const onDisk = facts.files ? (facts.files.has(doc.path) ? "exists" : "missing") : undefined;
    const state = drafting[doc.path] ?? onDisk;
    if (state) docStates[doc.path] = state;
  }
  const tests = checks.tests;

  return (
    <section className={`view${active ? " on" : ""}`} id="v-close" aria-hidden={!active}>
      <div className="pj cl" key={visit}>
        <CloseRail checks={lines} visit={visit} />
        <main className="pjc">
          <CloseTop
            overline={done && lines[0].ok ? `${name} · finished ${done}` : `${name} · final review`}
            headline={lines[0].ok ? `You built ${name}.` : `Almost there with ${name}.`}
            lead={leadParts(plan)}
            allPassed={allPassed}
            wrapUp={wrapUp}
            exportNote={exportNote}
            onClose={onCloseProject}
            onExport={exportReport}
            onKeepWorking={() => navigate("code")}
          />
          <CloseStats stats={numbers} />
          <ReportSection
            plan={plan}
            built={builtList(plan)}
            testsLine={tests && tests.failed === 0 && tests.passed > 0 ? `${count(tests.passed, "test")} ${tests.passed === 1 ? "passes" : "pass"}` : ""}
            skills={skills(plan)}
          />
          <DocsSection docs={DOCS} states={docStates} onOpen={(doc) => openInCode({ kind: "file", path: doc.path })} onDraft={draftDoc} />
          <ShipSection />
          <NextSection wrapUp={wrapUp} onPlan={() => navigate("plan")} />
        </main>
      </div>
    </section>
  );
}

/** Counts how often the page has been shown, so its entrance and ticks play on each visit. */
function useVisits(active: boolean): number {
  const [visit, setVisit] = useState(0);
  useEffect(() => {
    if (active) setVisit((n) => n + 1);
  }, [active]);
  return visit;
}

/** The calm page before there is a project with a plan. */
function EmptyClose({ active, onPlan }: { active: boolean; onPlan: () => void }) {
  return (
    <section className={`view${active ? " on" : ""}`} id="v-close" aria-hidden={!active}>
      <div className="cl-empty">
        <p className="over rise">Wrap-up</p>
        <h1 className="rise" style={{ "--i": 1 } as React.CSSProperties}><TitleText text="Nothing to wrap up yet" /></h1>
        <p className="lead rise" style={{ "--i": 2 } as React.CSSProperties}>When a project's milestones are done, this page checks it, writes its report and helps you ship it.</p>
        <div className="rise" style={{ "--i": 3 } as React.CSSProperties}>
          <button className="btn pri" onClick={onPlan}>Plan a project →</button>
        </div>
      </div>
    </section>
  );
}

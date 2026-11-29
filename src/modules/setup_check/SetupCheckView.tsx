/**
 * `setup_check` module: the Setup check screen. It shows by itself on the first launch, and
 * Settings ▸ Setup check opens it again at any time.
 *
 * One row per thing a learner needs, each green, or amber/red with one plain sentence and one
 * Fix button: Python found; the project's environment; pytest in it; Ruff; basedpyright; model
 * server reachable; a Completions model chosen; a Mentor model chosen. A Fix that installs shows
 * its exact command under the sentence and runs it only on the click. Below the rows, "Get
 * models" (ModelSetup.tsx) downloads and chooses models through Ollama.
 *
 * Drawn like the Settings page (src/shell/settings.css: `.setp`, `.sets`, `.setrow`) in the
 * mockup's language; the status dot and the command line are app-only styles in
 * src/styles/app.css. Used by App.tsx as the "setup" screen.
 */
import { useState } from "react";
import { ProgressBar } from "../ui_kit";
import type { ModelSettingsHandle } from "../model_settings";
import { openDownloadPage } from "./api";
import { ModelSetup } from "./ModelSetup";
import { MENTOR_CHOICES, ModelChoice, recommendedMentor } from "./modelChoices";
import { RowFix, SetupRow, allReady, modelRows, toolRows } from "./rows";
import { FixState, SetupCheckHandle, useSetupCheck } from "./useSetupCheck";

/** Props for SetupCheckView. */
export interface SetupCheckViewProps {
  /** The open project's folder, or null: the project rows then wait for one. */
  projectRoot: string | null;
  /** The model settings (App.tsx holds them). */
  models: ModelSettingsHandle;
  /** True while this screen shows. */
  active: boolean;
  /** Leaves the Setup check (to the screen it was opened from). */
  onDone: () => void;
}

/** The Setup check screen. */
export function SetupCheckView({ projectRoot, models, active, onDone }: SetupCheckViewProps) {
  const check = useSetupCheck(projectRoot, active);
  const memory = check.tools?.memoryBytes ?? null;
  // The chosen Mentor size; starts at the biggest that fits once the memory is known.
  const [mentor, setMentor] = useState<ModelChoice | null>(null);
  const rows = [...toolRows(check.tools), ...modelRows(models)];
  const ready = allReady(rows);
  return (
    <div className="setp set-top set-bottom">
      <p className="over">Setup check</p>
      <h1>{ready ? "Everything is ready." : "A few things to set up."}</h1>
      <p className="lead">Huginn uses your own Python and local models. Each row says what it found; a Fix shows its exact command and runs only when you click it.</p>
      <section className="sets">
        <p className="over">This Mac and the project</p>
        {rows.map((row) => (
          <RowView key={row.id} row={row} check={check} />
        ))}
        <p className="set-about">
          {projectRoot ? "Checked for the open project." : "Open or create a project to check its environment, pytest and basedpyright."}{" "}
          <button className="btn set-sm" disabled={check.checking} onClick={check.refresh}>{check.checking ? "Checking…" : "Check again"}</button>
        </p>
      </section>
      <ModelSetup handle={models} active={active} memoryBytes={memory} mentor={mentor ?? (check.tools ? recommendedMentor(memory) : MENTOR_CHOICES[0])} onMentor={setMentor} />
      <div className="set-done">
        <span className="kb">Settings ▸ Setup check opens this again</span>
        <button className="btn pri" onClick={onDone}>{ready ? "Start" : "Continue anyway"}</button>
      </div>
    </div>
  );
}

/** One row: a coloured dot, the title and sentence, the Fix's command, and the Fix button. */
function RowView({ row, check }: { row: SetupRow; check: SetupCheckHandle }) {
  const command = row.fix?.kind === "install" ? row.fix.command : null;
  return (
    <div className="setrow setup-row">
      <i className={`setup-dot ${row.state}`} aria-label={row.state === "ok" ? "Ready" : row.state === "warn" ? "Needs a look" : "Missing"} />
      <div className="grow">
        <b>{row.title}</b>
        <small>{row.detail}</small>
        {command && <code className="setup-cmd">{command}</code>}
        <FixProgress row={row} fix={check.fix} />
      </div>
      {row.fix && <FixButton fix={row.fix} check={check} />}
    </div>
  );
}

/** The one Fix button of a row. Install Fixes run through the hook; others open a page or scroll. */
function FixButton({ fix, check }: { fix: RowFix; check: SetupCheckHandle }) {
  if (fix.kind === "page") return <button className="btn set-sm" onClick={() => void openDownloadPage(fix.page)}>{fix.label}</button>;
  if (fix.kind === "models") {
    return <button className="btn set-sm" onClick={() => document.getElementById("setup-models")?.scrollIntoView({ behavior: "smooth" })}>{fix.label}</button>;
  }
  const busy = check.fix.state === "running";
  return (
    <button className="btn pri set-sm" disabled={busy} title={fix.command} onClick={() => check.runFix(fix.action, fix.command)}>
      Fix
    </button>
  );
}

/** Under the row whose Fix ran last: a bar while it runs, then its outcome (pip's words on failure). */
function FixProgress({ row, fix }: { row: SetupRow; fix: FixState }) {
  const action = row.fix?.kind === "install" ? row.fix.action : null;
  if (fix.state === "idle" || fix.action !== action) return null;
  if (fix.state === "running") return <ProgressBar value={null} label={`Running ${fix.command}…`} />;
  if (fix.state === "failed") return <small className="errc">{fix.error}</small>;
  if (fix.result.ok) return null; // The row turns green after the check that follows.
  return <pre className="setup-out">{fix.result.output}</pre>;
}

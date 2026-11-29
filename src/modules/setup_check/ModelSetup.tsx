/**
 * `setup_check` module: the "Models" part of the Setup check: find a model server on this Mac,
 * and with Ollama, download and choose models without leaving the app.
 *
 * - Neither Ollama nor LM Studio answers: a "Get Ollama" button (opens ollama.com/download)
 *   and "Check again".
 * - LM Studio only: a sentence saying where to pick its models (LM Studio downloads its own).
 * - Ollama: two or three Mentor sizes for this Mac's memory, and "Get models", which downloads
 *   the Completions model and the chosen Mentor model with a progress bar each, chooses them
 *   for their roles, and runs the speed test. Nothing downloads before that click.
 * Drawn with the Settings page's classes (`.sets`, `.setrow`, `.envs`, `.btn`) and ui_kit's
 * ProgressBar. Used by SetupCheckView.tsx.
 */
import { ProgressBar } from "../ui_kit";
import { ModelSettingsHandle, formatMillis, formatSize, pullFraction, pullLabel } from "../model_settings";
import { openDownloadPage } from "./api";
import { endpointFor, LOCAL_SERVERS } from "./localServers";
import { COMPLETION_MODEL, MENTOR_CHOICES, ModelChoice, fits, formatMemory } from "./modelChoices";
import { ModelStep, useGetModels } from "./useGetModels";
import { useLocalServers } from "./useLocalServers";

/** Props for ModelSetup. */
export interface ModelSetupProps {
  handle: ModelSettingsHandle;
  /** True while the Setup check shows; the servers are looked for then. */
  active: boolean;
  /** This Mac's memory in bytes (null: unknown), to offer Mentor models that fit. */
  memoryBytes: number | null;
  /** The chosen Mentor size, held by the screen so it survives re-renders. */
  mentor: ModelChoice;
  onMentor: (choice: ModelChoice) => void;
}

/** The Models section of the Setup check. */
export function ModelSetup({ handle, active, memoryBytes, mentor, onMentor }: ModelSetupProps) {
  const { found, lookAgain } = useLocalServers(handle, active);
  const getModels = useGetModels(handle);
  const ollama = endpointFor(handle.settings, LOCAL_SERVERS.ollama);
  return (
    <section className="sets" id="setup-models">
      <p className="over">Get models</p>
      {found === null && <p className="set-about">Looking for Ollama and LM Studio on this Mac…</p>}
      {found && !found.ollama && !found.lmstudio && <NoServer onLookAgain={lookAgain} />}
      {found && !found.ollama && found.lmstudio && (
        <div className="setrow">
          <div className="grow">
            <b>LM Studio is running</b>
            <small>Download a coder model in LM Studio, then pick it for Completions and Mentor in Settings ▸ Models.</small>
          </div>
          <button className="btn set-sm" onClick={lookAgain}>Check again</button>
        </div>
      )}
      {found?.ollama && ollama && (
        <>
          <MentorChoice memoryBytes={memoryBytes} mentor={mentor} onMentor={onMentor} disabled={getModels.running} />
          <div className="setrow">
            <div className="grow">
              <b>Download through Ollama</b>
              <small>
                {COMPLETION_MODEL.model} ({formatSize(COMPLETION_MODEL.sizeBytes)}) for Completions and {mentor.model} ({formatSize(mentor.sizeBytes)}) for the Mentor.
                Then both are chosen and timed.
              </small>
            </div>
            {getModels.running ? (
              <button className="btn set-sm" onClick={getModels.stop}>Stop</button>
            ) : (
              <button className="btn pri set-sm" onClick={() => getModels.start(ollama, mentor)}>Get models</button>
            )}
          </div>
          {getModels.steps.map((step) => (
            <StepView key={step.role} step={step} />
          ))}
        </>
      )}
    </section>
  );
}

/** No server on this Mac: where to get Ollama, and a way to look again after installing it. */
function NoServer({ onLookAgain }: { onLookAgain: () => void }) {
  return (
    <div className="setrow">
      <div className="grow">
        <b>No model server on this Mac</b>
        <small>Huginn's Mentor runs on Ollama, free and local. Install it, open it once, then check again.</small>
      </div>
      <button className="btn set-sm" onClick={() => void openDownloadPage("ollama")}>Get Ollama</button>
      <button className="btn set-sm" onClick={onLookAgain}>Check again</button>
    </div>
  );
}

/** The Mentor sizes, as a segmented control; sizes too big for this Mac can't be picked. */
function MentorChoice({ memoryBytes, mentor, onMentor, disabled }: { memoryBytes: number | null; mentor: ModelChoice; onMentor: (choice: ModelChoice) => void; disabled: boolean }) {
  const memory = memoryBytes === null ? "this Mac" : `this Mac's ${formatMemory(memoryBytes)}`;
  return (
    <div className="setrow">
      <div className="grow">
        <b>Mentor model</b>
        <small>Bigger answers better but slower. Sizes that don't fit {memory} are off.</small>
      </div>
      <div className="envs" role="radiogroup" aria-label="Mentor model">
        {MENTOR_CHOICES.map((choice) => (
          <button
            key={choice.model}
            role="radio"
            aria-checked={choice === mentor}
            className={choice === mentor ? "on" : ""}
            disabled={disabled || !fits(choice, memoryBytes)}
            title={`${choice.model} · ${formatSize(choice.sizeBytes)}`}
            onClick={() => onMentor(choice)}
          >
            {choice.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Words for a step that is not downloading right now. */
const STEP_WORDS: Record<ModelStep["state"], string> = {
  waiting: "Waiting",
  pulling: "",
  have: "Ready",
  failed: "Failed",
  stopped: "Stopped; Get models resumes it",
};

/** One model's line: its progress bar while it downloads, then Ready and the speed test. */
function StepView({ step }: { step: ModelStep }) {
  const title = step.role === "completions" ? "Completions" : "Mentor";
  return (
    <div className="setrow">
      <div className="grow">
        <b>{title} · {step.model}</b>
        {step.state === "pulling" ? (
          <ProgressBar value={pullFraction(step.pull)} label={pullLabel(step.pull)} />
        ) : (
          <small className={step.state === "failed" ? "errc" : undefined}>
            {step.error ?? STEP_WORDS[step.state]}
            {step.millis !== undefined && ` · answered the speed test in ${formatMillis(step.millis)}`}
          </small>
        )}
      </div>
    </div>
  );
}

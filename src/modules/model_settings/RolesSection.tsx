/**
 * `model_settings` module: the "Roles" part of the Models settings view.
 *
 * One block per role (Completions, Mentor, Planner): which model does it, and for the chat roles
 * how it answers (thinking level, longest answer, temperature). "Test" sends a short question
 * with the role's own options and shows how long it took and the start of the answer.
 * Side effects: the test makes one model call; choices are saved through the settings handle.
 */
import { useState } from "react";
import { ChatMessage, ModelReply, chat, completeCode } from "./api";
import { ROLES, Role, THINKING_LEVELS } from "./settings";
import { ModelSettingsHandle, RoleCall } from "./useModelSettings";
import { ROLE_INFO, Segmented, THINKING_LABEL } from "./viewParts";

/** Choices for "Max length". Tokens are about ¾ of a word. */
const LENGTH_CHOICES = [64, 256, 800, 1500, 3000, 6000, 12000];

/** The code the Completions test asks the model to finish, and the question the others get. */
const CODE_TEST = { prefix: "def add(a, b):\n    ", suffix: "\n\n\nprint(add(2, 3))\n" };
const CHAT_TEST: ChatMessage[] = [{ role: "user", content: "In one sentence, what is a Python dictionary?" }];
/** Tokens the Completions test may use: one short line. */
const CODE_TEST_TOKENS = 48;
/** Characters of the test answer shown. */
const ANSWER_PREVIEW_CHARS = 160;

/** Every chat model from every online endpoint, as "endpointId|model" options. Loaded ones are marked. */
function modelOptions(handle: ModelSettingsHandle): { value: string; label: string }[] {
  return handle.settings.endpoints.flatMap((endpoint) => {
    const status = handle.statuses[endpoint.id];
    if (status?.state !== "online") return [];
    return status.models.map((model) => {
      const loaded = status.info.models.find((m) => m.id === model)?.loaded;
      return { value: `${endpoint.id}|${model}`, label: `${model} · ${endpoint.name}${loaded ? " · loaded" : ""}` };
    });
  });
}

/** Runs a short test of a role's model, using the role's own options. */
function runRoleTest(role: Role, call: RoleCall): Promise<ModelReply> {
  return role === "completions"
    ? completeCode(call.endpoint, call.model, CODE_TEST.prefix, CODE_TEST.suffix, CODE_TEST_TOKENS)
    : chat(call.endpoint, call.model, CHAT_TEST, call.options);
}

/** A role test: running, finished with a reply, or failed. */
type TestResult = { state: "running" } | { state: "done"; reply: ModelReply } | { state: "failed"; error: string };

/** Props for RolesSection. */
export interface RolesSectionProps {
  handle: ModelSettingsHandle;
}

/** The three roles. */
export function RolesSection({ handle }: RolesSectionProps) {
  const [tests, setTests] = useState<Partial<Record<Role, TestResult>>>({});
  const options = modelOptions(handle);

  /** Tests one role and keeps the result next to it. */
  function test(role: Role) {
    const call = handle.choiceFor(role);
    if (!call) return;
    setTests((t) => ({ ...t, [role]: { state: "running" } }));
    runRoleTest(role, call)
      .then((reply) => setTests((t) => ({ ...t, [role]: { state: "done", reply } })))
      .catch((error) => setTests((t) => ({ ...t, [role]: { state: "failed", error: String(error) } })));
  }

  return (
    <section className="sets rise" style={{ "--i": 6 } as React.CSSProperties}>
      <p className="over">Roles</p>
      {ROLES.map((role) => (
        <RoleBlock key={role} role={role} handle={handle} options={options} result={tests[role]} onTest={() => test(role)} />
      ))}
      <p className="set-about">Thinking makes a model reason before it answers: better for planning, but often several times slower. "Auto" lets the model decide.</p>
    </section>
  );
}

/** One role: name, model picker, Test, and (for chat roles) its answer options. */
function RoleBlock({ role, handle, options, result, onTest }: { role: Role; handle: ModelSettingsHandle; options: { value: string; label: string }[]; result: TestResult | undefined; onTest: () => void }) {
  const choice = handle.settings.roles[role];
  const value = choice.model ? `${choice.endpointId}|${choice.model}` : "";
  /** Picks a model; endpoint ids never contain "|" (newEndpointId keeps them to [a-z0-9-]). */
  const choose = (picked: string) => {
    const [endpointId, ...rest] = picked.split("|");
    handle.updateRole(role, { endpointId, model: rest.join("|") });
  };
  return (
    <div className="set-role">
      <div className="setrow">
        <div className="grow">
          <b>{ROLE_INFO[role].title}</b>
          <small>{ROLE_INFO[role].about}</small>
        </div>
        <select className="set-sel" aria-label={`${ROLE_INFO[role].title} model`} value={value} onChange={(e) => choose(e.target.value)}>
          {!value && <option value="">Choose a model…</option>}
          {value && !options.some((o) => o.value === value) && <option value={value}>{choice.model} · offline</option>}
          {options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <button className="btn set-sm" disabled={!value || result?.state === "running"} onClick={onTest}>Test</button>
      </div>
      <TestResultView result={result} />
      {role !== "completions" && (
        <div className="set-opts">
          {/* A div, not a label: a label would pass clicks on its text to the first button. */}
          <div className="set-opt">
            <span>Thinking</span>
            <Segmented label="Thinking" value={choice.thinking} onChange={(thinking) => handle.updateRole(role, { thinking })} options={THINKING_LEVELS.map((level) => ({ value: level, label: THINKING_LABEL[level] }))} />
          </div>
          <label className="set-opt">
            <span>Max length</span>
            <select className="set-sel" value={choice.maxTokens} onChange={(e) => handle.updateRole(role, { maxTokens: Number(e.target.value) })}>
              {LENGTH_CHOICES.map((n) => (
                <option key={n} value={n}>{n} tokens</option>
              ))}
            </select>
          </label>
          <label className="set-opt">
            <span>Temperature {choice.temperature.toFixed(1)}</span>
            <input className="set-range" type="range" min={0} max={1} step={0.1} value={choice.temperature} onChange={(e) => handle.updateRole(role, { temperature: Number(e.target.value) })} />
          </label>
        </div>
      )}
    </div>
  );
}

/** How fast the model was and the start of what it said. */
function TestResultView({ result }: { result: TestResult | undefined }) {
  if (!result) return null;
  if (result.state === "running") return <p className="set-test">testing…</p>;
  if (result.state === "failed") return <p className="set-test errc" title={result.error}>Test failed: {result.error}</p>;
  const { millis, text, reasoning } = result.reply;
  const time = millis < 1000 ? `${millis} ms` : `${(millis / 1000).toFixed(1)} s`;
  return (
    <p className="set-test">
      <span className="okc">{time}</span>
      <code>
        {(text.trim() || "(only thinking, no answer)").slice(0, ANSWER_PREVIEW_CHARS)}
        {reasoning && ` · thought for ${Math.round(reasoning.length / 4)} tokens first`}
      </code>
    </p>
  );
}

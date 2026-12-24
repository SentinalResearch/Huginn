/**
 * Screen: Map. How the project's code fits together, in three parts (the design's Map tab of
 * "Huginn: design directions", `#v-map`; CSS in src/styles/design/14-map.css):
 *
 *   ┌──────────────────────────────────────────────────────────────┐
 *   │ the diagram: a column per file, a box per function, lines for │
 *   │ calls, data reads/writes and tests (MapCanvas.tsx)            │
 *   ├────────────────────────────────────────┬─────────────────────┤
 *   │ the picked function, line by line with │ summary, calls,     │
 *   │ notes (FunctionBlock.tsx)              │ callers, tests,     │
 *   │                                        │ concepts (FunctionSide)
 *   └────────────────────────────────────────┴─────────────────────┘
 *
 * All real data: the map is read from the code each time the screen shows (code_map module,
 * which parses the Python with the project's own Python), test results come from the `checks`
 * prop (the last pytest run), line notes from the Mentor model (on demand, cached), and the
 * "suggested" marks from ghost-text suggestions the person accepted.
 */
import { useCallback, useMemo, useState } from "react";
import {
  CodeMap,
  LineFailure,
  MapFunction,
  authorshipOf,
  calleesOf,
  callersOf,
  columnsOf,
  edgesOf,
  failingTestIds,
  failuresIn,
  firstPick,
  relatedTo,
  statusOf,
  suggestedLinesOf,
  testDot,
  testsOf,
  useCodeMap,
  useLineNotes,
} from "../../modules/code_map";
import { chat, isCloud } from "../../modules/model_settings";
import { LINE_NOTES_SCHEMA } from "../../modules/prompts";
import type { PromptMessage } from "../../modules/prompts";
import type { ScreenProps } from "../types";
import { FunctionBlock } from "./FunctionBlock";
import { FunctionSide } from "./FunctionSide";
import { MapCanvas } from "./MapCanvas";
import { MapHead, MapMessage } from "./MapHead";
import "./map.css";

/** Line notes are short and asked for often: thinking off, a modest budget, steady wording. */
const NOTES_OPTIONS = { reasoningEffort: "none", maxTokens: 900, temperature: 0.2, jsonSchema: LINE_NOTES_SCHEMA };

/** The Map screen. Props: see ScreenProps in ../types.ts. */
export function MapScreen({ active, project, models, checks, openInCode }: ScreenProps) {
  const { map, loading, note } = useCodeMap(project?.root ?? null, active);
  return (
    <section className={`view${active ? " on" : ""}`} id="v-map">
      <div className="map">
        <MapHead projectName={project?.name ?? ""} map={map} loading={loading} checks={checks} />
        {!map && <MapMessage text={loading || !note ? "Reading the code…" : note} />}
        {map && map.functions.length === 0 && <MapMessage text="No Python functions yet. Write one on the Code page and it shows up here." />}
        {map && map.functions.length > 0 && <MapBody map={map} active={active} root={project?.root ?? ""} models={models} checks={checks} openInCode={openInCode} />}
      </div>
    </section>
  );
}

/** The diagram and the picked function, once there is a map with functions in it. */
function MapBody({ map, active, root, models, checks, openInCode }: { map: CodeMap; active: boolean; root: string } & Pick<ScreenProps, "models" | "checks" | "openInCode">) {
  const run = checks.tests;
  const [picked, setPicked] = useState<string | null>(null);
  const { columns, edges, byId } = useMemo(() => ({ columns: columnsOf(map), edges: edgesOf(map), byId: new Map(map.functions.map((f) => [f.id, f])) }), [map]);
  const failing = useMemo(() => failingTestIds(map, run), [map, run]);
  // A pick that vanished (renamed function) falls back to the first pick.
  const selected = picked && byId.has(picked) ? picked : firstPick(map, failing);
  const fn = selected ? (byId.get(selected) ?? null) : null;
  const related = useMemo(() => (selected ? relatedTo(edges, selected) : new Set<string>()), [edges, selected]);
  const failures = useMemo(() => (fn ? failuresIn(fn, run) : []), [fn, run]);
  const ask = useMentor(models);
  const mentor = models.choiceFor("mentor");
  const mentorIsCloud = mentor !== null && isCloud(mentor.endpoint);
  const { notes, retry } = useLineNotes(ask, fn, failures, active, mentorIsCloud);
  const dotOf = useCallback((f: MapFunction) => (f.isTest ? testDot(f, run) : statusOf(map, f, run).dot), [map, run]);

  /** Opens `fn` in the Code screen at a line. */
  const openAt = useCallback((line: number) => fn && openInCode({ kind: "file", path: fn.file, line }), [fn, openInCode]);
  /** Opens any function (a double-clicked box) in the Code screen at its def line. */
  const openFunction = useCallback(
    (id: string) => {
      const target = byId.get(id);
      if (target) openInCode({ kind: "file", path: target.file, line: target.line });
    },
    [byId, openInCode],
  );
  /** Opens the Mentor with a question about a failing line, for the person to send. */
  const askAbout = useCallback(
    (failure: LineFailure) => fn && openInCode({ kind: "mentor", question: `Why does line ${failure.line} of ${fn.qualname}() fail ${failure.test} with ${failure.reason}?` }),
    [fn, openInCode],
  );

  return (
    <>
      <MapCanvas columns={columns} edges={edges} selected={selected} related={related} dotOf={dotOf} onPick={setPicked} onOpen={openFunction} />
      {fn && (
        <div className="mdetail">
          <FunctionBlock
            fn={fn}
            status={statusOf(map, fn, run)}
            authorship={authorshipOf(fn, suggestedLinesOf(localStorage, root, fn.file))}
            failures={failures}
            notes={notes}
            onOpen={openAt}
            onAsk={askAbout}
            onRetry={retry}
          />
          <FunctionSide
            summary={fn.doc || (notes.state === "done" && notes.notes.summary) || (notes.state === "asking" || notes.state === "idle" ? "The Mentor is reading it…" : "No summary yet.")}
            calls={calleesOf(map, fn)}
            callers={callersOf(map, fn.id)}
            tests={testsOf(map, fn.id).map((test) => ({ fn: test, dot: testDot(test, run) }))}
            data={fn.data}
            concepts={fn.concepts}
            isTest={fn.isTest}
            onGo={setPicked}
          />
        </div>
      )}
    </>
  );
}

/** The Mentor model as a plain "ask" function for line notes, or null when none is chosen. */
function useMentor(models: ScreenProps["models"]): ((messages: PromptMessage[]) => Promise<string>) | null {
  const call = models.choiceFor("mentor");
  const endpointId = call?.endpoint.id;
  const model = call?.model;
  return useMemo(
    () => (call ? (messages: PromptMessage[]) => chat(call.endpoint, call.model, messages, { ...call.options, ...NOTES_OPTIONS }).then((reply) => reply.text) : null),
    // Only a different endpoint or model makes a different asker; `call` itself is rebuilt each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [endpointId, model],
  );
}

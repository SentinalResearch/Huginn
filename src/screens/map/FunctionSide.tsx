/**
 * Map screen: the facts about the picked function at the bottom right. A one-line summary,
 * what it calls, what calls it, the tests that check it, the data it reads or writes, and the
 * concepts it uses. Clicking a function or test name jumps to it on the map.
 *
 * Matches the design's `#mSide` (`.mside`; CSS in src/styles/design/14-map.css).
 */
import type { DataUse, Dot, MapFunction } from "../../modules/code_map";
import { InlineCode } from "./InlineCode";

export interface FunctionSideProps {
  /** One sentence: the docstring's first line, else the Mentor's summary, else a placeholder. */
  summary: string;
  calls: MapFunction[];
  callers: MapFunction[];
  /** Tests that call it, each with its result. */
  tests: { fn: MapFunction; dot: Dot }[];
  data: DataUse[];
  concepts: string[];
  /** For a test function: the functions it checks are its `calls`, and it has no tests itself. */
  isTest: boolean;
  onGo: (id: string) => void;
}

/** The facts column. */
export function FunctionSide({ summary, calls, callers, tests, data, concepts, isTest, onGo }: FunctionSideProps) {
  return (
    <aside className="mside">
      <div>
        <p className="lk2">In one line</p>
        <p className="why">
          <InlineCode text={summary} />
        </p>
      </div>
      <FunctionList title={isTest ? "Checks" : "Calls"} functions={calls} onGo={onGo} />
      {!isTest && <FunctionList title="Called by" functions={callers} onGo={onGo} />}
      {!isTest && (
        <div>
          <p className="lk2">Tested by</p>
          <ul>
            {tests.length === 0 && (
              <li>
                <small style={{ margin: 0 }}>no tests yet</small>
              </li>
            )}
            {tests.map(({ fn, dot }) => (
              <li key={fn.id}>
                <i className={`tb ${dot}`} />
                <button onClick={() => onGo(fn.id)}>{fn.qualname}</button>
                <small>{dot === "ok" ? "passes" : dot === "bad" ? "fails" : "not run yet"}</small>
              </li>
            ))}
          </ul>
        </div>
      )}
      {data.length > 0 && (
        <div>
          <p className="lk2">Data</p>
          <ul>
            {data.map((use) => (
              <li key={use.file}>
                {use.mode} {use.file}
              </li>
            ))}
          </ul>
        </div>
      )}
      {concepts.length > 0 && (
        <div>
          <p className="lk2">Concepts</p>
          <div className="chips">
            {concepts.map((concept) => (
              <span key={concept}>{concept}</span>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}

/** A titled list of function names that jump to them; "nothing" when empty. */
function FunctionList({ title, functions, onGo }: { title: string; functions: MapFunction[]; onGo: (id: string) => void }) {
  return (
    <div>
      <p className="lk2">{title}</p>
      <ul>
        {functions.length === 0 && (
          <li>
            <small style={{ margin: 0 }}>nothing</small>
          </li>
        )}
        {functions.map((fn) => (
          <li key={fn.id}>
            <button onClick={() => onGo(fn.id)}>{fn.isTest ? fn.qualname : fn.className ? `${fn.className}.${fn.signature}` : fn.signature}</button>
            <small>{fn.file}</small>
          </li>
        ))}
      </ul>
    </div>
  );
}

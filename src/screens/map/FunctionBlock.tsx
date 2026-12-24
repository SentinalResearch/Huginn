/**
 * Map screen: the picked function at the bottom left, in the design's "Concept 2" style: each
 * line of code with a plain-language note beside it, the lines that came from accepted
 * suggestions marked, and the line where a test fails underlined with the error.
 *
 * Matches the design's `#mBlk` (`.blk` with `.brows` of `.br` rows; CSS in
 * src/styles/design/14-map.css). Notes come from the Mentor through useLineNotes (on demand,
 * cached); test failures and authorship come in as props, computed by the code_map module.
 */
import type { Authorship, FunctionStatus, LineFailure, MapFunction, NotesState } from "../../modules/code_map";
import { highlightPython } from "./highlight";
import { InlineCode } from "./InlineCode";

export interface FunctionBlockProps {
  fn: MapFunction;
  status: FunctionStatus;
  authorship: Authorship;
  failures: LineFailure[];
  notes: NotesState;
  /** Opens the function in the Code screen at `line`. */
  onOpen: (line: number) => void;
  /** Opens the Mentor with a question about a failing line. */
  onAsk: (failure: LineFailure) => void;
  /** Asks for the notes again after a failure. */
  onRetry: () => void;
}

/** The function view. */
export function FunctionBlock({ fn, status, authorship, failures, notes, onOpen, onAsk, onRetry }: FunctionBlockProps) {
  const lines = fn.source.split("\n");
  const suggestedPercent = 100 - authorship.youPercent;
  return (
    <article className="blk">
      <header>
        <b>{fn.className ? `${fn.className}.${fn.signature}` : fn.signature}</b>
        <span className="lmuted">{fn.file}</span>
        <span className={`st ${status.dot === "none" ? "" : status.dot}`}>{status.label}</span>
        {/* The "who wrote it" bar: the person's share in ink, suggestions in the accent. */}
        <span className="who" title="Who wrote it">
          <i className="y" style={{ flex: authorship.youPercent }} />
          <i className="s" style={{ flex: suggestedPercent || 0.001 }} />
        </span>
        <span className="lmuted">{suggestedPercent ? `you ${authorship.youPercent}% · suggested ${suggestedPercent}%` : "you 100%"}</span>
        <a
          className="mopen"
          href="#code"
          onClick={(event) => {
            event.preventDefault();
            onOpen(fn.line);
          }}
        >
          Open in code →
        </a>
      </header>
      <div className="brows">
        {lines.map((text, index) => {
          const line = fn.line + index;
          const failure = failures.find((f) => f.line === line);
          const accepted = authorship.suggested.has(line);
          const rowClass = `br${accepted ? " acc" : ""}${failure ? " cur badl" : ""}`;
          return (
            // A click on the code half of a row opens the Code screen at that line.
            <div className={rowClass} key={line}>
              <code className="mline" onClick={() => onOpen(line)} title={`Open line ${line} in the code`}>
                <CodeLine text={text} />
              </code>
              <p>
                <LineNote line={line} first={index === 0} failure={failure} accepted={accepted} notes={notes} onAsk={onAsk} onRetry={onRetry} />
              </p>
            </div>
          );
        })}
      </div>
      {fn.endLine - fn.line + 1 > lines.length && <p className="bplan">The rest of this long function is in the code.</p>}
    </article>
  );
}

/** One line of Python with the design's colours. Blank lines keep their height. */
function CodeLine({ text }: { text: string }) {
  if (!text) return <> </>;
  return (
    <>
      {highlightPython(text).map((token, i) =>
        token.kind ? (
          <span className={token.kind} key={i}>
            {token.text}
          </span>
        ) : (
          token.text
        ),
      )}
    </>
  );
}

/** The note beside one line: a failure first, then whether it was suggested, then the Mentor's note. */
function LineNote(props: {
  line: number;
  first: boolean;
  failure: LineFailure | undefined;
  accepted: boolean;
  notes: NotesState;
  onAsk: (failure: LineFailure) => void;
  onRetry: () => void;
}) {
  const { line, first, failure, accepted, notes } = props;
  const note = notes.state === "done" ? notes.notes.notes[line] : undefined;
  if (failure) {
    return (
      <>
        <b>Fails here</b> in {failure.test}: <code>{failure.reason}</code>{" "}
        <button className="mh" onClick={() => props.onAsk(failure)}>
          Ask the Mentor
        </button>
      </>
    );
  }
  return (
    <>
      {accepted && (
        <>
          <i className="aum" />
          Suggested, you accepted.{note ? " " : ""}
        </>
      )}
      {note && <InlineCode text={note} />}
      {first && !note && <NotesStatus notes={notes} onRetry={props.onRetry} />}
    </>
  );
}

/** On the def line while there is no note yet: what the Mentor is doing. */
function NotesStatus({ notes, onRetry }: { notes: NotesState; onRetry: () => void }) {
  if (notes.state === "asking" || notes.state === "idle") return <span className="lmuted">The Mentor is reading this function…</span>;
  if (notes.state === "no-model") return <span className="lmuted">Choose a Mentor model in Settings to see a note on each line.</span>;
  if (notes.state === "ask-first") {
    return (
      <span className="lmuted">
        <button className="mh q" onClick={onRetry}>
          Explain each line
        </button>{" "}
        Sends this function to OpenRouter.
      </span>
    );
  }
  if (notes.state === "failed") {
    return (
      <span className="lmuted">
        No notes this time.{" "}
        <button className="mh q" onClick={onRetry} title={notes.error}>
          Try again
        </button>
      </span>
    );
  }
  return null;
}

/**
 * Close screen: the lower sections of the wrap-up: Docs (`#clDocs`), Ship it (`#clShip`) and
 * What's next (`#clNext`). Display and buttons only; CloseScreen.tsx does the work.
 *
 * Ship it is honest about what the app can do today: tagging, pushing and zipping are not
 * built (and pushing must always ask first), so those rows are shown switched off with a note.
 */
import type { DocSpec } from "./docs";
import type { WrapUpAnswer } from "./useWrapUp";
import { FileIcon } from "../../modules/ui_kit";

/** A doc's state on disk and while drafting. */
export type DocState = "exists" | "missing" | "drafting" | "failed";

/** Props for DocsSection. */
export interface DocsSectionProps {
  docs: DocSpec[];
  /** State by doc path; missing entries are still being looked up. */
  states: Record<string, DocState>;
  onOpen: (doc: DocSpec) => void;
  onDraft: (doc: DocSpec) => void;
}

/** What the right-hand note says for each state. */
const DOC_NOTE: Record<DocState, string> = { exists: "in the project", missing: "missing", drafting: "drafting…", failed: "could not draft" };

/** The four docs, each with Open (it exists) or Draft (it is missing). */
export function DocsSection({ docs, states, onOpen, onDraft }: DocsSectionProps) {
  return (
    <section className="clsec" id="clDocs">
      <div className="clh"><p className="over">Docs</p><span>drafted by the mentor, edited by you</span></div>
      <ul className="docs">
        {docs.map((doc) => {
          const state = states[doc.path];
          return (
            <li key={doc.path}>
              <FileIcon name="doc.md" />
              <div><b>{doc.title}</b><small>{doc.about}</small></div>
              <em className={state === "exists" ? "okc" : undefined}>{state ? DOC_NOTE[state] : "…"}</em>
              {state === "exists" && <a href="#" onClick={(e) => (e.preventDefault(), onOpen(doc))}>Open</a>}
              {(state === "missing" || state === "failed") && <a href="#" onClick={(e) => (e.preventDefault(), onDraft(doc))}>Draft</a>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Ship it: every row shows what is possible now. */
export function ShipSection() {
  return (
    <section className="clsec" id="clShip">
      <div className="clh"><p className="over">Ship it</p><span>all optional</span></div>
      <ul className="ship">
        <li className="cl-off"><label><input type="checkbox" disabled /> Tag this version <code>v1.0</code><small>comes in a later version</small></label></li>
        <li className="cl-off"><label><input type="checkbox" disabled /> Push to GitHub<small>asks before it pushes</small></label></li>
        <li className="cl-off"><label><input type="checkbox" disabled /> Save a zip with the code and docs<small>comes in a later version</small></label></li>
        <li><label><input type="checkbox" checked disabled /> Add to your portfolio on the start screen<small>already in Recent</small></label></li>
      </ul>
    </section>
  );
}

/** Props for NextSection. */
export interface NextSectionProps {
  wrapUp: WrapUpAnswer;
  onPlan: () => void;
}

/** Two ideas from the mentor, each leading to planning. */
export function NextSection({ wrapUp, onPlan }: NextSectionProps) {
  const ideas = wrapUp.state === "done" ? wrapUp.wrapUp.next : [];
  return (
    <section className="clsec" id="clNext">
      <div className="clh"><p className="over">What's next</p><span>ideas from the mentor</span></div>
      {ideas.length === 0 ? (
        <p className="cl-quiet">{wrapUp.state === "asking" ? "The mentor is thinking of what could come next…" : "Ideas from the mentor show here after its review."}</p>
      ) : (
        <div className="nexts">
          {ideas.map((idea) => (
            <a key={idea.title} href="#plan" onClick={(e) => (e.preventDefault(), onPlan())}>
              <b>{idea.title}</b>
              {idea.about && <small>{idea.about}</small>}
              <i>Plan it →</i>
            </a>
          ))}
        </div>
      )}
    </section>
  );
}

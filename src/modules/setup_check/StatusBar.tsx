/**
 * `setup_check` module: the footer, whose items light up as setup.py finds them; and the same
 * facts as a list on the finish card.
 */
import { toolRows } from "./rows";
import type { JourneyFacts } from "./journeyTypes";
import type { Journey } from "./useJourney";
import { TitleText } from "../ui_kit";

/** One thing Huginn needs: its words, whether it is fine, and the line that finds it. */
export interface Fact {
  line: string;
  text: string;
  state: "ok" | "warn" | "fail";
}

/** The seven facts, in the footer's order. Pure. */
export function setupFacts(facts: JourneyFacts): Fact[] {
  const [python, environment, pytest, ruff, basedpyright] = toolRows(facts.tools);
  const project = environment.state === "ok" && pytest.state === "ok" ? "ok" : facts.projectOpen ? "fail" : "warn";
  const version = facts.tools?.pythonFound?.version;
  return [
    { line: "python", text: version ? `Python ${version}` : "Python", state: python.state },
    { line: facts.projectOpen ? "pytest" : "project", text: facts.projectOpen ? "Environment · pytest" : ".venv · pytest: first project", state: project },
    { line: "ruff", text: "Ruff", state: ruff.state },
    { line: "basedpyright", text: "basedpyright", state: basedpyright.state },
    { line: "server", text: "Model server", state: facts.serverRow.state },
    { line: "completions", text: "Completions", state: facts.completionsRow.state },
    { line: "mentor", text: "Mentor", state: facts.mentorRow.state },
  ];
}

/** The footer. */
export function StatusBar({ journey }: { journey: Journey }) {
  const items = setupFacts(journey.facts).map((fact) => {
    const found = journey.isFound(fact.line);
    return <span key={fact.line} className={found ? (fact.state === "ok" ? "on" : fact.state === "warn" ? "wait" : "") : ""}><i />{fact.text}</span>;
  });
  return <footer className="jbar on">{items.slice(0, 4)}<span className="sp" />{items.slice(4)}</footer>;
}

/** The finish card: what is ready, what still waits, and Start. */
export function FinishCard({ journey, onStart }: { journey: Journey; onStart: () => void }) {
  const facts = setupFacts(journey.facts);
  const waiting = facts.filter((fact) => fact.state === "fail" || (fact.state === "warn" && fact.line !== "project"));
  const said = journey.state.printTaken ? " You used Tab and the Mentor, which is most of what coding in Huginn feels like." : "";
  return (
    <div className={`fin${journey.finished ? " on" : ""}`} inert={!journey.finished}>
      <p className="over">Setup · 4 of 4</p>
      <h2><TitleText text={waiting.length === 0 ? "Your workshop is ready" : "Ready to look around"} /></h2>
      <p>{waiting.length === 0 ? <>Every line in <code>setup.py</code> checked out.{said}</> : `Still to finish: ${waiting.map((fact) => fact.text).join(", ")}.`}</p>
      <ul>{facts.map((fact) => <li key={fact.line} className={fact.state === "ok" ? "" : "w"}><i />{fact.text}</li>)}</ul>
      <div className="row"><small>Settings ▸ Setup check opens this again</small><button className="btn pri" onClick={onStart}>Start <kbd>⏎</kbd></button></div>
    </div>
  );
}

/**
 * Screen: Start. The first thing the person sees (mockup section `#v-start`).
 *
 * Behind everything, living concept art of a program being written (conceptArt.ts). Bottom
 * left, `.hello`: the logo, a greeting for the time of day, and which models are set up for
 * Completions and the Mentor (real settings, green dot when loaded), and quietly under them the
 * app's version ("Huginn 0.1.0", read from the app at runtime, so it never goes stale). Bottom right, `.corner`:
 * two quiet choices, "New project" and "Existing project", each opening its panel above them
 * (NewProjectPanel.tsx, RecentPanel.tsx).
 *
 * Drawn by App.tsx with the props in src/screens/types.ts. Owner: Agent A.
 */
import { CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import type { ModelSettingsHandle, Role } from "../../modules/model_settings";
import type { StartScreenProps } from "../types";
import { ConceptArt, createConceptArt } from "./conceptArt";
import { NewProjectPanel } from "./NewProjectPanel";
import { RecentPanel } from "./RecentPanel";
import "./start.css";

/** Which corner panel is open. */
type Choice = "new" | "open" | null;

/** The `.rise` entrance order, as the mockup's `style="--i:N"`. */
const rise = (order: number) => ({ "--i": order }) as CSSProperties;

/**
 * The Start screen. Side effects: animates the canvas while `active`; the panels detect
 * Pythons, read plans, show folder dialogs and create projects (see their files).
 */
export function StartScreen({ active, theme, models, recent, onOpenProject, onProjectCreated, initialChoice }: StartScreenProps) {
  const [choice, setChoice] = useState<Choice>(null);
  const canvas = useConceptArt(active, theme);
  const version = useAppVersion();
  // Read the clock when the screen shows, so the greeting is right after a long session.
  const greeting = useMemo(() => greetingFor(new Date().getHours()), [active]);

  // ⌘N / ⌘O (from App.tsx) open the matching panel.
  useEffect(() => {
    if (initialChoice) setChoice(initialChoice);
  }, [initialChoice]);

  // Like the mockup's choose(null) on entering Start: panels start closed each visit.
  useEffect(() => {
    if (!active) setChoice(null);
  }, [active]);

  // A second click on the open choice closes it again.
  const toggle = (which: Exclude<Choice, null>) => setChoice((now) => (now === which ? null : which));

  return (
    <section className={`view${active ? " on" : ""}`} id="v-start" aria-hidden={!active}>
      <div className="start2">
        <canvas className="art" ref={canvas} aria-hidden="true" />
        <div className="veil" />
        <div className="hello">
          <div className="logo rise"><i /></div>
          <h1 className="rise" style={rise(1)}><span>{greeting}</span>.</h1>
          <p className="lead rise" style={rise(2)}>Every program starts as a few lines.<br />What would you like to work on?</p>
          <p className="models rise" style={rise(3)}>
            <ModelLine label="Completions" role="completions" models={models} />
            <ModelLine label="Mentor" role="mentor" models={models} />
          </p>
          {version && <p className="start-ver rise" style={rise(3)}>Huginn {version}</p>}
        </div>
        <div className="corner" onKeyDown={(event) => event.key === "Escape" && setChoice(null)}>
          <div className={`more${choice === "new" ? " on" : ""}`} inert={choice !== "new"}>
            <div><div className="panel"><NewProjectPanel open={active && choice === "new"} onProjectCreated={onProjectCreated} /></div></div>
          </div>
          <div className={`more${choice === "open" ? " on" : ""}`} inert={choice !== "open"}>
            <div><div className="panel"><RecentPanel open={active && choice === "open"} recent={recent} onOpenProject={onOpenProject} /></div></div>
          </div>
          <div className="pick rise" style={rise(4)}>
            <button className={`opt${choice === "new" ? " on" : ""}`} aria-expanded={choice === "new"} onClick={() => toggle("new")}>
              <span className="ic"><svg viewBox="0 0 16 16"><path d="M8 3v10M3 8h10" /></svg></span>
              <b>New project</b>
              <span>Start from an idea. We plan it together.</span>
              <kbd>⌘N</kbd>
            </button>
            <button className={`opt${choice === "open" ? " on" : ""}`} aria-expanded={choice === "open"} onClick={() => toggle("open")}>
              <span className="ic"><svg viewBox="0 0 16 16"><path d="M2.5 4.5h4l1.5 1.5h5.5v6h-11z" /></svg></span>
              <b>Existing project</b>
              <span>Continue one, or open a folder.</span>
              <kbd>⌘O</kbd>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

/** Props of ModelLine. */
interface ModelLineProps {
  label: string;
  role: Role;
  models: ModelSettingsHandle;
}

/**
 * One "Completions · <model> on <endpoint>" entry. Hidden when the role has no model set.
 * The dot is green when the model is loaded, muted when it is not (yet).
 */
function ModelLine({ label, role, models }: ModelLineProps) {
  const call = models.choiceFor(role);
  if (!call) return null;
  return (
    <span>
      <span className={`dot${models.isLoaded(role) ? "" : " off"}`} />
      {label} · {call.model} on {call.endpoint.name}
    </span>
  );
}

/**
 * The app's version from Tauri (`version` in tauri.conf.json, which also names the .dmg), or ""
 * while it is read or outside the app (tests, a plain browser), when the line is left out.
 */
function useAppVersion(): string {
  const [version, setVersion] = useState("");
  useEffect(() => {
    getVersion().then(setVersion, () => setVersion(""));
  }, []);
  return version;
}

/** "Good morning" before noon, "Good afternoon" until 6 pm, then "Good evening" (as the mockup). */
function greetingFor(hour: number): string {
  if (hour < 12) return "Good morning";
  return hour < 18 ? "Good afternoon" : "Good evening";
}

// Creates the canvas art once, runs it only while the screen shows, and repaints the still
// frame when the theme changes. Returns the ref for the <canvas>.
function useConceptArt(active: boolean, theme: "light" | "dark") {
  const canvas = useRef<HTMLCanvasElement>(null);
  const art = useRef<ConceptArt | null>(null);

  useEffect(() => {
    if (!canvas.current) return;
    const created = createConceptArt(canvas.current);
    art.current = created;
    return () => created.dispose();
  }, []);

  useEffect(() => {
    if (!active) return art.current?.stop();
    // One frame later, so the view has its size before the canvas measures it.
    const frame = requestAnimationFrame(() => art.current?.start());
    return () => cancelAnimationFrame(frame);
  }, [active]);

  useEffect(() => {
    // One frame later: App.tsx sets the new colours on <html> in its own effect, after ours.
    const frame = requestAnimationFrame(() => art.current?.redraw());
    return () => cancelAnimationFrame(frame);
  }, [theme]);

  return canvas;
}

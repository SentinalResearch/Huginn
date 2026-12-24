/**
 * `model_settings` module: the Models part of the Settings page (⌘,), below Appearance.
 *
 * 1. Ghost text: how much the inline suggestions give away (Line, Hint, Off).
 * 2. Model servers: each endpoint, its models, Load / Unload with progress (EndpointsSection).
 * 3. Roles: a model for Completions, Mentor and Planner, each with thinking level, longest
 *    answer and temperature, and a speed test (RolesSection).
 * 4. Try a model: any prompt to a role, streamed (TrySection).
 *
 * Shown as the Settings page's "Models" section (src/shell/SettingsPage.tsx).
 * Drawn in the mockup's language (rules instead of boxes, `.over` labels, `.btn`, `.envs`
 * segments, `.prog` bars). App.tsx renders it inside the Settings page, under AppearanceSection,
 * whose stylesheet (src/shell/settings.css) gives the shared page layout (`.setp`, `.sets`,
 * `.setrow`); this view's own styles are in models-view.css. All changes go through `handle`.
 */
import { CloudSection } from "./CloudSection";
import { EndpointsSection } from "./EndpointsSection";
import { RolesSection } from "./RolesSection";
import type { HelpLevel } from "./settings";
import { TrySection } from "./TrySection";
import type { ModelSettingsHandle } from "./useModelSettings";
import { Segmented } from "./viewParts";
import "./models-view.css";

/** The help levels as the segmented control shows them, with what each one does. */
const HELP_LEVELS: { value: HelpLevel; label: string; about: string }[] = [
  { value: "line", label: "Line", about: "Suggests the whole next line of code. Tab accepts it. Projects in Learn mode get hints instead." },
  { value: "hint", label: "Hint", about: "Suggests a short comment about the next step; you write the code." },
  { value: "off", label: "Off", about: "No suggestions while you type." },
];

/** Props for ModelsView. */
export interface ModelsViewProps {
  /** The model settings, from useModelSettings (App.tsx holds it). */
  handle: ModelSettingsHandle;
  /**
   * Leaves Settings, for a Done button under the view. Leave it out when the page around the
   * view has its own Done (the Settings page's section list does).
   */
  onDone?: () => void;
}

/** The Models settings. */
export function ModelsView({ handle, onDone }: ModelsViewProps) {
  return (
    <div className="setp set-bottom">
      <HelpLevelSection handle={handle} />
      <EndpointsSection handle={handle} />
      <CloudSection handle={handle} />
      <RolesSection handle={handle} />
      <TrySection handle={handle} />
      {onDone && (
        <div className="set-done">
          <span className="kb">⌘, closes Settings</span>
          <button className="btn pri" onClick={onDone}>Done</button>
        </div>
      )}
    </div>
  );
}

/** Ghost text's help level; saved with the rest of the model settings. */
function HelpLevelSection({ handle }: { handle: ModelSettingsHandle }) {
  const level = handle.settings.helpLevel;
  const about = HELP_LEVELS.find((h) => h.value === level)?.about ?? "";
  return (
    <section className="sets rise" style={{ "--i": 4 } as React.CSSProperties}>
      <p className="over">Ghost text</p>
      <div className="setrow">
        <div className="grow">
          <b>How much it gives away</b>
          <small>{about}</small>
        </div>
        <Segmented label="Ghost text" value={level} onChange={(helpLevel) => handle.update({ ...handle.settings, helpLevel })} options={HELP_LEVELS} />
      </div>
    </section>
  );
}

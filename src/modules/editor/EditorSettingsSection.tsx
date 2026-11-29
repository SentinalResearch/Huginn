/**
 * `editor` module: the Editor part of the Settings page (⌘,), between Appearance and the
 * models: font size, tab size, word wrap, zoom and format on save.
 *
 * Drawn like the page's other sections (src/shell/settings.css: `.sets`, `.setrow`) with the
 * mockup's segmented control (`.envs`). Every choice is applied and saved at once through
 * `handle` (useEditorSettings.ts); there is nothing to confirm.
 */
import { EditorSettings, FONT_SIZES, TAB_SIZES, ZOOMS } from "./editorSettings";
import type { EditorSettingsHandle } from "./useEditorSettings";

/** Props for EditorSettingsSection. */
export interface EditorSettingsSectionProps {
  handle: EditorSettingsHandle;
}

/** One row of the section: what it is, why, and its choices. */
interface RowProps<T> {
  title: string;
  about: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}

/** A settings row with a segmented control in the mockup's `.envs` style. */
function ChoiceRow<T extends string | number | boolean>({ title, about, options, value, onChange }: RowProps<T>) {
  return (
    <div className="setrow">
      <div className="grow">
        <b>{title}</b>
        <small>{about}</small>
      </div>
      <div className="envs" role="radiogroup" aria-label={title}>
        {options.map((option) => (
          <button key={String(option.value)} role="radio" aria-checked={option.value === value} className={option.value === value ? "on" : ""} onClick={() => onChange(option.value)}>
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** "On" and "Off", for the yes-or-no settings. */
const ON_OFF = [
  { value: false, label: "Off" },
  { value: true, label: "On" },
];

/** The Editor settings section. */
export function EditorSettingsSection({ handle }: EditorSettingsSectionProps) {
  const { settings, update } = handle;
  const set = <K extends keyof EditorSettings>(key: K) => (value: EditorSettings[K]) => update({ [key]: value } as Partial<EditorSettings>);
  return (
    <div className="setp">
      <section className="sets rise" style={{ "--i": 3 } as React.CSSProperties}>
        <p className="over">Editor</p>
        <ChoiceRow title="Font size" about="The size of the code. Lines stay twice as tall as the letters, so code keeps room to breathe."
          options={FONT_SIZES.map((size) => ({ value: size, label: String(size) }))} value={settings.fontSize} onChange={set("fontSize")} />
        <ChoiceRow title="Tab size" about="Spaces per indent for new lines. A file that already indents another way keeps its own."
          options={TAB_SIZES.map((size) => ({ value: size, label: String(size) }))} value={settings.tabSize} onChange={set("tabSize")} />
        <ChoiceRow title="Word wrap" about="Long lines wrap at the edge of the editor instead of scrolling sideways."
          options={ON_OFF} value={settings.wordWrap} onChange={set("wordWrap")} />
        <ChoiceRow title="Zoom" about="Makes the whole window bigger or smaller. ⌘= zooms in, ⌘- out, ⌘0 back to 100 %."
          options={ZOOMS.map((zoom) => ({ value: zoom, label: `${Math.round(zoom * 100)}%` }))} value={settings.zoom} onChange={set("zoom")} />
        <ChoiceRow title="Format on save" about="Python files are tidied with Ruff each time you save (the project's Ruff settings apply). ⌘Z undoes it."
          options={ON_OFF} value={settings.formatOnSave} onChange={set("formatOnSave")} />
      </section>
    </div>
  );
}

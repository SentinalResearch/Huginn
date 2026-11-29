/**
 * `setup_check` module: the Setup check's row on the Settings page, which opens it again.
 * App.tsx renders it between the Appearance and Editor parts of Settings.
 */

/** Props for SetupCheckSection. */
export interface SetupCheckSectionProps {
  /** Shows the Setup check screen. */
  onOpen: () => void;
}

/** "Setup check": one row with an Open button. */
export function SetupCheckSection({ onOpen }: SetupCheckSectionProps) {
  return (
    <div className="setp">
      <section className="sets">
        <p className="over">Setup check</p>
        <div className="setrow">
          <div className="grow">
            <b>Python, tools and models</b>
            <small>Checks what Huginn needs, with one Fix per missing piece, and downloads models through Ollama.</small>
          </div>
          <button className="btn set-sm" onClick={onOpen}>Open</button>
        </div>
      </section>
    </div>
  );
}

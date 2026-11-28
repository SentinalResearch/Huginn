/**
 * Code screen: the "New file" box at the top of the Files panel.
 *
 * Opened by the panel's "+" button or the quick-open command "New file…". The person types a
 * path relative to the project ("utils/helpers.py") and presses Enter; Esc cancels. Errors (bad
 * path, file already exists) show under the box. The actual creating is done by the screen
 * (`onCreate`), which writes the file, refreshes the tree and opens it.
 */
import { KeyboardEvent, useEffect, useRef, useState } from "react";
import { checkNewFilePath } from "./newFilePath";

export interface NewFileBoxProps {
  /** Creates the file; resolves to an error to show, or null when it worked. */
  onCreate: (relativePath: string) => Promise<string | null>;
  /** Closes the box. */
  onDone: () => void;
}

export function NewFileBox({ onCreate, onDone }: NewFileBoxProps) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => inputRef.current?.focus(), []);

  async function submit() {
    const checked = checkNewFilePath(text);
    if (!checked.ok) return setError(checked.reason);
    setBusy(true);
    const failure = await onCreate(checked.path);
    setBusy(false);
    if (failure) setError(failure);
    else onDone();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") void submit();
    if (event.key === "Escape") onDone();
  }

  return (
    <div className="newfile">
      <div className="cbox">
        <input
          ref={inputRef}
          value={text}
          placeholder="New file, e.g. utils/helpers.py"
          aria-label="New file path"
          spellCheck={false}
          disabled={busy}
          onChange={(event) => {
            setText(event.target.value);
            setError(null);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => !text.trim() && onDone()}
        />
        <button onMouseDown={(event) => event.preventDefault()} onClick={() => void submit()} disabled={busy}>
          Create
        </button>
      </div>
      {error && <p className="newfile-err">{error}</p>}
    </div>
  );
}

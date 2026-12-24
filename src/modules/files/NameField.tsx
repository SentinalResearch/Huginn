/**
 * `files` module: the inline name field in the file tree, like Zed's: a tree row that is an
 * input, right where the new (or renamed) item will be. Enter or clicking away confirms, Esc
 * cancels; a problem (bad name, already exists) shows under it and the field stays open.
 */
import { KeyboardEvent, useEffect, useRef, useState } from "react";
import { checkNewFilePath } from "./newName";
import { Editing, useTree } from "./treeState";
import { FileIcon, Icon } from "../ui_kit";

export function NameField({ editing, indent }: { editing: Editing; indent: number }) {
  const tree = useTree();
  const startName = editing.kind === "rename" ? editing.target.name : "";
  const [name, setName] = useState(startName);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Focus the field; when renaming, select the name without its extension, as Finder and Zed do.
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    const dot = startName.lastIndexOf(".");
    input.setSelectionRange(0, dot > 0 ? dot : startName.length);
  }, [startName]);

  const cancel = () => tree.setEditing(null);

  async function confirm() {
    if (busy) return;
    const typed = name.trim();
    if (!typed || (editing.kind === "rename" && typed === startName)) return cancel();
    const checked = checkNewFilePath(typed);
    if (!checked.ok) return setError(checked.reason);
    if (!tree.actions) return cancel();
    setBusy(true);
    const failure =
      editing.kind === "rename" ? await tree.actions.rename(editing.target, checked.path) : await tree.actions.create(editing.kind, editing.parent, checked.path);
    setBusy(false);
    if (failure) setError(failure);
    else cancel();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      void confirm();
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancel();
    }
  }

  const isFolder = editing.kind === "folder" || (editing.kind === "rename" && editing.target.isDir);
  return (
    <li className="namerow" style={{ paddingLeft: indent }}>
      <div className="namefield">
        {isFolder ? <span className="car"><Icon name="chevronRight" /></span> : <FileIcon name={name || "x"} />}
        <input
          ref={inputRef}
          value={name}
          spellCheck={false}
          disabled={busy}
          aria-label={editing.kind === "rename" ? "New name" : editing.kind === "folder" ? "Folder name" : "File name"}
          onChange={(event) => {
            setName(event.target.value);
            setError(null);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => (name.trim() ? void confirm() : cancel())}
        />
      </div>
      {error && <small className="nameerr">{error}</small>}
    </li>
  );
}

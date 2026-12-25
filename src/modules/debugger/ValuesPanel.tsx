/**
 * `debugger` module: the Values panel, in the Files panel's place while stepping through code.
 * What each variable holds right now: the function's own, then the program's. A value the last
 * step changed has the yellow highlight; a list, dict or object opens on a click.
 */
import { useEffect, useState } from "react";
import { Icon } from "../ui_kit";
import type { DebuggerHandle } from "./useDebugger";
import type { Value } from "./values";

/** Props for ValuesPanel. */
export interface ValuesPanelProps {
  open: boolean;
  debugger: DebuggerHandle;
}

/** The panel. Display only, apart from asking for what is inside a value. */
export function ValuesPanel({ open, debugger: handle }: ValuesPanelProps) {
  const { pause, phase } = handle;
  return (
    <aside className={`sheet ftree values${open ? " on" : ""}`} aria-label="Values" aria-hidden={!open}>
      <div className="fth">
        <b>Values</b>
      </div>
      <div className="vlist">
        {!pause && <p className="vnone">What each variable holds shows up here.</p>}
        {pause?.groups.map((group) => (
          <section key={group.title}>
            <p className="over">{group.title}</p>
            {group.values.length === 0 && <p className="vnone">Nothing yet.</p>}
            <ul>
              {group.values.map((value) => (
                <ValueRow key={value.name} value={value} depth={0} canOpen={phase.name === "paused"} open={handle.open} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </aside>
  );
}

/** Props for ValueRow. */
interface ValueRowProps {
  value: Value;
  /** How deep inside other values it is; 0 at the top. */
  depth: number;
  /** False once the program goes on: debugpy only answers while it is paused. */
  canOpen: boolean;
  open: DebuggerHandle["open"];
}

/** One value, and what is inside it when opened. An open value stays open from step to step. */
function ValueRow({ value, depth, canOpen, open }: ValueRowProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [inside, setInside] = useState<{ values: Value[]; more: boolean } | null>(null);
  // The reference number is new at every pause, so an open value is read again.
  useEffect(() => {
    if (!isOpen || !canOpen || !value.inside) return;
    let current = true;
    void open(value.inside).then((read) => current && setInside(read));
    return () => {
      current = false;
    };
  }, [isOpen, canOpen, value.inside, open]);

  const indent = { paddingLeft: 8 + depth * 12 };
  const words = (
    <>
      <span className="car">{value.inside > 0 && <Icon name={isOpen ? "chevronDown" : "chevronRight"} />}</span>
      <span className="vname">{value.name}</span>
      <code className={value.changed ? "changed" : undefined}>{value.text}</code>
    </>
  );
  return (
    <li>
      {value.inside > 0 ? (
        <button className="vrow" style={indent} title={`${value.type} · ${value.text}`} aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>{words}</button>
      ) : (
        <div className="vrow" style={indent} title={`${value.type} · ${value.text}`}>{words}</div>
      )}
      {isOpen && inside && (
        <ul>
          {inside.values.map((child) => <ValueRow key={child.name} value={child} depth={depth + 1} canOpen={canOpen} open={open} />)}
          {inside.more && <li className="vnone" style={indent}>and more…</li>}
        </ul>
      )}
    </li>
  );
}

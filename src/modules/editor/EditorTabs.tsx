/**
 * `editor` module: the row of file tabs above the code, with the crumbs on the right
 * (mockup: `.ftabs` in docs/design/mentor-editor.html).
 *
 *   [py habits.py ●] [py storage.py ×] [py test_habits.py 1 ×]  ⌄ 3      habit-tracker › habits.py › add_checkin
 *
 * Tabs keep their full width and never squeeze into each other. As many as fit are shown; the
 * tab in front is always scrolled into view. When some don't fit, a "⌄ N" button appears and
 * opens a list of every open file, so nothing is lost off the edge.
 *
 * Only draws the tabs and reports clicks; the tab state lives in openFiles.ts. Used by the
 * Code screen. Each tab shows the file badge, a dot for unsaved changes, the number of failing
 * tests in that file (red), and × to close. A middle click closes a tab too.
 *
 * With several editor groups, each group has its own row. A press on a tab is reported through
 * `onTabPointerDown`, so the caller can let the person drag the tab to another group (the drag
 * itself is ui_kit's paneDrag.ts). Buttons passed as `actions` (Back, Forward, Split) sit at
 * the far right, after the crumbs.
 */
import { PointerEvent, ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { fileBadge } from "../files";
import { OpenFile, isDirty } from "./openFiles";

/** The crumbs at the right end: project › file › function. */
export interface TabCrumbs {
  project: string;
  file: string;
  /** The function or class around the cursor, or null at the top level. */
  symbol: string | null;
}

/** What the tab row needs from its parent. */
export interface EditorTabsProps {
  files: OpenFile[];
  activePath: string | null;
  /** Called when a tab (or a file in the ⌄ list) is clicked. */
  onSelect: (path: string) => void;
  /** Called when a tab's × is clicked (or the tab is middle-clicked). */
  onClose: (path: string) => void;
  /** How many tests fail in a file (shown red on its tab); 0 hides the count. */
  failuresOf?: (path: string) => number;
  /** The crumbs for the file in front; omitted when no file is open. */
  crumbs?: TabCrumbs | null;
  /** Optional: a press on a tab, so the caller can start dragging it to another group. */
  onTabPointerDown?: (path: string, event: PointerEvent<HTMLButtonElement>) => void;
  /** Optional: small buttons at the far right of the row. */
  actions?: ReactNode;
}

/** The middle mouse button, in MouseEvent.button numbering. */
const MIDDLE_BUTTON = 1;

/** File name from a path, for the tab label. */
function nameOf(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** Draws the tabs that fit, the ⌄ list for the rest, then the crumbs. */
export function EditorTabs({ files, activePath, onSelect, onClose, failuresOf, crumbs, onTabPointerDown, actions }: EditorTabsProps) {
  const stripRef = useRef<HTMLDivElement>(null);
  const hidden = useHiddenTabCount(stripRef, files.length, activePath);
  const [listOpen, setListOpen] = useState(false);

  return (
    <div className="ftabs" role="tablist">
      <div className="ftabs-strip" ref={stripRef}>
        {files.map((file) => (
          <Tab
            key={file.path}
            file={file}
            active={file.path === activePath}
            failures={failuresOf?.(file.path) ?? 0}
            onSelect={onSelect}
            onClose={onClose}
            onPointerDown={onTabPointerDown}
          />
        ))}
      </div>
      {hidden > 0 && (
        <div className="ftabs-more">
          <button className={listOpen ? "on" : ""} title="All open files" aria-expanded={listOpen} onClick={() => setListOpen(!listOpen)}>
            ⌄ {hidden}
          </button>
          {listOpen && (
            <AllFilesList
              files={files}
              activePath={activePath}
              onSelect={(path) => {
                setListOpen(false);
                onSelect(path);
              }}
              onClose={onClose}
              onDismiss={() => setListOpen(false)}
            />
          )}
        </div>
      )}
      {crumbs && (
        <span className="crumbs" title={`${crumbs.project} › ${crumbs.file}${crumbs.symbol ? ` › ${crumbs.symbol}` : ""}`}>
          {crumbs.project} › {crumbs.file}
          {crumbs.symbol && (
            <>
              {" › "}
              <b>{crumbs.symbol}</b>
            </>
          )}
        </span>
      )}
      {actions && <span className="ftabs-actions">{actions}</span>}
    </div>
  );
}

/** One tab: badge, name, unsaved dot, failing-test count, ×. */
function Tab(props: {
  file: OpenFile;
  active: boolean;
  failures: number;
  onSelect: (path: string) => void;
  onClose: (path: string) => void;
  onPointerDown?: (path: string, event: PointerEvent<HTMLButtonElement>) => void;
}) {
  const { file, active, failures } = props;
  const name = nameOf(file.path);
  return (
    <button
      role="tab"
      aria-selected={active}
      className={active ? "on" : ""}
      title={file.path}
      data-path={file.path}
      onClick={() => props.onSelect(file.path)}
      onPointerDown={(event) => props.onPointerDown?.(file.path, event)}
      onAuxClick={(event) => event.button === MIDDLE_BUTTON && props.onClose(file.path)}
    >
      <span className="fi">{fileBadge(name).label}</span>
      {name}
      {isDirty(file) && <i className="mod" aria-label="unsaved changes" />}
      {failures > 0 && (
        <em className="bad" title={`${failures} failing test${failures === 1 ? "" : "s"}`}>
          {failures}
        </em>
      )}
      <b
        className="x"
        title="Close"
        role="button"
        aria-label={`Close ${name}`}
        onClick={(event) => {
          // Without this the click would also select the tab being closed.
          event.stopPropagation();
          props.onClose(file.path);
        }}
      >
        ×
      </b>
    </button>
  );
}

/** The ⌄ drop list: every open file, the front one marked. Esc or a click outside closes it. */
function AllFilesList(props: {
  files: OpenFile[];
  activePath: string | null;
  onSelect: (path: string) => void;
  onClose: (path: string) => void;
  onDismiss: () => void;
}) {
  const ref = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      if (!ref.current?.parentElement?.contains(event.target as Node)) props.onDismiss();
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && props.onDismiss();
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [props]);

  return (
    <ul className="ftabs-list" ref={ref} role="listbox" aria-label="Open files">
      {props.files.map((file) => {
        const name = nameOf(file.path);
        return (
          <li key={file.path} className={file.path === props.activePath ? "sel" : ""} role="option" aria-selected={file.path === props.activePath} onClick={() => props.onSelect(file.path)} title={file.path}>
            <span className="fi">{fileBadge(name).label}</span>
            <span className="nm">{name}</span>
            {isDirty(file) && <i className="mod" aria-label="unsaved changes" />}
            <b
              className="x"
              role="button"
              aria-label={`Close ${name}`}
              onClick={(event) => {
                event.stopPropagation();
                props.onClose(file.path);
              }}
            >
              ×
            </b>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Keeps the front tab in view and counts the tabs that don't fully fit in the strip.
 * Re-measures when tabs are added or closed, the front tab changes, or the strip is resized.
 */
function useHiddenTabCount(stripRef: React.RefObject<HTMLDivElement | null>, count: number, activePath: string | null): number {
  const [hidden, setHidden] = useState(0);
  useLayoutEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const measure = () => {
      const active = strip.querySelector<HTMLElement>("button.on");
      active?.scrollIntoView({ block: "nearest", inline: "nearest" });
      const left = strip.scrollLeft;
      const right = left + strip.clientWidth;
      // A tab counts as hidden when any part of it is outside the visible part of the strip.
      const tabs = Array.from(strip.children) as HTMLElement[];
      setHidden(tabs.filter((tab) => tab.offsetLeft < left || tab.offsetLeft + tab.offsetWidth > right + 1).length);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(strip);
    return () => observer.disconnect();
  }, [stripRef, count, activePath]);
  return hidden;
}

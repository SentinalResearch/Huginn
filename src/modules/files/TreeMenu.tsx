/**
 * `files` module: the file tree's right-click menu.
 *
 *   New File…   New Folder…   │  Rename…   Move to Trash   │  Copy Path   Copy Relative Path
 *   Reveal in Finder   Open in Terminal
 *
 * On a file, "new" items go in the file's folder; on a folder, inside it; on empty space, at the
 * project's top. Rename and Trash only show for an item. Esc, a click elsewhere or scrolling
 * closes it. Copying uses the system clipboard.
 *
 * The menu is drawn into `document.body` through a React portal, not inside the file tree.
 * Inside the tree it lived in the sidebar's stacking layer, so the Terminal panel (a later,
 * higher layer) covered its lower rows. After it is drawn once it is measured and moved with
 * placeMenu (menuPosition.ts) so it flips up or left instead of running off the window.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { placeMenu } from "./menuPosition";
import { relativePath } from "./paths";
import { folderOf, useTree } from "./treeState";

/** One menu row: a label and what it does, or a divider. */
type Item = { label: string; run: () => void } | "divider";

export function TreeMenu() {
  const tree = useTree();
  const ref = useRef<HTMLUListElement>(null);
  const menu = tree.menu;
  // Where the menu is drawn; null until it has been measured, so it never flashes off screen.
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);

  // Measure before the browser paints, then move the menu so all of it is visible.
  useLayoutEffect(() => {
    if (!menu || !ref.current) return setPlace(null);
    const size = ref.current.getBoundingClientRect();
    const pointer = { x: menu.x, y: menu.y, width: size.width, height: size.height };
    setPlace(placeMenu(pointer, { width: window.innerWidth, height: window.innerHeight }));
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const close = (event: Event) => {
      if (event instanceof MouseEvent && ref.current?.contains(event.target as Node)) return;
      tree.setMenu(null);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && tree.setMenu(null);
    window.addEventListener("mousedown", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [menu, tree]);

  if (!menu) return null;
  const entry = menu.entry;
  // Where new items go, and the path the "copy" and "reveal" items mean.
  const folder = entry ? (entry.isDir ? entry.path : folderOf(entry.path)) : tree.root;
  const path = entry?.path ?? tree.root;
  const actions = tree.actions;

  const startNew = (kind: "file" | "folder") => {
    if (folder !== tree.root) tree.toggle(folder, true); // Open the folder so the field shows inside it.
    tree.setEditing({ kind, parent: folder });
  };
  const items: Item[] = [
    { label: "New File…", run: () => startNew("file") },
    { label: "New Folder…", run: () => startNew("folder") },
  ];
  if (entry) {
    items.push("divider", { label: "Rename…", run: () => tree.setEditing({ kind: "rename", parent: folderOf(entry.path), target: entry }) });
    if (actions) items.push({ label: "Move to Trash", run: () => void actions.trash(entry) });
  }
  items.push(
    "divider",
    { label: "Copy Path", run: () => void navigator.clipboard.writeText(path) },
    { label: "Copy Relative Path", run: () => void navigator.clipboard.writeText(relativePath(path, tree.root) || ".") },
  );
  if (actions) {
    items.push("divider", { label: "Reveal in Finder", run: () => actions.reveal(path) });
    if (actions.openInTerminal) items.push({ label: "Open in Terminal", run: () => actions.openInTerminal?.(folder) });
  }

  const style = place ?? { left: menu.x, top: menu.y, visibility: "hidden" as const };
  return createPortal(
    <ul className="tmenu" ref={ref} role="menu" style={style}>
      {items.map((item, index) =>
        item === "divider" ? (
          <li key={`d${index}`} className="sep" role="separator" />
        ) : (
          <li
            key={item.label}
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              tree.setMenu(null);
              item.run();
            }}
          >
            {item.label}
          </li>
        ),
      )}
    </ul>,
    document.body,
  );
}

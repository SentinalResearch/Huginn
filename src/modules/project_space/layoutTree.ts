/**
 * `project_space` module: draws a list of planned file paths as a text tree.
 *
 * The plan keeps its files twice: `layoutFiles` (plain paths, for creating files) and `layout`
 * (the same files drawn as a tree, for people: the Plan screen's Layout box and PLAN.md).
 * This file turns the first into the second:
 *
 *   habit-tracker/
 *   ├ main.py
 *   ├ habits.py
 *   └ tests/
 *     └ test_habits.py
 *
 * Pure functions only; tested in layoutTree.test.ts.
 */

/** A folder or file in the tree. Children keep the order paths first appeared in. */
interface TreeNode {
  name: string;
  children: Map<string, TreeNode>;
  isFolder: boolean;
}

/** Adds one path ("tests/test_habits.py" or "docs/") under `root`, creating folders on the way. */
function addPath(root: TreeNode, path: string): void {
  const parts = path.split("/").filter(Boolean);
  let node = root;
  parts.forEach((part, index) => {
    // Every part but the last is a folder; the last is a folder only when the path ends in "/".
    const isFolder = index < parts.length - 1 || path.endsWith("/");
    let child = node.children.get(part);
    if (!child) {
      child = { name: part, children: new Map(), isFolder };
      node.children.set(part, child);
    }
    child.isFolder = child.isFolder || isFolder;
    node = child;
  });
}

/** Writes the lines under `node`. `prefix` carries the "│ " of open folders above. */
function drawChildren(node: TreeNode, prefix: string, lines: string[]): void {
  const children = [...node.children.values()];
  children.forEach((child, index) => {
    const last = index === children.length - 1;
    lines.push(`${prefix}${last ? "└" : "├"} ${child.name}${child.isFolder ? "/" : ""}`);
    drawChildren(child, prefix + (last ? "  " : "│ "), lines);
  });
}

/**
 * Draws planned paths as tree lines, starting with the project folder.
 *
 * @param rootName The project folder's name, for example "habit-tracker".
 * @param paths Relative paths; folders may end in "/".
 * @returns The lines; just the root line when there are no paths.
 */
export function layoutLines(rootName: string, paths: string[]): string[] {
  const root: TreeNode = { name: rootName, children: new Map(), isFolder: true };
  for (const path of paths) addPath(root, path);
  const lines = [`${rootName}/`];
  drawChildren(root, "", lines);
  return lines;
}

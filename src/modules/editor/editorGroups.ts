/**
 * `editor` module: editor groups, for seeing several files at once. A group is one editor with
 * its own row of tabs; groups sit side by side or one above the other, in a split layout from
 * the ui_kit module (splitLayout.ts), and their dividers can be dragged.
 *
 *   ┌ g1: [main.py] [utils.py] ┬ g2: [test_main.py] ┐
 *   │ code of utils.py         │ code of test_main.py│
 *   └──────────────────────────┴─────────────────────┘
 *
 * The same file may be open in two groups (split a file to see two places in it); both show
 * one Monaco model, so an edit in one appears in the other. The text of open files is not kept
 * here but in openFiles.ts; this file only knows which group shows which paths.
 *
 * Written as a pure reducer, like openFiles.ts: every change goes through
 * `editorGroupsReducer`, and editorGroups.test.ts shows each behaviour. No React or Tauri code.
 */
import { DropSide, LayoutNode, hasLeaf, isLayoutNode, leafIds, removeLeaf, resizeSplit, singleLeaf, splitLeaf } from "../ui_kit";

/** One editor with its tabs. */
export interface EditorGroup {
  /** "g1", "g2", …; also its pane id in the layout. */
  id: string;
  /** Absolute paths of its tabs, in tab order. */
  paths: string[];
  /** The tab in front, or null when the group has no tabs. */
  activePath: string | null;
}

/** All groups, how they are laid out, and which one has the keyboard. */
export interface EditorGroupsState {
  layout: LayoutNode;
  groups: Record<string, EditorGroup>;
  /** The group the person worked in last: files open here, ⌘S saves its file. */
  focusedId: string;
}

/** Everything that can happen to the groups. `groupId` defaults to the focused group. */
export type EditorGroupsAction =
  | { type: "opened"; path: string; groupId?: string }
  | { type: "selected"; path: string; groupId?: string }
  | { type: "closed"; path: string; groupId?: string }
  | { type: "closedEverywhere"; path: string }
  | { type: "split"; side: DropSide; groupId?: string }
  | { type: "moved"; path: string; fromGroupId: string; toGroupId: string; side: DropSide }
  | { type: "focused"; groupId: string }
  | { type: "resized"; splitId: string; index: number; boundary: number; minShare: number }
  | { type: "restored"; state: EditorGroupsState };

/** The first group's id. */
const FIRST_GROUP_ID = "g1";

/** One empty group. */
export const EMPTY_EDITOR_GROUPS: EditorGroupsState = {
  layout: singleLeaf(FIRST_GROUP_ID),
  groups: { [FIRST_GROUP_ID]: { id: FIRST_GROUP_ID, paths: [], activePath: null } },
  focusedId: FIRST_GROUP_ID,
};

/** The focused group. */
export function focusedGroup(state: EditorGroupsState): EditorGroup {
  return state.groups[state.focusedId];
}

/** Every path open in any group, each once, in group then tab order. */
export function openPaths(state: EditorGroupsState): string[] {
  const paths = leafIds(state.layout).flatMap((id) => state.groups[id]?.paths ?? []);
  return [...new Set(paths)];
}

/** How many groups show `path` (to know when closing its tab closes the file). */
export function groupsShowing(state: EditorGroupsState, path: string): number {
  return Object.values(state.groups).filter((group) => group.paths.includes(path)).length;
}

/** Returns the new groups state after `action`. Never changes `state` itself. */
export function editorGroupsReducer(state: EditorGroupsState, action: EditorGroupsAction): EditorGroupsState {
  switch (action.type) {
    case "opened":
      return openIn(state, action.groupId ?? state.focusedId, action.path);
    case "selected":
      return selectIn(state, action.groupId ?? state.focusedId, action.path);
    case "closed":
      return closeIn(state, action.groupId ?? state.focusedId, action.path);
    case "closedEverywhere":
      return Object.keys(state.groups).reduce((next, id) => (next.groups[id] ? closeIn(next, id, action.path) : next), state);
    case "split":
      return splitGroup(state, action.groupId ?? state.focusedId, action.side);
    case "moved":
      return moveTab(state, action);
    case "focused":
      return state.groups[action.groupId] ? { ...state, focusedId: action.groupId } : state;
    case "resized":
      return { ...state, layout: resizeSplit(state.layout, action.splitId, action.index, action.boundary, action.minShare) };
    case "restored":
      return isEditorGroupsState(action.state) ? action.state : state;
  }
}

/** Adds `path` to a group (if not there) and brings it forward; that group gets the focus. */
function openIn(state: EditorGroupsState, groupId: string, path: string): EditorGroupsState {
  const group = state.groups[groupId];
  if (!group) return state;
  const paths = group.paths.includes(path) ? group.paths : [...group.paths, path];
  return withGroup({ ...state, focusedId: groupId }, { ...group, paths, activePath: path });
}

/** Brings a tab of a group forward (and focuses the group). Unknown tabs change nothing. */
function selectIn(state: EditorGroupsState, groupId: string, path: string): EditorGroupsState {
  const group = state.groups[groupId];
  if (!group || !group.paths.includes(path)) return state;
  return withGroup({ ...state, focusedId: groupId }, { ...group, activePath: path });
}

/**
 * Removes a tab from a group. The tab to its right comes forward (or its left, if it was
 * last). A group left with no tabs goes away, unless it is the only one.
 */
function closeIn(state: EditorGroupsState, groupId: string, path: string): EditorGroupsState {
  const group = state.groups[groupId];
  if (!group) return state;
  const index = group.paths.indexOf(path);
  if (index === -1) return state;
  const paths = group.paths.filter((p) => p !== path);
  if (paths.length === 0 && Object.keys(state.groups).length > 1) return removeGroup(state, groupId);
  const activePath = group.activePath === path ? (paths[Math.min(index, paths.length - 1)] ?? null) : group.activePath;
  return withGroup(state, { ...group, paths, activePath });
}

/**
 * Opens a new group beside `groupId` on `side`, showing the same file (so the person sees two
 * places in it, or opens another file there). The new group gets the focus.
 */
function splitGroup(state: EditorGroupsState, groupId: string, side: DropSide): EditorGroupsState {
  const group = state.groups[groupId];
  if (!group) return state;
  const id = freshGroupId(state);
  const paths = group.activePath ? [group.activePath] : [];
  const layout = splitLeaf(state.layout, groupId, id, side);
  return { layout, groups: { ...state.groups, [id]: { id, paths, activePath: group.activePath } }, focusedId: id };
}

/**
 * A tab dragged from one group and dropped on another (or on an edge of its own group).
 * Dropped in the middle of a group: the tab moves into that group. Dropped on an edge: a new
 * group opens there with the tab. Either way the tab leaves the group it came from.
 */
function moveTab(state: EditorGroupsState, action: Extract<EditorGroupsAction, { type: "moved" }>): EditorGroupsState {
  const { path, fromGroupId, toGroupId, side } = action;
  const from = state.groups[fromGroupId];
  if (!from || !from.paths.includes(path) || !state.groups[toGroupId]) return state;
  if (side === "center") {
    if (fromGroupId === toGroupId) return selectIn(state, fromGroupId, path);
    return openIn(closeIn(state, fromGroupId, path), toGroupId, path);
  }
  // Splitting a group's only tab off its own edge would leave it where it was.
  if (fromGroupId === toGroupId && from.paths.length === 1) return state;
  const id = freshGroupId(state);
  const split: EditorGroupsState = {
    layout: splitLeaf(state.layout, toGroupId, id, side),
    groups: { ...state.groups, [id]: { id, paths: [path], activePath: path } },
    focusedId: id,
  };
  return { ...closeIn(split, fromGroupId, path), focusedId: id };
}

/** Takes a group out of the layout; the focus moves to the first group left. */
function removeGroup(state: EditorGroupsState, groupId: string): EditorGroupsState {
  const layout = removeLeaf(state.layout, groupId);
  if (!layout) return state;
  const groups = { ...state.groups };
  delete groups[groupId];
  const focusedId = state.focusedId === groupId ? leafIds(layout)[0] : state.focusedId;
  return { layout, groups, focusedId };
}

/** `state` with one group replaced. */
function withGroup(state: EditorGroupsState, group: EditorGroup): EditorGroupsState {
  return { ...state, groups: { ...state.groups, [group.id]: group } };
}

/** The smallest "gN" not in use. */
function freshGroupId(state: EditorGroupsState): string {
  let number = 1;
  while (state.groups[`g${number}`]) number++;
  return `g${number}`;
}

/**
 * A saved groups state matched to the files that are open now (`open`): tabs of files that
 * could not be reopened are dropped, empty groups go, an open file no group shows joins the
 * focused group (so no open file is ever out of sight), and a damaged save becomes one group
 * with every open file. Used when a project reopens.
 */
export function restoreGroups(saved: unknown, open: string[]): EditorGroupsState {
  const all: EditorGroupsState = {
    ...EMPTY_EDITOR_GROUPS,
    groups: { [FIRST_GROUP_ID]: { id: FIRST_GROUP_ID, paths: open, activePath: open[open.length - 1] ?? null } },
  };
  if (!isEditorGroupsState(saved)) return all;
  let state: EditorGroupsState = saved;
  for (const group of Object.values(saved.groups)) {
    for (const path of group.paths) if (!open.includes(path)) state = closeIn(state, group.id, path);
  }
  const shown = openPaths(state);
  for (const path of open) if (!shown.includes(path)) state = openIn(state, state.focusedId, path);
  return state;
}

/** True when `value` has the shape of a groups state whose groups match its layout. */
function isEditorGroupsState(value: unknown): value is EditorGroupsState {
  if (typeof value !== "object" || value === null) return false;
  const state = value as Partial<EditorGroupsState>;
  if (!isLayoutNode(state.layout) || typeof state.groups !== "object" || state.groups === null) return false;
  const ids = leafIds(state.layout);
  const groups = state.groups;
  const groupsMatch = ids.length === Object.keys(groups).length && ids.every((id) => groups[id]?.id === id && Array.isArray(groups[id].paths));
  return groupsMatch && typeof state.focusedId === "string" && hasLeaf(state.layout, state.focusedId);
}

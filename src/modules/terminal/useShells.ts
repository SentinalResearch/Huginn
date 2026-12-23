/**
 * `terminal` module: the shells in the Terminal tab. There is one at first; "New terminal"
 * puts another beside the one in use (⌥-click: underneath), and the person can drag a shell's
 * title onto another shell's edge to rearrange them, or drag the dividers to resize them.
 *
 * The layout is ui_kit's split layout (splitLayout.ts), with one pane per shell, so this file
 * only names shells and keeps track of which one is in use ("focused"): Run file, Stop,
 * Clear and the Mentor's reading of the terminal all go to that one.
 *
 * Used by TerminalSheet.tsx. No Tauri calls: each TerminalPanel starts and stops its own shell.
 */
import { useCallback, useState } from "react";
import { DropSide, LayoutNode, leafIds, moveLeaf, removeLeaf, resizeSplit, singleLeaf, splitLeaf } from "../ui_kit";

/** The shells and how they are laid out. */
export interface ShellsState {
  layout: LayoutNode;
  /** The shell commands go to. */
  focusedId: string;
  /** The number the next new shell gets ("zsh 3"); numbers are never reused while the panel lives. */
  nextNumber: number;
}

/** What the Terminal tab does with its shells. */
export interface ShellsHandle {
  state: ShellsState;
  /** Every shell's id, in reading order. */
  ids: string[];
  /** The label number of a shell: its id is "t3" → 3. */
  numberOf: (id: string) => number;
  /** Starts another shell beside the focused one (`side` "right" or "bottom") and focuses it. */
  addShell: (side: DropSide) => void;
  /** Stops a shell. The last one is replaced by a fresh shell, so the tab is never empty. */
  closeShell: (id: string) => void;
  focusShell: (id: string) => void;
  /** A shell's title dropped on another shell's side (see splitLayout's moveLeaf). */
  moveShell: (id: string, targetId: string, side: DropSide) => void;
  /** A divider between shells was dragged (ui_kit SplitView `onResize`). */
  resizeShells: (splitId: string, index: number, boundary: number, minShare: number) => void;
}

/** A shell's id from its number. */
function shellId(number: number): string {
  return `t${number}`;
}

/** One shell, "t1". */
const FIRST: ShellsState = { layout: singleLeaf(shellId(1)), focusedId: shellId(1), nextNumber: 2 };

/** Adds a shell beside the focused one. Pure. */
export function addShellTo(state: ShellsState, side: DropSide): ShellsState {
  const id = shellId(state.nextNumber);
  return { layout: splitLeaf(state.layout, state.focusedId, id, side), focusedId: id, nextNumber: state.nextNumber + 1 };
}

/** Removes a shell; the last one gives way to a fresh shell with a new number. Pure. */
export function closeShellIn(state: ShellsState, id: string): ShellsState {
  const layout = removeLeaf(state.layout, id);
  if (!layout) {
    const fresh = shellId(state.nextNumber);
    return { layout: singleLeaf(fresh), focusedId: fresh, nextNumber: state.nextNumber + 1 };
  }
  const focusedId = state.focusedId === id ? leafIds(layout)[0] : state.focusedId;
  return { ...state, layout, focusedId };
}

/** Keeps the Terminal tab's shells. State only; each shell's process belongs to its TerminalPanel. */
export function useShells(): ShellsHandle {
  const [state, setState] = useState<ShellsState>(FIRST);
  const addShell = useCallback((side: DropSide) => setState((now) => addShellTo(now, side)), []);
  const closeShell = useCallback((id: string) => setState((now) => closeShellIn(now, id)), []);
  const focusShell = useCallback((id: string) => setState((now) => (now.focusedId === id ? now : { ...now, focusedId: id })), []);
  const moveShell = useCallback(
    (id: string, targetId: string, side: DropSide) => setState((now) => ({ ...now, layout: moveLeaf(now.layout, id, targetId, side) })),
    [],
  );
  const resizeShells = useCallback(
    (splitId: string, index: number, boundary: number, minShare: number) =>
      setState((now) => ({ ...now, layout: resizeSplit(now.layout, splitId, index, boundary, minShare) })),
    [],
  );
  const numberOf = useCallback((id: string) => Number(id.slice(1)), []);
  return { state, ids: leafIds(state.layout), numberOf, addShell, closeShell, focusShell, moveShell, resizeShells };
}

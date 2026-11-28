/**
 * Code screen: carries out what another screen asked to see here (a `CodeRequest`, see
 * src/screens/types.ts), so links such as the Project screen's "Commit…", a failing test or
 * "Ask the mentor" land on the real place, not just on the Code screen.
 *
 * App.tsx keeps the latest request with an id; this hook acts once per new id. The actions it
 * needs (open the Commit page, a file, the Tests tab, the Mentor) are passed in by CodeScreen,
 * so the hook knows nothing about how those panels are drawn.
 */
import { useCallback, useEffect, useRef } from "react";
import type { CodeRequest } from "../types";

/** What the hook can do on the Code screen. Paths given to these are absolute. */
export interface CodeRequestActions {
  /** The project folder, to turn the request's relative paths into absolute ones. */
  root: string;
  openCommit: () => void;
  /** Opens a file, scrolled to a 1-based line when given. */
  openFile: (path: string, line?: number) => Promise<void>;
  /** Reads a file's text (for finding a test's `def` line). */
  readFile: (path: string) => Promise<string>;
  /** Opens the Terminal panel on its Tests tab. */
  showTests: () => void;
  /** Opens the Mentor with the cursor in its box, holding `question` when given. */
  askMentor: (question?: string) => void;
}

/**
 * Acts on `latest` when its id is new, and returns `show`, for the Code screen's own links to
 * the same places (a row in the Tests or Problems tab). The first value seen is acted on too, because the Code
 * screen is mounted per project: a request made just before it mounted must not be lost.
 * Side effects: whatever the actions do (opening panels and files).
 */
export function useCodeRequest(
  latest: { request: CodeRequest; id: number } | null,
  actions: CodeRequestActions,
): (request: CodeRequest) => void {
  const handled = useRef<number | null>(null);
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  useEffect(() => {
    if (!latest || handled.current === latest.id) return;
    handled.current = latest.id;
    void carryOut(latest.request, actionsRef.current);
  }, [latest]);

  return useCallback((request: CodeRequest) => void carryOut(request, actionsRef.current), []);
}

// One request, one destination. Kept apart from the hook so the switch reads on its own.
async function carryOut(request: CodeRequest, actions: CodeRequestActions): Promise<void> {
  const absolute = (relative: string) => `${actions.root.replace(/\/+$/, "")}/${relative}`;
  switch (request.kind) {
    case "commit":
      return actions.openCommit();
    case "tests":
      return actions.showTests();
    case "mentor":
      return actions.askMentor(request.question);
    case "file":
      return actions.openFile(absolute(request.path), request.line);
    case "test": {
      actions.showTests();
      const path = absolute(request.file);
      const text = await actions.readFile(path).catch(() => "");
      return actions.openFile(path, testDefinitionLine(text, request.name) ?? undefined);
    }
  }
}

/**
 * The 1-based line where test `name` is defined (`def name(` or `async def name(`), or null
 * when it cannot be found. `name` may carry pytest's extras, which are dropped first: a class
 * prefix ("TestHabits::test_add") and parameters ("test_add[2]"). No side effects.
 */
export function testDefinitionLine(text: string, name: string): number | null {
  const bare = (name.split("::").pop() ?? name).replace(/\[.*\]$/, "");
  const lines = text.split("\n");
  // A test is a function, possibly indented inside a class, possibly async.
  const pattern = new RegExp(`^\\s*(async\\s+)?def\\s+${escapeRegExp(bare)}\\s*\\(`);
  const index = lines.findIndex((line) => pattern.test(line));
  return index === -1 ? null : index + 1;
}

// Test names are plain identifiers, but escaping keeps a strange name from breaking the regex.
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

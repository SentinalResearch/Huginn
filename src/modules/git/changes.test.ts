/** Tests for changes.ts and commitMessage.ts: the words and lines the Commit page shows. */
import { describe, expect, it } from "vitest";
import type { FileChange } from "./api";
import { changesLabel, commitSummary, diffLines, failingTestsWarning, totals } from "./changes";
import { cleanCommitMessage, commitMessagePrompt } from "./commitMessage";

const change = (path: string, added: number, removed: number, diff = ""): FileChange => ({
  path,
  oldPath: null,
  kind: "M",
  added,
  removed,
  diff,
  binary: false,
});

describe("totals and labels", () => {
  const changes = [change("habits.py", 12, 2), change("storage.py", 4, 0), change("tests/test_habits.py", 18, 0)];

  it("adds up the lines", () => {
    expect(totals(changes)).toEqual({ added: 34, removed: 2 });
  });

  it("writes the header like the mockup", () => {
    expect(commitSummary(changes)).toBe("3 files · +34 −2");
    expect(changesLabel(1)).toBe("1 change");
    expect(changesLabel(3)).toBe("3 changes");
  });

  it("warns only when tests fail", () => {
    expect(failingTestsWarning(0)).toBeNull();
    expect(failingTestsWarning(1)).toBe("1 test is failing. You can commit work in progress, or fix it first.");
    expect(failingTestsWarning(2)).toMatch(/^2 tests are failing/);
  });
});

describe("diffLines", () => {
  const diff = [
    "diff --git a/habits.py b/habits.py",
    "index 1111111..2222222 100644",
    "--- a/habits.py",
    "+++ b/habits.py",
    "@@ -4,2 +4,3 @@ def load():",
    " x = 1",
    "-y = 2",
    "+y = 3",
    "+z = 4",
    "\\ No newline at end of file",
  ].join("\n");

  it("drops git's headers and marks each line", () => {
    expect(diffLines(diff)).toEqual([
      { kind: "h", text: "line 4 · def load():" },
      { kind: "c", text: "  x = 1" },
      { kind: "d", text: "- y = 2" },
      { kind: "a", text: "+ y = 3" },
      { kind: "a", text: "+ z = 4" },
    ]);
  });

  it("stops at the line limit and says how much is left", () => {
    const lines = diffLines(diff, 2);
    expect(lines).toHaveLength(3);
    expect(lines[2]).toEqual({ kind: "h", text: "… 4 more lines" });
  });
});

describe("commit messages from the mentor", () => {
  it("sends the diff with each file's letter", () => {
    const [, user] = commitMessagePrompt([change("habits.py", 1, 0, "+def add_checkin(name):")]);
    expect(user.content).toContain("M habits.py\n+def add_checkin(name):");
  });

  it("keeps a subject and one body line", () => {
    expect(cleanCommitMessage("Save a habit check-in\n\nAdds add_checkin() and a test for it.")).toBe(
      "Save a habit check-in\n\nAdds add_checkin() and a test for it.",
    );
  });

  it("removes labels, quotes, fences and the full stop on the subject", () => {
    const answer = '```\nSubject: "Save a habit check-in."\nBody: Adds add_checkin().\nExtra line\n```';
    expect(cleanCommitMessage(answer)).toBe("Save a habit check-in\n\nAdds add_checkin().");
  });

  it("is empty when the model said nothing useful", () => {
    expect(cleanCommitMessage("  \n```\n```")).toBe("");
  });
});

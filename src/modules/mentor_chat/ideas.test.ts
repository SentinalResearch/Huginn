/** Tests for ideas.ts: when to ask for "Another way", and trusting the model's answer. */
import { describe, expect, it } from "vitest";
import { IDEA_INTERVAL_MS, changedRange, dedent, dropsNeededCode, enclosingFunction, locateLines, matchIndent, parseIdea, shouldAskForIdea } from "./ideas";

const FILE = [
  "import json",
  "",
  "HABITS_FILE = 'habits.json'",
  "",
  "",
  "",
  "def load_habits():",
  "    with open(HABITS_FILE) as f:",
  "        return json.load(f)",
  "",
  "def main():",
  "    print(load_habits())",
].join("\n");

describe("shouldAskForIdea", () => {
  const gate = { path: "/p/habits.py", text: FILE, lastAskedAt: 0, ideaShowing: false, testsFailing: false, now: IDEA_INTERVAL_MS * 10 };

  it("asks for a real Python file", () => {
    expect(shouldAskForIdea(gate)).toBe(true);
  });

  it("skips other languages, tiny files, a recent ask, and while an idea shows", () => {
    expect(shouldAskForIdea({ ...gate, path: "/p/README.md" })).toBe(false);
    expect(shouldAskForIdea({ ...gate, text: "x = 1\n\n" })).toBe(false);
    expect(shouldAskForIdea({ ...gate, lastAskedAt: gate.now - 1000 })).toBe(false);
    expect(shouldAskForIdea({ ...gate, ideaShowing: true })).toBe(false);
    // While a test fails, a "better way" would be the fix in disguise.
    expect(shouldAskForIdea({ ...gate, testsFailing: true })).toBe(false);
  });
});

describe("changedRange", () => {
  it("finds the lines that were written", () => {
    expect(changedRange("a\nb\nc", "a\nB\nB2\nc")).toEqual({ from: 2, to: 3 });
  });

  it("is null when nothing was written", () => {
    expect(changedRange("a\nb", "a\nb")).toBeNull();
    expect(changedRange("a\nb\nc", "a\nc")).toBeNull();
  });
});

describe("matchIndent and enclosingFunction", () => {
  it("puts back indentation a model dropped", () => {
    expect(matchIndent(["path = Path(f)", "if x:", "    return {}"], "    with open(f):")).toEqual(["    path = Path(f)", "    if x:", "        return {}"]);
  });

  it("names the function a line sits in", () => {
    const lines = FILE.split("\n");
    expect(enclosingFunction(lines, 8)).toBe("load_habits");
    expect(enclosingFunction(lines, 7)).toBe("load_habits");
    expect(enclosingFunction(lines, 3)).toBe("");
  });
});

describe("parseIdea", () => {
  const answer = 'Sure!\n```json\n{"found": true, "fromLine": 8, "toLine": 9, "newCode": "path = Path(HABITS_FILE)\\nif not path.exists():\\n    return {}\\nreturn json.loads(path.read_text())", "why": "Yours crashes before `habits.json` exists."}\n```';

  it("reads a fenced answer and takes the old lines from the file", () => {
    const idea = parseIdea(answer, "/p/habits.py", FILE, { from: 8, to: 9 });
    expect(idea).toMatchObject({ fromLine: 8, toLine: 9, functionName: "load_habits", why: "Yours crashes before `habits.json` exists." });
    expect(idea?.oldLines).toEqual(["    with open(HABITS_FILE) as f:", "        return json.load(f)"]);
    expect(idea?.newLines[0]).toBe("    path = Path(HABITS_FILE)");
    expect(idea?.newLines[2]).toBe("        return {}");
  });

  it("refuses nothing found, bad JSON, bad lines, and ideas away from the change", () => {
    expect(parseIdea('{"found": false}', "/p/habits.py", FILE, null)).toBeNull();
    expect(parseIdea("no idea", "/p/habits.py", FILE, null)).toBeNull();
    expect(parseIdea('{"found": true, "fromLine": 40, "toLine": 41, "newCode": "x", "why": "y"}', "/p/habits.py", FILE, null)).toBeNull();
    expect(parseIdea(answer, "/p/habits.py", FILE, { from: 1, to: 1 })).toBeNull();
  });

  it("refuses an idea that drops a return (seen in testing: streak() lost `return count`)", () => {
    const dropped = '{"found": true, "fromLine": 8, "toLine": 9, "newCode": "    with open(HABITS_FILE) as f:\\n        json.load(f)", "why": "shorter"}';
    expect(parseIdea(dropped, "/p/habits.py", FILE, null)).toBeNull();
  });

  it("refuses an idea that changes nothing", () => {
    const same = '{"found": true, "fromLine": 12, "toLine": 12, "newCode": "    print(load_habits())", "why": "same"}';
    expect(parseIdea(same, "/p/habits.py", FILE, null)).toBeNull();
  });
});

describe("dropsNeededCode", () => {
  it("counts return, yield, raise, def and class statements", () => {
    expect(dropsNeededCode(["    count += 1", "    return count"], ["    count += 1"])).toBe(true);
    expect(dropsNeededCode(["    if x:", "        raise ValueError()"], ["    assert x"])).toBe(true);
    expect(dropsNeededCode(["    for h in habits:", "        total += h", "    return total"], ["    return sum(habits)"])).toBe(false);
  });
});

describe("dedent", () => {
  it("removes only the shared indentation", () => {
    expect(dedent(["    a", "        b", "", "    c"])).toEqual(["a", "    b", "", "c"]);
  });
});

describe("locateLines (what Apply replaces)", () => {
  const saved = ["def load():", "    f = open(p)", "    data = json.load(f)", "    f.close()", "    return data"];
  const old = saved.slice(1, 4);

  it("finds the lines where the idea says they are", () => {
    expect(locateLines(saved.join("\n"), old, 2)).toEqual({ fromLine: 2, toLine: 4 });
  });

  it("follows the lines when the person added code above them after the save", () => {
    const moved = ["import json", "", ...saved].join("\n");
    expect(locateLines(moved, old, 2)).toEqual({ fromLine: 4, toLine: 6 });
  });

  it("gives null when the lines were edited after the save, so nothing is overwritten", () => {
    const edited = saved.map((line) => line.replace("open(p)", "open(path)")).join("\n");
    expect(locateLines(edited, old, 2)).toBeNull();
  });

  it("picks the copy nearest the saved place when the lines appear twice", () => {
    const twice = [...saved, "", ...saved].join("\n");
    expect(locateLines(twice, old, 8)).toEqual({ fromLine: 8, toLine: 10 });
  });
});

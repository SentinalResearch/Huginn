/** Tests for composerTokens.ts: what "@" and "/" do in the Mentor's composer. */
import { describe, expect, it } from "vitest";
import { attachmentBlock, mentionedPaths, parseCommand, replaceTrigger, triggerAt } from "./composerTokens";

describe("triggerAt", () => {
  it("sees a file mention being typed", () => {
    expect(triggerAt("look at @uti", 12)).toEqual({ kind: "@", query: "uti", start: 8 });
    expect(triggerAt("@", 1)).toEqual({ kind: "@", query: "", start: 0 });
  });

  it("sees a command only at the start of the message", () => {
    expect(triggerAt("/he", 3)).toEqual({ kind: "/", query: "he", start: 0 });
    expect(triggerAt("why /he", 7)).toBeNull();
  });

  it("ignores an @ inside a word, like an email", () => {
    expect(triggerAt("me@home", 7)).toBeNull();
  });
});

describe("replaceTrigger", () => {
  it("puts the picked file in place of what was typed, plus a space", () => {
    expect(replaceTrigger("look at @uti please", 8, 12, "@", "utils/helpers.py")).toEqual({ text: "look at @utils/helpers.py  please", caret: 26 });
  });
});

describe("mentionedPaths", () => {
  it("lists each mentioned file once, without trailing punctuation", () => {
    expect(mentionedPaths("compare @main.py and @utils/x.py. Also @main.py")).toEqual(["main.py", "utils/x.py"]);
  });
});

describe("parseCommand", () => {
  it("splits a known command from the rest", () => {
    expect(parseCommand("/hint why does it fail?")).toEqual({ name: "hint", rest: "why does it fail?" });
    expect(parseCommand("/CLEAR")).toEqual({ name: "clear", rest: "" });
  });

  it("leaves other text alone", () => {
    expect(parseCommand("/unknown x")).toBeNull();
    expect(parseCommand("what is /hint")).toBeNull();
  });
});

describe("attachmentBlock", () => {
  it("adds each file in a code block and cuts very long ones", () => {
    const block = attachmentBlock([{ path: "a.py", text: "x = 1\n".repeat(500) }], 300);
    expect(block).toContain("The file a.py that I mentioned:");
    expect(block).toContain("the rest is not shown");
    expect(attachmentBlock([{ path: "a.py", text: "x = 1" }], 0)).toContain("no room to include it");
  });
});

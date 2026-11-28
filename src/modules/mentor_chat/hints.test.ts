/** Tests for hints.ts and modelJson.ts: reading the hint ladder. */
import { describe, expect, it } from "vitest";
import { parseHints } from "./hints";

describe("parseHints", () => {
  it("reads four hints, even inside a code fence", () => {
    const answer = '```json\n{"hints": ["What happens the first time?", "Look at `dict.setdefault`.", "e.g. `d.setdefault(k, [])`", "Use setdefault on line 16."]}\n```';
    expect(parseHints(answer)).toEqual(["What happens the first time?", "Look at `dict.setdefault`.", "e.g. `d.setdefault(k, [])`", "Use setdefault on line 16."]);
  });

  it("refuses a short ladder or text that is not JSON", () => {
    expect(parseHints('{"hints": ["only one"]}')).toBeNull();
    expect(parseHints("Try a dictionary.")).toBeNull();
    expect(parseHints('{"hints": "not a list"}')).toBeNull();
  });
});

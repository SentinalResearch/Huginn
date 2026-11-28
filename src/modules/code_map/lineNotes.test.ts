/** Tests for lineNotes.ts: reading the Mentor's notes and caching them per function version. */
import { describe, expect, it } from "vitest";
import { cacheNotes, cachedNotes, notesKey, parseLineNotes } from "./lineNotes";
import { fakeStorage, habitMap } from "./fixtures.test-helpers";

const checkin = habitMap.functions.find((f) => f.name === "add_checkin")!;

describe("parseLineNotes", () => {
  it("reads a list of notes, even wrapped in a fence", () => {
    const answer = '```json\n{"summary": "Saves today.", "notes": [{"line": 18, "note": "Gets the habits."}, {"line": 99, "note": "outside"}]}\n```';
    expect(parseLineNotes(answer, checkin)).toEqual({ summary: "Saves today.", notes: { 18: "Gets the habits." } });
  });

  it("reads notes given as an object, and skips thinking", () => {
    const answer = '<think>{maybe}</think>{"summary": "", "notes": {"20": "Adds the date."}}';
    expect(parseLineNotes(answer, checkin)).toEqual({ summary: "", notes: { 20: "Adds the date." } });
  });

  it("gives null for an answer without notes", () => {
    expect(parseLineNotes("I can't help with that.", checkin)).toBeNull();
    expect(parseLineNotes('{"summary": ""}', checkin)).toBeNull();
  });
});

describe("the cache", () => {
  it("keeps notes until the function changes", () => {
    const storage = fakeStorage();
    cacheNotes(storage, checkin, { summary: "Saves today.", notes: {} });
    expect(cachedNotes(storage, checkin)?.summary).toBe("Saves today.");
    const edited = { ...checkin, source: checkin.source + "\n    return True" };
    expect(notesKey(edited)).not.toBe(notesKey(checkin));
    expect(cachedNotes(storage, edited)).toBeNull();
  });
});

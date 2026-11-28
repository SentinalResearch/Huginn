/** Tests for suggestions.ts: remembering accepted ghost text and showing who wrote a function. */
import { describe, expect, it } from "vitest";
import { authorshipOf, rememberSuggestion, suggestedLinesOf } from "./suggestions";
import { fakeStorage, habitMap } from "./fixtures.test-helpers";

const checkin = habitMap.functions.find((f) => f.name === "add_checkin")!;

describe("suggestions", () => {
  it("marks lines that match an accepted suggestion", () => {
    const storage = fakeStorage();
    rememberSuggestion(storage, "/p", "habits.py", "    today = date.today().isoformat()", "date.today().isoformat()");
    const authorship = authorshipOf(checkin, suggestedLinesOf(storage, "/p", "habits.py"));
    expect([...authorship.suggested]).toEqual([19]);
    expect(authorship.youPercent).toBeGreaterThan(50);
    expect(authorship.youPercent).toBeLessThan(100);
  });

  it("keeps projects and files apart, and ignores tiny lines", () => {
    const storage = fakeStorage();
    rememberSuggestion(storage, "/other", "habits.py", "    save(habits)", "save(habits)");
    rememberSuggestion(storage, "/p", "habits.py", "pass", "pass");
    expect(suggestedLinesOf(storage, "/p", "habits.py")).toEqual([]);
    expect(authorshipOf(checkin, []).youPercent).toBe(100);
  });
});

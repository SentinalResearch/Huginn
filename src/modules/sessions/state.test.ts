/** Tests for state.ts. */
import { describe, expect, it } from "vitest";
import { formatWorked } from "./state";

describe("formatWorked", () => {
  it("reads like the mockup's '2 h 10 min'", () => {
    expect(formatWorked(20)).toBe("under a minute");
    expect(formatWorked(45 * 60)).toBe("45 min");
    expect(formatWorked(2 * 3600 + 10 * 60)).toBe("2 h 10 min");
    expect(formatWorked(3600)).toBe("1 h");
  });
});

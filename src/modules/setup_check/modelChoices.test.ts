/**
 * Tests for modelChoices.ts: which Mentor model fits which Mac.
 */
import { describe, expect, it } from "vitest";
import { MENTOR_CHOICES, fits, formatMemory, recommendedMentor } from "./modelChoices";

const GIB = 2 ** 30;

describe("Mentor model choices", () => {
  it("recommend the biggest model that fits", () => {
    expect(recommendedMentor(8 * GIB).model).toBe("qwen2.5-coder:3b");
    expect(recommendedMentor(16 * GIB).model).toBe("qwen2.5-coder:7b");
    expect(recommendedMentor(64 * GIB).model).toBe("qwen2.5-coder:14b");
  });

  it("stay light when the memory is unknown", () => {
    expect(recommendedMentor(null)).toBe(MENTOR_CHOICES[0]);
    expect(fits(MENTOR_CHOICES[1], null)).toBe(false);
  });

  it("mark the big model as too big for 16 GB", () => {
    expect(fits(MENTOR_CHOICES[2], 16 * GIB)).toBe(false);
  });

  it("write memory the way macOS does", () => {
    expect(formatMemory(17179869184)).toBe("16 GB");
  });
});

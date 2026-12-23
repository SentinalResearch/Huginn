/**
 * Tests for pullProgress.ts: how a model download's progress lines become one bar.
 */
import { describe, expect, it } from "vitest";
import type { PullEvent } from "./api";
import { EMPTY_PULL, addPullEvent, pullFraction, pullLabel } from "./pullProgress";

/** A progress line, as Rust sends it. */
function line(status: string, digest = "", completed: number | null = null, total: number | null = null): PullEvent {
  return { requestId: "r1", status, digest, completed, total };
}

describe("a model download's progress", () => {
  it("has no known end before Ollama sends a size", () => {
    const state = addPullEvent(EMPTY_PULL, line("pulling manifest"));
    expect(pullFraction(state)).toBeNull();
    expect(pullLabel(state)).toBe("pulling manifest");
  });

  it("adds layers up, so a new layer does not send the bar back to 0", () => {
    let state = addPullEvent(EMPTY_PULL, line("pulling a", "a", 900e6, 900e6));
    state = addPullEvent(state, line("pulling b", "b", 0, 100e6));
    expect(pullFraction(state)).toBeCloseTo(0.9);
    expect(pullLabel(state)).toBe("900 MB of 1.0 GB");
  });

  it("says 0 MB at the very start of a layer", () => {
    const state = addPullEvent(EMPTY_PULL, line("pulling a", "a", 0, 2e9));
    expect(pullLabel(state)).toBe("0 MB of 2.0 GB");
  });

  it("shows Ollama's words once every byte is in", () => {
    let state = addPullEvent(EMPTY_PULL, line("pulling a", "a", 5, 5));
    state = addPullEvent(state, line("verifying sha256 digest"));
    expect(pullFraction(state)).toBe(1);
    expect(pullLabel(state)).toBe("verifying sha256 digest");
  });
});

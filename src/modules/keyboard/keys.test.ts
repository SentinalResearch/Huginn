/** Tests for keys.ts: reading and writing ⌘ shortcuts. */
import { describe, expect, it } from "vitest";
import { combo, comboFromEvent, formatCombo, sameCombo } from "./keys";

/** Helper: a key event with ⌘ held unless told otherwise. */
function press(key: string, code: string, extra: Partial<KeyboardEvent> = {}) {
  return { key, code, metaKey: true, ctrlKey: false, shiftKey: false, altKey: false, ...extra };
}

describe("comboFromEvent", () => {
  it("reads ⌘ shortcuts from the physical key, so Option and Shift don't change the letter", () => {
    expect(comboFromEvent(press("F", "KeyF", { shiftKey: true }))).toEqual({ key: "f", shift: true, alt: false });
    expect(comboFromEvent(press("ƒ", "KeyF", { altKey: true }))).toEqual({ key: "f", shift: false, alt: true });
    expect(comboFromEvent(press("`", "Backquote"))).toEqual({ key: "`", shift: false, alt: false });
  });

  it("is null without ⌘, or for a modifier alone", () => {
    expect(comboFromEvent(press("f", "KeyF", { metaKey: false }))).toBeNull();
    expect(comboFromEvent(press("Shift", "ShiftLeft", { shiftKey: true }))).toBeNull();
  });
});

describe("formatCombo and combo", () => {
  it("writes shortcuts like Mac menus do", () => {
    expect(formatCombo(combo("shift+f"))).toBe("⇧⌘F");
    expect(formatCombo(combo("alt+shift+f"))).toBe("⌥⇧⌘F");
    expect(formatCombo(combo("`"))).toBe("⌘`");
  });

  it("compares by keys", () => {
    expect(sameCombo(combo("shift+f"), { key: "f", shift: true, alt: false })).toBe(true);
    expect(sameCombo(combo("f"), combo("shift+f"))).toBe(false);
    expect(sameCombo(null, combo("f"))).toBe(false);
  });
});

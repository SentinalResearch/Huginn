/** Tests for journeyKeys.ts, with the events a Mac keyboard sends. */
import { expect, it } from "vitest";
import { KeyPress, journeyKey } from "./journeyKeys";

const press = (changes: Partial<KeyPress>): KeyPress => ({ key: "", code: "", altKey: false, metaKey: false, ctrlKey: false, shiftKey: false, ...changes });

it("knows ⌥/ as a Mac sends it, and by character on other layouts", () => {
  expect(journeyKey(press({ key: "÷", code: "Slash", altKey: true }))).toBe("Explain");
  expect(journeyKey(press({ key: "/", code: "Digit7", altKey: true, shiftKey: true }))).toBe("Explain");
  expect(journeyKey(press({ key: "Dead", code: "Slash", altKey: true }))).toBe("Explain");
});

it("leaves a plain / and other Option keys alone", () => {
  expect(journeyKey(press({ key: "/", code: "Slash" }))).toBeNull();
  expect(journeyKey(press({ key: "å", code: "KeyA", altKey: true }))).toBeNull();
});

it("tells Enter, ⌘⏎ and the list keys apart", () => {
  expect(journeyKey(press({ key: "Enter" }))).toBe("Enter");
  expect(journeyKey(press({ key: "Enter", metaKey: true }))).toBe("Run");
  expect(journeyKey(press({ key: "Tab" }))).toBe("Tab");
  expect(journeyKey(press({ key: "Tab", shiftKey: true }))).toBeNull();
  expect(journeyKey(press({ key: "ArrowDown" }))).toBe("Down");
});

/** Tests for testDefinitionLine in useCodeRequest.ts: finding where a failing test is written. */
import { describe, expect, it } from "vitest";
import { testDefinitionLine } from "./useCodeRequest";

const source = ["import habits", "", "def test_add():", "    pass", "", "class TestStreaks:", "    async def test_count(self):", "        pass"].join("\n");

describe("testDefinitionLine", () => {
  it("finds a plain test function", () => {
    expect(testDefinitionLine(source, "test_add")).toBe(3);
  });

  it("finds a method in a class, given pytest's Class::name form", () => {
    expect(testDefinitionLine(source, "TestStreaks::test_count")).toBe(7);
  });

  it("drops pytest's parameters", () => {
    expect(testDefinitionLine(source, "test_add[2-3]")).toBe(3);
  });

  it("returns null when the test is not in the file", () => {
    expect(testDefinitionLine(source, "test_missing")).toBeNull();
  });
});

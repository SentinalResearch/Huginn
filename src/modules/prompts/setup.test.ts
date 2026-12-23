/** Tests for setup.ts: what the Setup check sends the Mentor. */
import { expect, it } from "vitest";
import { setupExplainPrompt, setupHelloPrompt } from "./setup";

it("says hello as the person", () => {
  expect(setupHelloPrompt().map((message) => message.role)).toEqual(["system", "user"]);
  expect(setupHelloPrompt()[1].content).toBe("hello");
});

it("names the line to explain", () => {
  expect(setupExplainPrompt('print("Hi")')[1].content).toContain('`print("Hi")`');
});

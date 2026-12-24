/** Tests for modelJson.ts: closing brackets a model forgot. More slips are tested in planDraft.test.ts. */
import { describe, expect, it } from "vitest";
import { extractJsonObject } from "./modelJson";

const WHOLE = { milestones: [{ name: "Email", tasks: [{ title: "Send [one]", files: ["a.py"] }] }] };

describe("a reply with missing closing brackets", () => {
  it.each([
    ["the last one", '{"milestones": [{"name": "Email", "tasks": [{"title": "Send [one]", "files": ["a.py"]}]}]'],
    ["one in the middle", '{"milestones": [{"name": "Email", "tasks": [{"title": "Send [one]", "files": ["a.py"]}]}}'],
    ["the last two, after a comma", '{"milestones": [{"name": "Email", "tasks": [{"title": "Send [one]", "files": ["a.py"]}]},'],
    ["one, inside a code fence", '```json\n{"milestones": [{"name": "Email", "tasks": [{"title": "Send [one]", "files": ["a.py"]}]}]\n```'],
  ])("is read when it lacks %s", (_what, reply) => {
    expect(extractJsonObject(reply)).toEqual(WHOLE);
  });

  it("is not read when the reply was cut off in the middle", () => {
    expect(extractJsonObject('{"milestones": [{"name": "Email", "tasks": [{"title": "Se')).toBeNull();
  });
});

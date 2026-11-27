/** Tests for recentProjects.ts. */
import { describe, expect, it } from "vitest";
import { MAX_RECENT, addRecent, describeWhen } from "./recentProjects";

describe("addRecent", () => {
  it("puts the newest project first and does not repeat it", () => {
    const list = addRecent(addRecent([], "/a", 1), "/b", 2);
    expect(addRecent(list, "/a", 3).map((p) => p.path)).toEqual(["/a", "/b"]);
  });

  it("keeps at most MAX_RECENT projects", () => {
    let list: ReturnType<typeof addRecent> = [];
    for (let i = 0; i < MAX_RECENT + 3; i++) list = addRecent(list, `/p${i}`, i);
    expect(list).toHaveLength(MAX_RECENT);
  });
});

describe("describeWhen", () => {
  const now = new Date(2026, 10, 27, 20, 0).getTime();

  it("says Today and Yesterday", () => {
    expect(describeWhen(now - 60_000, now)).toBe("Today");
    expect(describeWhen(now - 24 * 60 * 60 * 1000, now)).toBe("Yesterday");
  });

  it("shows a short date for older projects", () => {
    expect(describeWhen(new Date(2026, 10, 12).getTime(), now)).toBe("Nov 12");
  });
});

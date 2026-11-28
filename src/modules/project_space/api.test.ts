/**
 * Tests for api.ts: loading and saving the plan files, with the Tauri commands replaced by an
 * in-memory folder. They show the difference between "no plan yet" and "a plan we can't read".
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

/** The fake project folder: path → file text. */
const disk = new Map<string, string>();
/** How long each write takes, in ms, by the order writes start (0, 1, 2, …); 0 when not set. */
let writeDelays: number[] = [];
let writesStarted = 0;

vi.mock("@tauri-apps/api/core", () => ({
  invoke: async (command: string, args: Record<string, string>) => {
    if (command === "read_file") {
      const text = disk.get(args.path);
      if (text === undefined) throw new Error(`Cannot read ${args.path}`);
      return text;
    }
    if (command === "write_file") {
      await new Promise((resolve) => setTimeout(resolve, writeDelays[writesStarted++] ?? 0));
      return void disk.set(args.path, args.contents);
    }
    if (command === "list_dir") {
      const prefix = args.path + "/";
      return [...disk.keys()].filter((p) => p.startsWith(prefix)).map((p) => ({ name: p.slice(prefix.length), path: p, isDir: false }));
    }
    if (command === "rename_path") {
      disk.set(args.to, disk.get(args.from) ?? "");
      return void disk.delete(args.from);
    }
    throw new Error(`unexpected command ${command}`);
  },
}));

import { PlanUnreadableError, loadPlan, savePlan, setBrokenPlanAside } from "./api";
import { emptyPlan } from "./plan";

beforeEach(() => {
  disk.clear();
  writeDelays = [];
  writesStarted = 0;
});

describe("loadPlan", () => {
  it("gives null for a folder without a plan", async () => {
    expect(await loadPlan("/p")).toBeNull();
  });

  it("reads a saved plan", async () => {
    await savePlan("/p", { ...emptyPlan("habits", new Date()), title: "Habits" });
    expect((await loadPlan("/p"))?.title).toBe("Habits");
  });

  it("throws, instead of saying 'no plan', when the plan file is cut short", async () => {
    const text = JSON.stringify(emptyPlan("habits", new Date()));
    disk.set("/p/project.plan.json", text.slice(0, 30));
    await expect(loadPlan("/p")).rejects.toBeInstanceOf(PlanUnreadableError);
  });
});

describe("setBrokenPlanAside", () => {
  it("keeps the unreadable file under a dated name, so a new plan can't replace it", async () => {
    disk.set("/p/project.plan.json", "{ not json");
    const name = await setBrokenPlanAside("/p", new Date(2026, 10, 28, 14, 30, 5));
    expect(name).toBe("project.plan.broken-2026-11-28-143005.json");
    expect(disk.get("/p/" + name)).toBe("{ not json");
    expect(await loadPlan("/p")).toBeNull();
  });
});

describe("savePlan", () => {
  it("runs quick saves one after another, so PLAN.md matches project.plan.json", async () => {
    const one = { ...emptyPlan("habits", new Date()), title: "Version one" };
    const two = { ...emptyPlan("habits", new Date()), title: "Version two" };
    // The first save's PLAN.md write is slow (the disk is busy).
    writeDelays = [0, 30];
    const first = savePlan("/p", one);
    const second = savePlan("/p", two);
    await Promise.all([first, second]);
    expect(JSON.parse(disk.get("/p/project.plan.json") ?? "").title).toBe("Version two");
    expect(disk.get("/p/PLAN.md")).toContain("Version two");
  });

  it("still saves after an earlier save failed", async () => {
    const failing = savePlan("/p", null as never); // JSON.stringify(null) works, planToMarkdown(null) throws
    await expect(failing).rejects.toThrow();
    await savePlan("/p", { ...emptyPlan("habits", new Date()), title: "After" });
    expect(disk.get("/p/PLAN.md")).toContain("After");
  });
});

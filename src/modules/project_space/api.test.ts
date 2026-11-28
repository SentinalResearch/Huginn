/**
 * Tests for api.ts: loading and saving the plan files, with the Tauri commands replaced by an
 * in-memory folder. They show the difference between "no plan yet" and "a plan we can't read".
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

/** The fake project folder: path → file text. */
const disk = new Map<string, string>();

vi.mock("@tauri-apps/api/core", () => ({
  invoke: async (command: string, args: Record<string, string>) => {
    if (command === "read_file") {
      const text = disk.get(args.path);
      if (text === undefined) throw new Error(`Cannot read ${args.path}`);
      return text;
    }
    if (command === "write_file") return void disk.set(args.path, args.contents);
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

beforeEach(() => disk.clear());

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

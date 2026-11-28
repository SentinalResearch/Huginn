/** Tests for newFilePath.ts. */
import { describe, expect, it } from "vitest";
import { checkNewFilePath } from "./newFilePath";

describe("checkNewFilePath", () => {
  it("accepts names and paths inside the project, cleaned up", () => {
    expect(checkNewFilePath(" helpers.py ")).toEqual({ ok: true, path: "helpers.py" });
    expect(checkNewFilePath("./utils//helpers.py")).toEqual({ ok: true, path: "utils/helpers.py" });
  });

  it("refuses empty names, absolute paths, .. and folder names", () => {
    expect(checkNewFilePath("  ").ok).toBe(false);
    expect(checkNewFilePath("/etc/x.py").ok).toBe(false);
    expect(checkNewFilePath("../x.py").ok).toBe(false);
    expect(checkNewFilePath("utils/").ok).toBe(false);
  });
});

/** Tests for languages.ts. */
import { describe, expect, it } from "vitest";
import { languageFor } from "./languages";

describe("languageFor", () => {
  it("knows Python files", () => {
    expect(languageFor("main.py")).toBe("python");
  });

  it("ignores letter case in the extension", () => {
    expect(languageFor("README.MD")).toBe("markdown");
  });

  it("falls back to plain text for unknown or missing extensions", () => {
    expect(languageFor("data.xyz")).toBe("plaintext");
    expect(languageFor("Makefile")).toBe("plaintext");
    expect(languageFor(".gitignore")).toBe("plaintext");
  });
});

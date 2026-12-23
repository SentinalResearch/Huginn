/**
 * `ui_kit` module: picks the picture shown before a file's name (drawn by FileIcon.tsx).
 *
 * The rules are a short version of opencode's (packages/ui/src/components/file-icons), for the
 * files a Python project holds. Everything else gets the plain document.
 *
 * Pure function only; tested in fileIconFor.test.ts.
 */

/** The pictures there are, named after their files in fileIcons/. */
export type FileIconName =
  | "python" | "markdown" | "json" | "toml" | "yaml" | "document" | "git" | "readme" | "table" | "database"
  | "html" | "css" | "javascript" | "typescript" | "image" | "console" | "jupyter" | "tune";

/** Whole file names that say more than their ending does. */
const BY_NAME: Record<string, FileIconName> = {
  "readme.md": "readme",
  "requirements.txt": "python", "pyproject.toml": "python", pipfile: "python",
  ".gitignore": "git", ".gitattributes": "git",
  ".env": "tune",
};

/** File endings, without the dot. */
const BY_ENDING: Record<string, FileIconName> = {
  py: "python", pyi: "python", ipynb: "jupyter",
  md: "markdown", json: "json", toml: "toml", yaml: "yaml", yml: "yaml",
  cfg: "tune", ini: "tune", env: "tune",
  csv: "table", tsv: "table", xlsx: "table",
  db: "database", sqlite: "database", sqlite3: "database", sql: "database",
  html: "html", css: "css", js: "javascript", ts: "typescript",
  png: "image", jpg: "image", jpeg: "image", gif: "image", svg: "image", webp: "image",
  sh: "console", zsh: "console",
};

/** The picture for a file name, for example "habits.py" gives "python". */
export function fileIconFor(name: string): FileIconName {
  const lower = name.toLowerCase();
  const ending = lower.slice(lower.lastIndexOf(".") + 1);
  return BY_NAME[lower] ?? (lower.includes(".") ? BY_ENDING[ending] : undefined) ?? "document";
}

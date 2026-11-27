/**
 * `editor` module: picks Monaco's syntax highlighting language from a file name.
 *
 * Pure function, tested in languages.test.ts. Python is the language the MVP is built for;
 * the others are common files in a Python project.
 */

/** File extension (lower case, no dot) to Monaco language id. */
const LANGUAGE_BY_EXTENSION: Record<string, string> = {
  py: "python",
  pyi: "python",
  md: "markdown",
  json: "json",
  toml: "ini", // Monaco has no TOML mode; INI highlighting is the closest match.
  cfg: "ini",
  ini: "ini",
  yml: "yaml",
  yaml: "yaml",
  txt: "plaintext",
  sh: "shell",
  html: "html",
  css: "css",
  js: "javascript",
  ts: "typescript",
  rs: "rust",
};

/** Returns the Monaco language id for `fileName`, or "plaintext" when we don't know it. */
export function languageFor(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  // No dot, or a dot only at the start (like ".gitignore"), means no extension.
  if (dot <= 0) return "plaintext";
  const extension = fileName.slice(dot + 1).toLowerCase();
  return LANGUAGE_BY_EXTENSION[extension] ?? "plaintext";
}

/**
 * `ui_kit` module: picks the icon shown before a file's name (drawn by FileIcon.tsx).
 *
 * Grouped by what a file is for (notes, options, a table, ...), for the files a Python project
 * holds. Everything else gets the plain document. Pure; tested in fileIconFor.test.ts.
 */
import type { IconName } from "./iconArt";

/** The file types' icons: the ones in iconArt.tsx whose name starts with "file". */
export type FileIconName = Extract<IconName, `file${string}`>;

/** Whole file names that say more than their ending does. */
const BY_NAME: Record<string, FileIconName> = {
  "readme.md": "fileReadme",
  "requirements.txt": "fileOptions",
  pipfile: "fileOptions",
  ".gitignore": "fileOptions",
  ".gitattributes": "fileOptions",
  ".env": "fileOptions",
};

/** Which file endings (without the dot) belong to each icon. */
const ENDINGS: Partial<Record<FileIconName, string[]>> = {
  filePython: ["py", "pyi"],
  fileNotebook: ["ipynb"],
  fileText: ["md", "txt", "rst"],
  fileData: ["json"],
  fileOptions: ["toml", "yaml", "yml", "cfg", "ini", "env"],
  fileTable: ["csv", "tsv", "xlsx"],
  fileDatabase: ["db", "sqlite", "sqlite3", "sql"],
  fileCode: ["html", "css", "js", "ts", "jsx", "tsx"],
  fileImage: ["png", "jpg", "jpeg", "gif", "svg", "webp"],
  fileConsole: ["sh", "zsh", "bash"],
};

/** The icon for a file name, for example "habits.py" gives "filePython". */
export function fileIconFor(name: string): FileIconName {
  const lower = name.toLowerCase();
  if (BY_NAME[lower]) return BY_NAME[lower];
  const ending = lower.includes(".") ? lower.slice(lower.lastIndexOf(".") + 1) : "";
  const match = Object.entries(ENDINGS).find(([, endings]) => endings.includes(ending));
  return (match?.[0] as FileIconName | undefined) ?? "fileDocument";
}

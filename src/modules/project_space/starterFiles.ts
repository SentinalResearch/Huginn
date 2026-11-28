/**
 * `project_space` module: what goes into each new file when the person starts coding.
 *
 * When "Start coding" is pressed on the Plan screen, every file in the plan's layout that does
 * not exist yet is created. With "Starter files" off, a file gets only a short header comment
 * (what it is for, and a TODO) in its own language's comment style, so the person writes all
 * the code. With it on, the screen asks a model for a small starting point and uses
 * `stripCodeFence` to clean the reply, falling back to the header.
 *
 * Pure functions only; tested in starterFiles.test.ts. The screen does the writing.
 */
import type { Plan } from "./plan";

/** How a language writes a comment. `line` for "# …" styles, `block` for "/* … *\/" styles. */
interface CommentStyle {
  language: string;
  line?: string;
  block?: [string, string];
}

/** Comment styles by file extension. Files not listed here are left for the person to create. */
const STYLES: Record<string, CommentStyle> = {
  py: { language: "Python", line: "#" },
  sh: { language: "Shell", line: "#" },
  toml: { language: "TOML", line: "#" },
  yaml: { language: "YAML", line: "#" },
  yml: { language: "YAML", line: "#" },
  txt: { language: "Text", line: "#" },
  rb: { language: "Ruby", line: "#" },
  js: { language: "JavaScript", line: "//" },
  ts: { language: "TypeScript", line: "//" },
  jsx: { language: "JavaScript", line: "//" },
  tsx: { language: "TypeScript", line: "//" },
  go: { language: "Go", line: "//" },
  rs: { language: "Rust", line: "//" },
  swift: { language: "Swift", line: "//" },
  java: { language: "Java", line: "//" },
  c: { language: "C", line: "//" },
  cpp: { language: "C++", line: "//" },
  css: { language: "CSS", block: ["/*", "*/"] },
  html: { language: "HTML", block: ["<!--", "-->"] },
};

/** Files with no extension that take "#" comments. */
const HASH_NAMES = new Set([".gitignore", "Makefile", "Dockerfile", ".env.example"]);

/** The last part of a path: "tests/test_a.py" → "test_a.py". */
function baseName(path: string): string {
  return path.split("/").filter(Boolean).pop() ?? path;
}

/** The comment style for a path, "markdown" for .md files, or null when we can't comment it (JSON, images). */
function styleOf(path: string): CommentStyle | "markdown" | null {
  const name = baseName(path);
  if (HASH_NAMES.has(name)) return { language: "Text", line: "#" };
  const extension = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
  if (extension === "md") return "markdown";
  return STYLES[extension] ?? null;
}

/**
 * The language name of a file, for prompts ("Python").
 *
 * @param path A relative path.
 * @returns The language name, "Markdown", or "text" when unknown.
 */
export function languageOf(path: string): string {
  const style = styleOf(path);
  if (style === "markdown") return "Markdown";
  return style?.language ?? "text";
}

/** What the plan says about one file: its purpose and the tasks that touch it. */
export interface FileBrief {
  purpose: string;
  tasks: string[];
}

/** True when a milestone or task file list names this path (or just its file name). */
function names(files: string[], path: string): boolean {
  return files.some((file) => file === path || baseName(file) === baseName(path));
}

/**
 * Finds what a file is for: the first milestone that names it, and the tasks that touch it.
 *
 * @param plan The plan.
 * @param path A relative path from the layout.
 * @returns The purpose ("Add and list habits (milestone 1)") and task titles, in plan order.
 */
export function fileBrief(plan: Plan, path: string): FileBrief {
  const tasks = plan.milestones.flatMap((m) => m.tasks).filter((t) => names(t.files, path));
  const index = plan.milestones.findIndex((m) => names(m.files, path) || m.tasks.some((t) => names(t.files, path)));
  const purpose = index === -1 ? `Part of ${plan.title || "the project"}.` : `${plan.milestones[index].name} (milestone ${index + 1}).`;
  return { purpose, tasks: tasks.map((t) => t.title) };
}

/**
 * The short header a new file starts with when "Starter files" is off.
 *
 * @param path A relative path, for example "habits.py".
 * @param brief What the file is for, from `fileBrief`.
 * @returns The file's text, or null for files we can't put a comment in (such as JSON).
 */
export function fileHeader(path: string, brief: FileBrief): string | null {
  const style = styleOf(path);
  if (!style) return null;
  const todo = brief.tasks[0] ?? "Start here when you reach this part of the plan.";
  if (style === "markdown") return `# ${baseName(path)}\n\n${brief.purpose}\n\nTODO: ${todo}\n`;
  const lines = [baseName(path), `Purpose: ${brief.purpose}`, `TODO: ${todo}`];
  if (style.block) return `${style.block[0]}\n  ${lines.join("\n  ")}\n${style.block[1]}\n`;
  return lines.map((line) => `${style.line} ${line}`).join("\n") + "\n";
}

/**
 * Cleans a model's starter-file reply: removes thinking tags and a surrounding ``` fence.
 *
 * @param reply The model's answer text.
 * @returns The file text ending in one newline, or "" when nothing is left.
 */
export function stripCodeFence(reply: string): string {
  let text = reply.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  const fenced = /^```[\w+-]*\s*\n([\s\S]*?)\n?```\s*$/.exec(text);
  if (fenced) text = fenced[1];
  text = text.trim();
  return text ? text + "\n" : "";
}

/**
 * The files a plan creates: `layoutFiles`, or the files the milestones name for older plans.
 *
 * @param plan The plan.
 * @returns Relative paths of files (folders, ending in "/", are left out).
 */
export function plannedFiles(plan: Plan): string[] {
  const all = plan.layoutFiles ?? plan.milestones.flatMap((m) => [...m.files, ...m.tasks.flatMap((t) => t.files)]);
  return [...new Set(all)].filter((path) => !path.endsWith("/"));
}

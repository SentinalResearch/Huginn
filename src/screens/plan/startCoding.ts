/**
 * Plan screen: creates the plan's files when the person presses "Start coding →".
 *
 * Only when "Starter files" is on: every file in the plan's layout that does not exist yet is
 * created (existing files are never touched), with a small, explained starting point written by
 * the Planner model (or the Completions model), or just a header comment (purpose and a TODO,
 * from project_space's `fileHeader`) if that fails. With "Starter files" off, nothing is created:
 * the person makes their files themselves (often what someone in Learn mode wants).
 *
 * Missing folders are fine: the `write_file` command creates them.
 *
 * Side effects: lists folders and writes files in the project (files module); model calls.
 */
import { listDir, writeFile } from "../../modules/files";
import { ChatMessage, RoleCall, chat } from "../../modules/model_settings";
import { Plan, fileBrief, fileHeader, languageOf, plannedFiles, stripCodeFence } from "../../modules/project_space";
import { starterFileSystemPrompt, starterFileUserMessage } from "../../modules/prompts";

/** What setting up the files did. */
export interface SetupResult {
  created: string[];
  /** Files whose folder is missing, or that we can't write a starting text for (such as JSON). */
  skipped: string[];
}

/** A starter file should stay modest; this caps the answer (thinking counts toward it). */
const STARTER_MIN_TOKENS = 1024;

/** Joins the project folder and a relative path. */
function inProject(root: string, path: string): string {
  return `${root.replace(/\/+$/, "")}/${path}`;
}

/** The folder part of a relative path ("" for the project folder itself). */
function folderOf(path: string): string {
  const index = path.lastIndexOf("/");
  return index === -1 ? "" : path.slice(0, index);
}

/** The names in each folder, read once per folder. Null when the folder does not exist. */
function folderReader(root: string): (folder: string) => Promise<Set<string> | null> {
  const cache = new Map<string, Promise<Set<string> | null>>();
  return (folder) => {
    if (!cache.has(folder)) {
      const absolute = folder ? inProject(root, folder) : root;
      cache.set(folder, listDir(absolute).then((entries) => new Set(entries.map((e) => e.name)), () => null));
    }
    return cache.get(folder)!;
  };
}

/** Asks the model for a small starting point. Resolves "" when it can't. */
async function starterText(call: RoleCall, plan: Plan, path: string): Promise<string> {
  const brief = fileBrief(plan, path);
  const messages: ChatMessage[] = [
    { role: "system", content: starterFileSystemPrompt() },
    { role: "user", content: starterFileUserMessage({ path, language: languageOf(path), planTitle: plan.title, purpose: brief.purpose, tasks: brief.tasks }) },
  ];
  try {
    const reply = await chat(call.endpoint, call.model, messages, { ...call.options, maxTokens: Math.max(call.options.maxTokens, STARTER_MIN_TOKENS) });
    return stripCodeFence(reply.text);
  } catch {
    return "";
  }
}

/**
 * Creates the plan's missing files in the project folder.
 *
 * @param root Absolute path of the project folder.
 * @param plan The plan; with `starterFiles` off, nothing is created.
 * @param call The model for starter files, or null to write headers only.
 * @param onFile Called with each path before it is written, to show progress.
 * @returns Which files were created and which were skipped. Never rejects for one bad file.
 */
export async function setUpFiles(root: string, plan: Plan, call: RoleCall | null, onFile: (path: string) => void): Promise<SetupResult> {
  const result: SetupResult = { created: [], skipped: [] };
  // The person did not ask for files: create none.
  if (!plan.starterFiles) return result;
  const namesIn = folderReader(root);
  for (const path of plannedFiles(plan)) {
    const names = await namesIn(folderOf(path));
    const name = path.slice(path.lastIndexOf("/") + 1);
    if (names?.has(name)) continue; // Already there: never overwrite the person's work.
    const header = fileHeader(path, fileBrief(plan, path));
    // A folder that doesn't exist yet (names === null) is fine: write_file creates it.
    if (header === null) {
      result.skipped.push(path);
      continue;
    }
    onFile(path);
    const text = plan.starterFiles && call ? (await starterText(call, plan, path)) || header : header;
    try {
      await writeFile(inProject(root, path), text);
      result.created.push(path);
    } catch {
      result.skipped.push(path);
    }
  }
  return result;
}

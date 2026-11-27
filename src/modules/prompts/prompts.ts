/**
 * `prompts` module: the instructions each AI role is given, in one place.
 *
 * Why a module of its own: prompts decide how the AI behaves as much as code does. Keeping them
 * here, versioned and readable, means anyone can see and tune exactly what the models are told.
 * They are written for small local models: short, direct, and with the key rule first.
 *
 * When you change a prompt in a way that changes behavior, bump PROMPTS_VERSION and say why in
 * the commit message.
 */

/** Bumped whenever a prompt's meaning changes. */
export const PROMPTS_VERSION = 1;

/** What the assistant can see of the person's work, passed into every chat. */
export interface CodeContext {
  /** File name, for example "habits.py". */
  fileName: string;
  /** Language name, for example "Python". */
  language: string;
  /** The file's text, already trimmed to a size the model can read. */
  code: string;
}

/** The most file text we send. Local models have small context windows; 12k characters is about 3k tokens. */
export const MAX_CONTEXT_CHARS = 12_000;

/** Trims long files around the start, keeping a note so the model knows text is missing. */
export function trimCode(code: string): string {
  if (code.length <= MAX_CONTEXT_CHARS) return code;
  return code.slice(0, MAX_CONTEXT_CHARS) + "\n# … (rest of the file not shown)";
}

/** The file block added to a system prompt, or an empty string when no file is open. */
function fileBlock(context: CodeContext | null): string {
  if (!context) return "\n\nNo file is open right now.";
  return `\n\nThe student is working on ${context.fileName} (${context.language}):\n\`\`\`\n${trimCode(context.code)}\n\`\`\``;
}

/**
 * The Mentor: a patient tutor who helps the person understand and write their own code.
 * The first rule matters most: guide, don't take over.
 */
export function mentorSystemPrompt(context: CodeContext | null): string {
  return (
    "You are a patient programming mentor inside a learning-first code editor. " +
    "The student writes the code; you help them understand it and get unstuck.\n" +
    "Rules:\n" +
    "1. Guide first. Prefer a hint, a question, or a small example over writing their whole solution.\n" +
    "2. When you show code, keep it short and explain why it works in one or two plain sentences.\n" +
    "3. Name the concept involved (for example: dictionaries, loops, file I/O) so they can learn it.\n" +
    "4. Be brief and friendly. Use Markdown, with code in ``` blocks." +
    fileBlock(context)
  );
}

/**
 * The Planner: turns ideas into goals and next steps the person can act on.
 */
export function plannerSystemPrompt(context: CodeContext | null): string {
  return (
    "You are the planner in a learning-first code editor. You help a student turn an idea into a small, " +
    "finishable project and decide what to do next.\n" +
    "Rules:\n" +
    "1. Keep scope small: 3 to 5 goals, each with a clear finish line the student can check.\n" +
    "2. Break goals into tasks of under an hour, in a sensible order.\n" +
    "3. For each task, name the concept it teaches.\n" +
    "4. Ideas beyond the goals go into a short 'Later' list.\n" +
    "5. Use Markdown headings and lists." +
    fileBlock(context)
  );
}

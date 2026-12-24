/**
 * `prompts` module: the instructions each AI role is given, in one place.
 *
 * Why a module of its own: prompts decide how the AI behaves as much as code does. Keeping them
 * here, versioned and readable, means anyone can see and tune exactly what the models are told.
 * They are written for small local models: short, direct, and with the key rule first.
 *
 * Used by mentor_chat (the Mentor's chat, its hint ladder and its "Another way" ideas) and by
 * the Planner. Pure functions only; tested in prompts.test.ts.
 *
 * When you change a prompt in a way that changes behavior, bump PROMPTS_VERSION and say why in
 * the commit message.
 */
import { windowAround } from "./budget";

/**
 * Bumped whenever a prompt's meaning changes.
 * 2: the Mentor sees the cursor line, test failures and the current task; hint ladder and
 *    "Another way" prompts added.
 * 3: the Mentor is told plainly that it always sees the current file (it used to ask the student
 *    to paste code it already had).
 * 4: learning mode changes the Mentor (no finished fixes) and the hint ladder (the last rung
 *    says what to change in words); the hint "fix" must make the failing test pass; "Another
 *    way" never fixes bugs and keeps every return; the Mentor sees recent terminal output.
 * 5: two modes. Build (the default): the Mentor is a senior engineer pairing with the person and
 *    answers directly with working code fitted to their file, plus the method and docs to know.
 *    Learn: the guiding tutor of version 4 (no finished code for the task).
 * 6: a file too long for the model is cut around the cursor (or the changed lines), not after
 *    the first 12,000 characters, which could leave out the very line being asked about.
 * 7: Build gives direction in words when asked where to start or what comes next (it used to hand
 *    over the whole task and its tests); code is for "how do I" and "fix this". Learn names the
 *    first function and asks how they would begin.
 */
export const PROMPTS_VERSION = 7;

/** The project's mode, the same values as project_space's ProjectMode (repeated to stay independent). */
export type MentorMode = "build" | "learn";

/**
 * A short reminder added to the end of the student's newest message before it goes to the
 * Mentor (never shown in the chat). Small models follow the latest message most closely, and an
 * earlier answer in the history may have asked for pasted code; this keeps them reading the file.
 */
export function fileReminder(context: CodeContext | null): string {
  return context ? `\n\n(My current ${context.fileName} is in your instructions, so read it there; don't ask me to paste it.)` : "";
}

/** "Where should I start", "how do I begin", "what's next", "what should I do now": questions about direction. */
const DIRECTION_QUESTION = /\b(where|how) (do|should|can|to|could|would)\b.*\b(start|begin|get started)\b|\bwhat('?s| is| comes| (should|do|can|must) i do) (next|first|now)\b(?!\()/i;
/** Words that say the person does want code, whatever else the question says. */
const WANTS_CODE = /\b(write|code|fix|implement|show me|example)\b/i;

/**
 * A reminder beside a question such as "where should I start?", or "" for any other question.
 * Never shown in the chat. The rule is in the system prompt too, but small models follow the
 * newest words most closely and still wrote the code without this.
 */
export function directionReminder(question: string): string {
  if (!DIRECTION_QUESTION.test(question) || WANTS_CODE.test(question)) return "";
  return "\n\n(I want to write the code myself. Reply in two to four plain sentences with no code: the one file to open, the one function to write first, what goes in and what comes out. Then ask me one short question about it.)";
}

/** What the assistant can see of the person's work, passed into every chat. */
export interface CodeContext {
  /** File name, for example "habits.py". */
  fileName: string;
  /** Language name, for example "Python". */
  language: string;
  /** The file's whole text; the prompts cut it to `maxTokens` around the cursor. */
  code: string;
  /** The line the cursor is on (1-based), when the editor knows it. */
  cursorLine?: number;
  /** The most tokens the file may take in the prompt (see budget.ts); MAX_CODE_TOKENS when left out. */
  maxTokens?: number;
}

/** One message as the model API expects it. Kept here so this module depends on nothing. */
export interface PromptMessage {
  role: "system" | "user";
  content: string;
}

/** Extra things the Mentor may be told about, besides the open file. */
export interface MentorExtras {
  /** Latest test failures and problems as plain lines ("Include terminal"), or "" for none. */
  terminal?: string;
  /** The task the person is on, in a line ("T-7 Check in a habit: …"), or "" when unknown. */
  task?: string;
  /**
   * What the terminal showed lately (a run of `python main.py` with its traceback, say), as
   * plain text from the run_records module, or "" for none. Sent with "Include terminal".
   */
  terminalOutput?: string;
  /**
   * The project's mode (on the plan). "learn": the Mentor never hands over finished code for
   * the task, only hints, questions and tiny examples on other data. "build" (or missing): it
   * answers directly with working code.
   */
  mode?: MentorMode;
}

/** The most tokens of one file we send, even to a model with room for more: small models lose the thread in long files. */
export const MAX_CODE_TOKENS = 4_000;

/**
 * Puts a line number in front of each line ("  8| with open(…)"), so a model can point at
 * exact lines. Small models are bad at counting lines themselves; this removes the guesswork.
 */
export function numberLines(code: string): string {
  const lines = code.split("\n");
  const width = String(lines.length).length;
  return lines.map((line, i) => `${String(i + 1).padStart(width)}| ${line}`).join("\n");
}

/** A file's numbered lines in at most `maxTokens`, keeping `focus` (1-based) in view when it must cut. */
function fittedCode(code: string, focus: number, maxTokens = MAX_CODE_TOKENS): string {
  return windowAround(numberLines(code).split("\n"), focus, Math.min(maxTokens, MAX_CODE_TOKENS));
}

/** The file block added to a system prompt, or a note when no file is open or none of it fits. */
function fileBlock(context: CodeContext | null): string {
  if (!context) return "\n\nNo file is open right now.";
  const cursor = context.cursorLine ? ` The cursor is on line ${context.cursorLine}.` : "";
  const code = fittedCode(context.code, context.cursorLine ?? 1, context.maxTokens);
  if (!code) return `\n\nThe student has ${context.fileName} open, but there was no room to show it here.${cursor}`;
  return `\n\nThe student's file ${context.fileName} (${context.language}) exactly as it is right now, unsaved edits included; it is refreshed with every message.${cursor}\n\`\`\`\n${code}\n\`\`\``;
}

/** The task and terminal lines added to the Mentor's prompt; empty parts are left out. */
function extrasBlock(extras: MentorExtras | undefined): string {
  let block = "";
  if (extras?.task) block += `\n\nThe task they are on: ${extras.task}`;
  if (extras?.terminal) block += `\n\nLatest tests and problems:\n${extras.terminal}`;
  if (extras?.terminalOutput) block += `\n\nWhat the student's terminal showed lately (newest last):\n\`\`\`\n${extras.terminalOutput}\n\`\`\``;
  return block;
}

/**
 * Who the Mentor is and its first three rules, which depend on the mode.
 *
 * Build: a senior engineer pairing with the person. Asked how, it hands over what they would
 * otherwise dig out of Stack Overflow and the docs: the method that fits, the call that works,
 * written in their own names and style, so they keep moving and still see why. Asked where to
 * start, it names the first step and leaves the writing to them: with "answer directly" as the
 * only rule, "where should I start?" was answered with the whole task and its tests, written. Learn: a tutor; the person
 * asked to learn by writing, so it must not write their solution even when asked.
 */
function mentorOpening(mode: MentorMode | undefined): string {
  if (mode === "learn") {
    return (
      "You are a patient programming mentor inside a learning-first code editor. " +
      "The student writes the code; you help them understand it and get unstuck.\n" +
      "Rules:\n" +
      "1. The student is in learning mode: never write the finished code for their task or the fixed lines, " +
      "even if they ask. Give a hint, a question, or a tiny example on different data, and point at the line to change.\n" +
      "2. When they ask where to start or what to do next, name one file and the first function to write in it, and ask how they would begin.\n" +
      "3. When you show code, keep it short and explain why it works in one or two plain sentences.\n"
    );
  }
  return (
    "You are a senior engineer pairing with a developer inside their code editor. " +
    "They are writing the code; you give them what they would otherwise search Stack Overflow and the docs for.\n" +
    "Rules:\n" +
    "1. \"Where do I start?\", \"What should I do next?\" and \"Can you help?\" ask for direction, not for code. Answer those in words only, " +
    "never with a code block: the one file to open, the one function to write in it, what goes in and what comes out. " +
    "Leave out the later steps, and end with one short question about this one.\n" +
    "2. \"How do I ...?\" and \"Fix this\" ask for code. Answer directly with the working code for it: their names, their style, " +
    "only the lines that change. Say in a sentence which lines they replace; never put line numbers or `|` marks inside a code block, " +
    "so the code can be copied as it is. Write a whole file, a whole task or its tests only when they ask you to write it.\n" +
    "3. After code, say in one or two plain sentences why it works, and name the exact function or module to look up " +
    "(for example `json.load` or `pathlib.Path`).\n"
  );
}

/**
 * The Mentor, in the project's mode: a pair-programming engineer (Build) or a tutor (Learn).
 * Either way it reads the person's own file and answers about their code, never in general.
 *
 * @param context the open file, or null when none is open.
 * @param extras optional task, terminal lines and output ("Include terminal"), and the mode.
 */
export function mentorSystemPrompt(context: CodeContext | null, extras?: MentorExtras): string {
  return (
    mentorOpening(extras?.mode) +
    "4. Name the concept involved (for example: dictionaries, loops, file I/O) so it sticks.\n" +
    "5. Be brief and friendly. Use Markdown, with code in ``` blocks. Wrap the one key idea in ==double equals== to highlight it.\n" +
    "6. You can always see their current file below. Never ask them to paste or share their code: " +
    "when they ask you to check it, read the file below and check it yourself." +
    fileBlock(context) +
    extrasBlock(extras)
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

/** What the hint ladder is about. */
export interface HintRequest {
  /** The open file, or null. */
  context: CodeContext | null;
  /** The failing tests and problems, as plain lines, or "" when there are none. */
  terminal: string;
  /** The current task, in a line, or "". */
  task: string;
  /** What the student asked, if they typed something, else "". */
  question: string;
  /** "learn": the last rung says what to change in words instead of giving the code. */
  mode?: MentorMode;
}

/** How many rungs the hint ladder has: nudge, concept, example, fix. */
export const HINT_STEPS = 4;

/**
 * Asks the Mentor for a ladder of four hints, from a gentle nudge to the fix, as strict JSON.
 * The app reveals them one at a time, so the student can stop as soon as they see it.
 * Expected answer: {"hints": ["nudge", "concept", "example", "fix"]}.
 */
export function hintLadderPrompt(request: HintRequest): PromptMessage[] {
  // In Learn mode even the last rung leaves the typing to the student.
  const lastRung = request.mode === "learn"
    ? "4. The fix, in words: name the exact line and say what to change there, without writing the code.\n"
    : "4. The fix: what to change in their code, with at most 3 lines of code.\n";
  const system =
    "You are a programming mentor giving a student hints in a learning-first editor. " +
    `Write exactly ${HINT_STEPS} hints, each more direct than the last:\n` +
    "1. A nudge: a question that points at where to look. No code.\n" +
    "2. The concept: name the idea or tool they need and what it does. No code from their file.\n" +
    "3. An example: a tiny example of that idea on different data, not their code.\n" +
    lastRung +
    "When a test fails, the fix must make that test pass: read what the test expects before you write it.\n" +
    "Each hint is one or two short sentences. Inline code goes in `backticks`.\n" +
    'Answer with JSON only, no other text: {"hints": ["...", "...", "...", "..."]}';
  const parts = [
    request.task && `The task: ${request.task}`,
    request.terminal && `Latest tests and problems:\n${request.terminal}`,
    request.question && `The student asked: ${request.question}`,
    !request.terminal && !request.question && "The student asked for a hint on what to do next.",
  ].filter(Boolean);
  return [
    { role: "system", content: system + fileBlock(request.context) },
    { role: "user", content: parts.join("\n\n") },
  ];
}

/** What the "Another way" check looks at. */
export interface AnotherWayRequest {
  fileName: string;
  /** The whole saved file. */
  code: string;
  /** The lines just changed (1-based, inclusive), or null when unknown. */
  changed: { from: number; to: number } | null;
  /** The most tokens the file may take; MAX_CODE_TOKENS when left out. */
  maxTokens?: number;
}

/** The most lines one "Another way" idea may replace; bigger rewrites are not a quick idea. */
export const MAX_IDEA_LINES = 12;

/**
 * Asks the Mentor whether ONE clearly simpler, safer or more idiomatic way exists to write a
 * few lines the student just wrote. Strict JSON, so the app can show a diff and offer Apply.
 * Expected answer: {"found": false} or
 * {"found": true, "fromLine": 8, "toLine": 9, "newCode": "...", "why": "..."}.
 */
export function anotherWayPrompt(request: AnotherWayRequest): PromptMessage[] {
  const system =
    "You review a student's Python in a learning-first editor. Most code is fine: only speak up when " +
    "there is ONE clearly simpler, safer or more idiomatic way to write a few lines. Style nits, " +
    "renames and personal taste do not count. When unsure, answer found false.\n" +
    "Never fix a bug or a failing test: the new code must do exactly what the old code does. " +
    "Keep every return, yield and raise.\n" +
    `The lines you replace must be at most ${MAX_IDEA_LINES} and must be ones the student just changed.\n` +
    'Answer with JSON only, no other text. Either {"found": false} or ' +
    '{"found": true, "fromLine": <first line replaced>, "toLine": <last line replaced>, ' +
    '"newCode": "<the replacement lines, with the same indentation>", ' +
    '"why": "<one plain sentence on why it is better, inline code in `backticks`>"}';
  const where = request.changed
    ? `They just changed lines ${request.changed.from} to ${request.changed.to}.`
    : "Look at the whole file.";
  const user = `${request.fileName}, with line numbers:\n\`\`\`\n${fittedCode(request.code, request.changed?.from ?? 1, request.maxTokens)}\n\`\`\`\n${where}`;
  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

/**
 * `mentor_chat` module: the "@" file mentions and "/" commands of the Mentor's composer.
 *
 *   @utils/helpers.py   attaches that file to the question (the Mentor reads it)
 *   /hint …             asks for a hint ladder         /explain …  explains the open file
 *   /review             reviews the open file           /tests      runs the tests, then explains
 *   /clear              clears the conversation
 *
 * Pure functions only (no React, no Tauri); tested in composerTokens.test.ts. Composer.tsx shows
 * the pop-up list; MentorFeed.tsx carries out a command or reads the mentioned files.
 */

/** One "/" command, as listed in the pop-up. */
export interface SlashCommand {
  name: "hint" | "explain" | "review" | "tests" | "clear";
  /** One line shown next to it. */
  about: string;
}

/** Every command, in the order the pop-up lists them. */
export const SLASH_COMMANDS: SlashCommand[] = [
  { name: "hint", about: "A hint, one step at a time" },
  { name: "explain", about: "Explain the open file in plain words" },
  { name: "review", about: "Review the open file: bugs, risks, one thing to learn" },
  { name: "tests", about: "Run the tests, then talk through the results" },
  { name: "clear", about: "Start a fresh conversation" },
];

/** What is being typed at the caret: a file after "@", a command after a leading "/", or nothing. */
export type Trigger = { kind: "@" | "/"; query: string; start: number } | null;

/** Characters a mentioned path may contain. Spaces end a mention. */
const MENTION_AT_CARET = /(^|\s)@([\w./-]*)$/;
/** A command is only recognised at the very start of the message. */
const COMMAND_AT_CARET = /^\/(\w*)$/;

/**
 * Finds the "@…" or "/…" being typed right before `caret`, so the composer can show matching
 * files or commands. `start` is where the "@" or "/" is, for replacing it when one is picked.
 */
export function triggerAt(text: string, caret: number): Trigger {
  const before = text.slice(0, caret);
  const command = before.match(COMMAND_AT_CARET);
  if (command) return { kind: "/", query: command[1], start: 0 };
  const mention = before.match(MENTION_AT_CARET);
  if (mention) return { kind: "@", query: mention[2], start: caret - mention[2].length - 1 };
  return null;
}

/**
 * Replaces the "@…" or "/…" being typed (from `start` to `caret`) with the picked file or
 * command plus a space. Returns the new text and where the caret goes.
 */
export function replaceTrigger(text: string, start: number, caret: number, symbol: "@" | "/", picked: string): { text: string; caret: number } {
  const inserted = `${symbol}${picked} `;
  return { text: text.slice(0, start) + inserted + text.slice(caret), caret: start + inserted.length };
}

/** Every distinct file mentioned with "@path" in a message, in order. */
export function mentionedPaths(text: string): string[] {
  const paths: string[] = [];
  for (const match of text.matchAll(/(^|\s)@([\w./-]+)/g)) {
    const path = match[2].replace(/[.,;:!?]+$/, ""); // "look at @main.py." — the period isn't part of the name
    if (path && !paths.includes(path)) paths.push(path);
  }
  return paths;
}

/** A message that starts with a known "/command", split into the command and the rest. */
export function parseCommand(text: string): { name: SlashCommand["name"]; rest: string } | null {
  const match = text.trim().match(/^\/(\w+)\s*([\s\S]*)$/);
  if (!match) return null;
  const command = SLASH_COMMANDS.find((c) => c.name === match[1].toLowerCase());
  return command ? { name: command.name, rest: match[2].trim() } : null;
}

/** The most file text attached per mentioned file, so a few mentions still fit a small model. */
export const MAX_MENTION_CHARS = 6_000;
/** The most files one message attaches. */
export const MAX_MENTIONS = 3;

/** The attached files as one block added to the question the model receives (not shown in the chat). */
export function attachmentBlock(files: { path: string; text: string }[]): string {
  return files
    .map(({ path, text }) => {
      const cut = text.length > MAX_MENTION_CHARS ? text.slice(0, MAX_MENTION_CHARS) + "\n# … (rest of the file not shown)" : text;
      return `\n\nThe file ${path} that I mentioned:\n\`\`\`\n${cut}\n\`\`\``;
    })
    .join("");
}

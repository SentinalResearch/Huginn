/**
 * `debugger` module: puts a pause into plain words: what the last step did, what an error means,
 * and the question "Explain this" writes for the Mentor. What the NEXT line does comes from Rust
 * (debugger_explain.py), which reads the code.
 *
 * Fixed sentences on purpose: they are there at once, without a model, and never make things up.
 * Code in a sentence is in `backticks`. Pure; tested in words.test.ts.
 */
import type { Pause } from "./session";
import type { Value } from "./values";

/** Longer values are cut in a sentence; Values has them whole. */
const LONGEST_VALUE = 40;
/** More changes than this in one step are counted, not listed. */
const MOST_CHANGES = 2;
/** Values sent along with a question to the Mentor, at most. */
const MOST_ASKED = 12;

/** `text` as code in a sentence. */
function code(text: string, longest = LONGEST_VALUE): string {
  const short = text.length > longest ? `${text.slice(0, longest - 1)}…` : text;
  return `\`${short.replace(/`/g, "'")}\``;
}

/** Where the program was and is, for `whatHappened`. */
export interface Move {
  /** The program ran on by itself to get here: to a dot, or to another pause. Null after a single step. */
  ranOn: "dot" | "here" | null;
  /** How many functions deep the program was at the last pause and is now; 0 is outside any. */
  depthBefore: number;
  depth: number;
  /** The function it was in and is in: "streak()", or "". */
  functionBefore: string;
  functionName: string;
  /** What a function that just finished gave back, when debugpy says so. */
  returned: { name: string; text: string } | null;
  /** The values now, of the function or program the pause is in. */
  values: Value[];
}

/** What the last step did, in one or two sentences. */
export function whatHappened(move: Move): string {
  const sentences = [];
  if (move.ranOn) sentences.push(move.ranOn === "dot" ? "Ran on to your dot." : "Ran on to here.");
  else if (move.depth > move.depthBefore) {
    const given = move.values.slice(0, MOST_CHANGES).map((value) => `${code(value.name)} = ${code(value.text)}`).join(" and ");
    return `Went into ${code(move.functionName)}${given ? `, with ${given}` : ""}.`;
  }
  // After running on, what functions gave back on the way is a story of its own.
  const { returned } = move.ranOn ? { returned: null } : move;
  if (returned && returned.text !== "None") sentences.push(`${code(`${returned.name}()`)} gave back ${code(returned.text)}.`);
  else if (!move.ranOn && move.depth < move.depthBefore) sentences.push(`${code(move.functionBefore)} finished.`);
  const changed = move.values.filter((value) => value.changed);
  // Running on may have gone through several calls, so "went from 3 to 1" could compare two of them.
  const sentence = (value: Value) => changeSentence(move.ranOn ? { ...value, before: null } : value);
  sentences.push(...changed.slice(0, MOST_CHANGES).map(sentence));
  if (changed.length > MOST_CHANGES) sentences.push(`${changed.length - MOST_CHANGES} more changed.`);
  return sentences.join(" ") || "No value changed.";
}

/** "`count` went from `0` to `1`.", or "`count` is now `1`." without a value before. */
function changeSentence({ name, text, before }: Value): string {
  return before === null ? `${code(name)} is now ${code(text)}.` : `${code(name)} went from ${code(before)} to ${code(text)}.`;
}

/** What each common error means, and where to look. `detail` is the message after the error's name. */
const ERRORS: Record<string, (detail: string) => string> = {
  KeyError: (detail) => `The dict has no key ${code(detail)}. Open the dict in Values to see the keys it has: this one may be spelled differently, or not added yet.`,
  IndexError: () => "This asks for an item past the end. Positions start at 0, so a list of 3 items has positions 0, 1 and 2.",
  NameError: () => "Python doesn't know this name. Check its spelling, and whether the line that makes it has run.",
  UnboundLocalError: () => "This name gets its value further down in the same function, so it has none yet. Give it one before this line.",
  TypeError: () => "Two things here don't fit together, such as text and a number, or a function got too many or too few values. Point at a value to see its type.",
  ValueError: () => "The value is of the right kind, but not one that works here, such as `int('abc')`.",
  AttributeError: () => "This value has nothing by that name. Often it is `None`, because a function gave nothing back.",
  ZeroDivisionError: () => "This divides by zero. Find the value on the right of the division, and why it is 0.",
  FileNotFoundError: () => "There is no file by that name in the folder the program runs in. Check the spelling and the folder.",
  ModuleNotFoundError: () => "Python can't find this package. Check its spelling; if it isn't yours, it may still need installing.",
  ImportError: () => "The file was found, but it has nothing by that name. Check the spelling in both files.",
  AssertionError: () => "An `assert` says something must be true, and here it was not. Compare both sides in Values.",
  RecursionError: () => "A function keeps calling itself. It needs a case where it stops.",
  JSONDecodeError: () => "The text is not valid JSON. The file may be empty, or cut off.",
};

/** What "KeyError: 'read'" means, in plain words. */
export function whatErrorMeans(error: string): string {
  const [name] = error.split(":", 1);
  const explain = ERRORS[name.trim()];
  return explain ? explain(error.slice(name.length + 1).trim()) : "Python could not finish this line. Values shows what it had to work with.";
}

/**
 * The question "Explain this" puts in the Mentor's box, with the real line and values. The person
 * reads it and sends it, so nothing leaves without them.
 *
 * @param line The code of the line, or "" when it isn't known.
 */
export function questionAbout(pause: Pause, line: string): string {
  const file = pause.path.split("/").pop();
  const where = `line ${pause.line} of ${file}${pause.functionName ? `, in ${pause.functionName}` : ""}${line ? `: \`${line}\`` : ""}`;
  const values = pause.groups.flatMap((group) => group.values).slice(0, MOST_ASKED).map((value) => `${value.name} = ${code(value.text, 80)}`);
  const state = pause.error ? `My program failed with ${pause.error} on ${where}.` : `I'm stepping through my program and it is about to run ${where}.`;
  const question = pause.error ? "Why did it fail here?" : "What is happening here, and why?";
  return `${state}${values.length ? ` Right now: ${values.join(", ")}.` : ""} ${question}`;
}

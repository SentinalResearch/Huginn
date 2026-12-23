/**
 * `project_space` module: finds the JSON object in a model's reply and parses it, repairing the
 * slips small models make (prose or ``` fences around it, thinking tags, trailing commas,
 * missing closing brackets). Used by planDraft.ts, which checks what is inside.
 *
 * Pure functions only; tested in modelJson.test.ts and planDraft.test.ts.
 */

/**
 * Finds the first JSON object in a model's reply and parses it.
 *
 * @param reply The model's whole answer text.
 * @returns The parsed object, or null if no JSON object could be read.
 */
export function extractJsonObject(reply: string): Record<string, unknown> | null {
  // Thinking models sometimes put their thinking inline in <think> tags; it may contain braces.
  const text = reply.replace(/<think>[\s\S]*?<\/think>/g, "");
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  for (const candidate of [fenced?.[1], text]) {
    const block = candidate ? firstBalancedObject(candidate) : null;
    const parsed = block ? parseLoosely(block) : null;
    if (parsed) return parsed;
  }
  const repaired = closeBrackets(fenced?.[1] ?? text);
  return repaired ? parseLoosely(repaired) : null;
}

/** The first `{ … }` with balanced braces, ignoring braces inside strings. Null if none closes. */
function firstBalancedObject(text: string): string | null {
  const start = text.indexOf("{");
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const char = text[i];
    if (inString) {
      if (char === "\\") i++; // Skip the escaped character, which may be a quote.
      else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === "{") depth++;
    else if (char === "}" && --depth === 0) return text.slice(start, i + 1);
  }
  return null;
}

/** JSON.parse, then once more without trailing commas (a common small-model slip). */
function parseLoosely(block: string): Record<string, unknown> | null {
  for (const attempt of [block, block.replace(/,\s*([}\]])/g, "$1")]) {
    try {
      const value: unknown = JSON.parse(attempt);
      if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
    } catch {
      // Try the next, repaired attempt.
    }
  }
  return null;
}

/** The bracket that closes each opening one. */
const CLOSER: Record<string, string> = { "{": "}", "[": "]" };

/**
 * The first object in `text` with its missing closing brackets put in. Small models lose count
 * in nested lists: a new milestone came back ending in `"]}]}]` or `"]}]}}`, one bracket short
 * (Qwen2.5 3B, 4 of 5 tries), and asking again took minutes. Null when the text does not end
 * with a bracket (and perhaps a comma): then it was cut off in the middle, and half a plan must not pass for a whole.
 */
function closeBrackets(text: string): string | null {
  const start = text.indexOf("{");
  if (start === -1 || !/[}\]],?\s*$/.test(text)) return null;
  const open: string[] = [];
  let result = "";
  // Strings are taken whole, so brackets inside them don't count.
  for (const [part] of text.slice(start).matchAll(/"(?:[^"\\]|\\.)*"|[\s\S]/g)) {
    if (part === "}" || part === "]") {
      if (!open.some((bracket) => CLOSER[bracket] === part)) continue; // One too many.
      // Close whatever the model forgot to close before this one.
      while (CLOSER[open[open.length - 1]] !== part) result += CLOSER[open.pop()!];
      open.pop();
    } else if (part in CLOSER) open.push(part);
    result += part;
    if (open.length === 0) return result;
  }
  return result + open.reverse().map((bracket) => CLOSER[bracket]).join("");
}

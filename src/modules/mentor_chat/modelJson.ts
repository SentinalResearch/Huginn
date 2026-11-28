/**
 * `mentor_chat` module: reads the JSON object out of a model's answer.
 *
 * We ask the hint and "Another way" prompts for JSON only, but small local models often wrap it
 * in ``` fences or add a sentence before it. Rather than fail on that, we take the text from
 * the first "{" to the last "}" and parse that. Anything that still is not an object is null.
 *
 * Pure; tested through ideas.test.ts and hints.test.ts.
 */

/**
 * Finds and parses the JSON object in `text`.
 * Returns the object, or null when there is none or it does not parse. Never throws.
 */
export function extractJsonObject(text: string): Record<string, unknown> | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    const value: unknown = JSON.parse(text.slice(start, end + 1));
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    return value as Record<string, unknown>;
  } catch {
    return null;
  }
}

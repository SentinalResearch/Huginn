/**
 * `mentor_chat` module: splits a model's Markdown answer into simple blocks to display.
 *
 * Models answer in Markdown. We support the parts that matter for teaching code: code blocks,
 * headings, bullet and numbered lists, and paragraphs; inside text, `code` and **bold**.
 * Anything else shows as plain text, which is always safe: nothing here becomes raw HTML.
 *
 * Pure functions; tested in markdown.test.ts. MarkdownView.tsx draws the blocks.
 */

export type Block =
  | { type: "code"; language: string; text: string }
  | { type: "heading"; text: string }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "paragraph"; text: string };

/** A piece of inline text: plain, `code`, or **bold**. */
export type Inline = { type: "text" | "code" | "bold"; text: string };

const FENCE = /^```(\w*)\s*$/;
const HEADING = /^#{1,6}\s+(.*)$/;
const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;

/** Splits Markdown into blocks. An unclosed code block (still streaming) runs to the end. */
export function parseBlocks(markdown: string): Block[] {
  const blocks: Block[] = [];
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  let paragraph: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length) blocks.push({ type: "paragraph", text: paragraph.join(" ") });
    paragraph = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = line.match(FENCE);
    if (fence) {
      flushParagraph();
      const code: string[] = [];
      while (++i < lines.length && !FENCE.test(lines[i])) code.push(lines[i]);
      blocks.push({ type: "code", language: fence[1], text: code.join("\n") });
      continue;
    }
    const heading = line.match(HEADING);
    const item = line.match(BULLET) ?? line.match(NUMBERED);
    if (heading) {
      flushParagraph();
      blocks.push({ type: "heading", text: heading[1] });
    } else if (item) {
      flushParagraph();
      const ordered = NUMBERED.test(line);
      const last = blocks[blocks.length - 1];
      // Consecutive items of the same kind join one list.
      if (last?.type === "list" && last.ordered === ordered) last.items.push(item[1]);
      else blocks.push({ type: "list", ordered, items: [item[1]] });
    } else if (line.trim() === "") {
      flushParagraph();
    } else {
      paragraph.push(line.trim());
    }
  }
  flushParagraph();
  return blocks;
}

/** Splits a line of text into plain, `code` and **bold** pieces. */
export function parseInline(text: string): Inline[] {
  const pieces: Inline[] = [];
  // Matches `code` or **bold**; everything between matches is plain text.
  const pattern = /`([^`]+)`|\*\*([^*]+)\*\*/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) pieces.push({ type: "text", text: text.slice(last, match.index) });
    pieces.push(match[1] !== undefined ? { type: "code", text: match[1] } : { type: "bold", text: match[2] });
    last = match.index + match[0].length;
  }
  if (last < text.length) pieces.push({ type: "text", text: text.slice(last) });
  return pieces;
}

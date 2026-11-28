/**
 * `mentor_chat` module: draws a Markdown answer using the blocks from markdown.ts.
 * Builds React elements only (no raw HTML), so model output can never inject markup.
 *
 * Used inside the mentor's `.m` paragraphs and the hint and "Another way" cards; the design's
 * global styles give `code` and `mark` their look, mentorSheet.css the lists and code blocks.
 */
import { parseBlocks, parseInline } from "./markdown";

/**
 * Draws one line of inline Markdown: plain text, `code`, **bold** and ==mark==.
 * Input: the text. Output: React elements, no raw HTML. No side effects.
 */
export function InlineText({ text }: { text: string }) {
  return (
    <>
      {parseInline(text).map((piece, i) => {
        if (piece.type === "code") return <code key={i}>{piece.text}</code>;
        if (piece.type === "bold") return <b key={i}>{piece.text}</b>;
        if (piece.type === "mark") return <mark key={i}>{piece.text}</mark>;
        return <span key={i}>{piece.text}</span>;
      })}
    </>
  );
}

/**
 * Draws a whole Markdown answer: paragraphs, headings, lists and code blocks.
 * Input: the Markdown text (may be half-streamed; an open code block runs to the end).
 * Output: a `.md` div of React elements. No side effects.
 */
export function MarkdownView({ text }: { text: string }) {
  return (
    <div className="md">
      {parseBlocks(text).map((block, i) => {
        switch (block.type) {
          case "code":
            return <pre key={i} className="md-code">{block.text}</pre>;
          case "heading":
            return <h4 key={i}><InlineText text={block.text} /></h4>;
          case "list": {
            const items = block.items.map((item, j) => <li key={j}><InlineText text={item} /></li>);
            return block.ordered ? <ol key={i}>{items}</ol> : <ul key={i}>{items}</ul>;
          }
          case "paragraph":
            return <p key={i}><InlineText text={block.text} /></p>;
        }
      })}
    </div>
  );
}

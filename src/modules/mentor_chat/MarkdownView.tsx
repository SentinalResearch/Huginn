/**
 * `mentor_chat` module: draws a Markdown answer using the blocks from markdown.ts.
 * Builds React elements only (no raw HTML), so model output can never inject markup.
 */
import { parseBlocks, parseInline } from "./markdown";

/** Draws inline pieces: plain text, `code` and **bold**. */
function InlineText({ text }: { text: string }) {
  return (
    <>
      {parseInline(text).map((piece, i) =>
        piece.type === "code" ? <code key={i}>{piece.text}</code> : piece.type === "bold" ? <b key={i}>{piece.text}</b> : <span key={i}>{piece.text}</span>,
      )}
    </>
  );
}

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

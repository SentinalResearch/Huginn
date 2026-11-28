/**
 * Close screen: one paragraph of mentor text with ==marks== drawn as <mark> and `code` as
 * <code>, the mentor's usual highlights (see the prompts module).
 *
 * The Project screen has the same small piece (screens never import each other); it could move
 * into ui_kit as a shared piece.
 */

/** A piece of text: plain, highlighted, or code. */
export interface MarkedPiece {
  kind: "text" | "mark" | "code";
  text: string;
}

/** Splits text at ==marks==, **bold** (drawn as a mark too) and `code`. Pure; tested in closeData.test.ts. */
export function markedPieces(text: string): MarkedPiece[] {
  const pieces: MarkedPiece[] = [];
  const pattern = /==(.+?)==|\*\*(.+?)\*\*|`([^`]+)`/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const at = match.index ?? 0;
    if (at > last) pieces.push({ kind: "text", text: text.slice(last, at) });
    pieces.push(match[3] !== undefined ? { kind: "code", text: match[3] } : { kind: "mark", text: match[1] ?? match[2] });
    last = at + match[0].length;
  }
  if (last < text.length) pieces.push({ kind: "text", text: text.slice(last) });
  return pieces;
}

/** The paragraph. */
export function MarkedText({ text }: { text: string }) {
  return (
    <p>
      {markedPieces(text).map((piece, index) =>
        piece.kind === "mark" ? <mark key={index}>{piece.text}</mark> : piece.kind === "code" ? <code key={index}>{piece.text}</code> : piece.text,
      )}
    </p>
  );
}

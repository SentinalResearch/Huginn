/**
 * Map screen: shows a model's short note with its `backticks` as code, the only markup the
 * line-notes prompt asks for. Everything else is plain text (React escapes it), so a note can
 * never inject markup.
 */

/** A note with `code` spans. */
export function InlineCode({ text }: { text: string }) {
  // Splitting on a capturing group keeps the code parts at the odd indexes.
  const parts = text.split(/`([^`]+)`/);
  return <>{parts.map((part, i) => (i % 2 === 1 ? <code key={i}>{part}</code> : part))}</>;
}

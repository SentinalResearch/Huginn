/**
 * `ui_kit` module: Huginn's mark, the ink disc with the blue one behind it, as on
 * sentinalresearch.com. Used by the header and the welcome pages. Size comes from the caller's
 * CSS (`.hmark`); the colours are the brand's ink and accent, so it follows light and dark.
 */

/** The mark. Decorative: the name or a heading is always next to it. */
export function HuginnMark() {
  return (
    <svg className="hmark" viewBox="0 0 24 24" aria-hidden>
      <circle cx="16.4" cy="16.4" r="5" fill="var(--accent)" />
      <circle cx="9.6" cy="9.6" r="7.4" fill="var(--ink)" />
    </svg>
  );
}

/**
 * Screen: Close: final checks, report, docs, ship it, what's next. Owner: Agent F.
 *
 * PLACEHOLDER from the foundation. The owner replaces this with the screen from
 * docs/design/mentor-editor.html (section id "v-close"), keeping the props contract in
 * src/screens/types.ts.
 */
import type { CloseScreenProps } from "../types";

export function CloseScreen({ active }: CloseScreenProps) {
  return (
    <section className={`view${active ? " on" : ""}`} id="v-close" aria-hidden={!active}>
      <div style={{ padding: 48 }} className="muted">CloseScreen is being built.</div>
    </section>
  );
}

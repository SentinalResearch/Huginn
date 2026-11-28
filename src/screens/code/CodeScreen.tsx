/**
 * Screen: Code: full-width editor; Files, Terminal and Mentor panels dock around it; footer bar. Owner: Agent C.
 *
 * PLACEHOLDER from the foundation. The owner replaces this with the screen from
 * docs/design/mentor-editor.html (section id "v-code"), keeping the props contract in
 * src/screens/types.ts.
 */
import type { CodeScreenProps } from "../types";

export function CodeScreen({ active }: CodeScreenProps) {
  return (
    <section className={`view${active ? " on" : ""}`} id="v-code" aria-hidden={!active}>
      <div style={{ padding: 48 }} className="muted">CodeScreen is being built.</div>
    </section>
  );
}

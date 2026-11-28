/**
 * Screen: Start: living code art, New project (folder, environment) and Existing project. Owner: Agent A.
 *
 * PLACEHOLDER from the foundation. The owner replaces this with the screen from
 * docs/design/mentor-editor.html (section id "v-start"), keeping the props contract in
 * src/screens/types.ts.
 */
import type { StartScreenProps } from "../types";

export function StartScreen({ active }: StartScreenProps) {
  return (
    <section className={`view${active ? " on" : ""}`} id="v-start" aria-hidden={!active}>
      <div style={{ padding: 48 }} className="muted">StartScreen is being built.</div>
    </section>
  );
}

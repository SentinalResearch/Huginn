/**
 * Screen: Project: milestone road on the left, one wide main with tasks and tickets. Owner: Agent F.
 *
 * PLACEHOLDER from the foundation. The owner replaces this with the screen from
 * docs/design/mentor-editor.html (section id "v-project"), keeping the props contract in
 * src/screens/types.ts.
 */
import type { ScreenProps } from "../types";

export function ProjectScreen({ active }: ScreenProps) {
  return (
    <section className={`view${active ? " on" : ""}`} id="v-project" aria-hidden={!active}>
      <div style={{ padding: 48 }} className="muted">ProjectScreen is being built.</div>
    </section>
  );
}

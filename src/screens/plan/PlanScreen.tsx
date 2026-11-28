/**
 * Screen: Plan: chat with the planner on the left, the plan drawing itself on the right. Owner: Agent B.
 *
 * PLACEHOLDER from the foundation. The owner replaces this with the screen from
 * docs/design/mentor-editor.html (section id "v-plan"), keeping the props contract in
 * src/screens/types.ts.
 */
import type { ScreenProps } from "../types";

export function PlanScreen({ active }: ScreenProps) {
  return (
    <section className={`view${active ? " on" : ""}`} id="v-plan" aria-hidden={!active}>
      <div style={{ padding: 48 }} className="muted">PlanScreen is being built.</div>
    </section>
  );
}

/**
 * Close screen: the left rail (`.pjl` in the mockup's `#v-close`): "Final checks" with the
 * mockup's animated ticks, and "On this page" links that scroll to each section.
 *
 * The ticks play like the mockup's `playClose()`: each passing check turns blue one after
 * another, 400 ms after the page shows and 280 ms apart (at once with reduced motion).
 */
import { useEffect, useState } from "react";
import type { CheckLine } from "./closeData";

/** The mockup's tick timings. */
const FIRST_TICK_MS = 400;
const TICK_GAP_MS = 280;

/** The sections "On this page" links to, by element id. */
const SECTIONS = [
  { id: "clRep", label: "Report" },
  { id: "clDocs", label: "Docs" },
  { id: "clShip", label: "Ship it" },
  { id: "clNext", label: "What's next" },
];

/** Props for CloseRail. */
export interface CloseRailProps {
  checks: CheckLine[];
  /** Changes on each visit, so the ticks play again. */
  visit: number;
}

/** Final checks and the page's contents. */
export function CloseRail({ checks, visit }: CloseRailProps) {
  const shown = useTickCount(checks.length, visit);
  return (
    <aside className="pjl">
      <p className="over">Final checks</p>
      <ul className="checks">
        {checks.map((check, index) => (
          <li key={check.label} className={check.ok && index < shown ? "ok" : undefined}>
            <span className="bx">
              <svg viewBox="0 0 10 10"><path d="M2 5.2l2 2 4-4.4" /></svg>
            </span>
            {check.label}
            <small>{check.detail}</small>
          </li>
        ))}
      </ul>
      <p className="over">On this page</p>
      <nav className="toc">
        {SECTIONS.map((section) => (
          <a
            key={section.id}
            href={`#${section.id}`}
            onClick={(event) => {
              event.preventDefault();
              document.getElementById(section.id)?.scrollIntoView({ behavior: "smooth" });
            }}
          >
            {section.label}
          </a>
        ))}
      </nav>
    </aside>
  );
}

/** How many checks may show their tick yet; counts up after each new `visit`. */
function useTickCount(total: number, visit: number): number {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    setShown(0);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (calm) {
      setShown(total);
      return;
    }
    const timers = Array.from({ length: total }, (_, index) => setTimeout(() => setShown(index + 1), FIRST_TICK_MS + index * TICK_GAP_MS));
    return () => timers.forEach(clearTimeout);
  }, [total, visit]);
  return shown;
}

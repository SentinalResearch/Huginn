/**
 * `ui_kit` module: shows one of the app's icons. The drawings, and how to add one, are in
 * iconArt.tsx. Used by the header, the footer, the tabs, the Terminal and every sheet, so all
 * icons change in one place.
 */
import { ICON_ART, IconName } from "./iconArt";

/**
 * One icon, in the colour of the text around it. Hidden from screen readers: the button around
 * it carries the label.
 *
 * @param className Optional: extra classes, for a caller that animates its icon.
 */
export function Icon({ name, className = "" }: { name: IconName; className?: string }) {
  return (
    <svg className={`icon ${className}`.trimEnd()} viewBox="0 0 16 16" aria-hidden>
      {ICON_ART[name]}
    </svg>
  );
}

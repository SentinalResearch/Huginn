/**
 * `ui_kit` module: the app's line icons, drawn from opencode's icon set.
 *
 * Copied from opencode (packages/ui/src/icons/catalog.ts, commit 325012a1, MIT; licence in
 * LICENSE-opencode), under names that say what Huginn uses them for. Thin 1 px strokes
 * in `currentColor`; size and colour come from the button around them. Used by the header, the
 * tabs, the Terminal and every sheet, so one place changes them all.
 */
import type { ReactNode } from "react";

/** Each icon's drawing and the box it is drawn in. */
const ICONS = {
  settings: {
    viewBox: "0 0 16 16",
    art: (
      <>
        <path d="M1.5 11V5L8 1L14.5 5V11L8 15L1.5 11Z" strokeLinecap="round" strokeLinejoin="round" stroke="currentColor"/>
        <path d="M10.5 8C10.5 9.38071 9.38071 10.5 8 10.5C6.61929 10.5 5.5 9.38071 5.5 8C5.5 6.61929 6.61929 5.5 8 5.5C9.38071 5.5 10.5 6.61929 10.5 8Z" stroke="currentColor"/>
      </>
    ),
  },
  search: {
    viewBox: "0 0 16 16",
    art: (
      <>
        <path d="M11.5 7C11.5 9.48528 9.48528 11.5 7 11.5C4.51472 11.5 2.5 9.48528 2.5 7C2.5 4.51472 4.51472 2.5 7 2.5C9.48528 2.5 11.5 4.51472 11.5 7Z" stroke="currentColor"/>
        <path d="M13.5 13.5L10.5 10.5" strokeLinecap="round" stroke="currentColor"/>
      </>
    ),
  },
  folder: {
    viewBox: "0 0 16 16",
    art: (
      <>
        <path d="M1.5 13.5V2.5H5.5L8.5 5.5H14.5V13.5H1.5Z" strokeLinecap="round" strokeLinejoin="round" stroke="currentColor"/>
      </>
    ),
  },
  terminal: {
    viewBox: "0 0 16 16",
    art: (
      <>
        <path d="M4.5 11.5L7.5 8.5L4.5 5.5M11.5 11.5H8.5" strokeLinecap="round" strokeLinejoin="round" stroke="currentColor"/>
        <path d="M1.5 14.25V1.75C1.5 1.61193 1.61193 1.5 1.75 1.5H14.25C14.3881 1.5 14.5 1.61193 14.5 1.75V14.25C14.5 14.3881 14.3881 14.5 14.25 14.5H1.75C1.61193 14.5 1.5 14.3881 1.5 14.25Z" strokeLinecap="round" stroke="currentColor"/>
      </>
    ),
  },
  plus: {
    viewBox: "0 0 16 16",
    art: (
      <>
        <path d="M8 2.5V8M8 8V13.5M8 8H2.5M8 8H13.5" strokeLinecap="round" strokeLinejoin="round" stroke="currentColor"/>
      </>
    ),
  },
  close: {
    viewBox: "0 0 16 16",
    art: (
      <>
        <path d="M4.5 11.5L8 8M8 8L11.5 4.5M8 8L4.5 4.5M8 8L11.5 11.5" strokeLinecap="round" stroke="currentColor"/>
      </>
    ),
  },
  trash: {
    viewBox: "0 0 16 16",
    art: (
      <>
        <path d="M5.5 4.5H2.5L4 14.5H12L13.5 4.5H10.5M5.5 4.5V1.5H10.5V4.5M5.5 4.5H10.5M6.5 11.5L6 7M9.5 11.5L10 7" strokeLinecap="round" strokeLinejoin="round" stroke="currentColor"/>
      </>
    ),
  },
  arrowUp: {
    viewBox: "0 0 16 16",
    art: (
      <>
        <path d="M8 12.5V3.5M11.5 7L8 3.5L4.5 7" strokeLinecap="round" strokeLinejoin="round" stroke="currentColor"/>
      </>
    ),
  },
  arrowLeft: {
    viewBox: "0 0 16 16",
    art: (
      <>
        <g transform="rotate(270 8 8)">
        <path d="M8 12.5V3.5M11.5 7L8 3.5L4.5 7" strokeLinecap="round" strokeLinejoin="round" stroke="currentColor"/>
        </g>
      </>
    ),
  },
  arrowRight: {
    viewBox: "0 0 16 16",
    art: (
      <>
        <g transform="rotate(90 8 8)">
        <path d="M8 12.5V3.5M11.5 7L8 3.5L4.5 7" strokeLinecap="round" strokeLinejoin="round" stroke="currentColor"/>
        </g>
      </>
    ),
  },
  chevronDown: {
    viewBox: "0 0 16 16",
    art: (
      <>
        <g transform="rotate(180 8 8)">
        <path d="M4.5 9.5L8 6.5L11.5 9.5" strokeLinecap="round" strokeLinejoin="round" stroke="currentColor"/>
        </g>
      </>
    ),
  },
  branch: {
    viewBox: "0 0 16 16",
    art: (
      <>
        <circle cx="5" cy="12" r="1.5" stroke="currentColor"/>
        <path d="M5.22983 10.4384V5.43842M6.55305 11.8019H8.83276C9.94392 11.8019 10.8421 10.8962 10.8327 9.78506L10.7966 5.50012" strokeLinecap="round" strokeLinejoin="round" stroke="currentColor"/>
        <circle cx="5" cy="4" r="1.5" stroke="currentColor"/>
        <circle cx="11" cy="4" r="1.5" stroke="currentColor"/>
      </>
    ),
  },
  split: {
    viewBox: "0 0 16 16",
    art: (
      <>
        <path d="M14.5 13.5H1.5V2.5H14.5V13.5Z" strokeLinecap="round" strokeLinejoin="round" stroke="currentColor"/>
        <rect opacity="0.5" x="3" y="4" width="4" height="8" fill="currentColor"/>
        <rect opacity="0.5" x="9" y="4" width="4" height="8" fill="currentColor"/>
      </>
    ),
  },
  flask: {
    viewBox: "0 0 16 16",
    art: (
      <>
        <path d="M10.5 2.5V6.5L11.3571 8.5M10.5 2.5H5.5M10.5 2.5H12.5M5.5 2.5V6.5L4.21429 9.5M5.5 2.5H3.5M4.21429 9.5L2.5 13.5H13.5L11.3571 8.5M4.21429 9.5L11.3571 8.5" strokeLinecap="round" strokeLinejoin="round" stroke="currentColor"/>
      </>
    ),
  },
  panelLeft: {
    viewBox: "0 0 20 20",
    art: (
      <>
        <path d="M2.91675 2.91699L2.91675 2.41699L2.41675 2.41699L2.41675 2.91699L2.91675 2.91699ZM17.0834 2.91699L17.5834 2.91699L17.5834 2.41699L17.0834 2.41699L17.0834 2.91699ZM17.0834 17.0837L17.0834 17.5837L17.5834 17.5837L17.5834 17.0837L17.0834 17.0837ZM2.91675 17.0837L2.41675 17.0837L2.41675 17.5837L2.91675 17.5837L2.91675 17.0837ZM7.41674 17.0837L7.41674 17.5837L8.41674 17.5837L8.41674 17.0837L7.91674 17.0837L7.41674 17.0837ZM8.41674 2.91699L8.41674 2.41699L7.41674 2.41699L7.41674 2.91699L7.91674 2.91699L8.41674 2.91699ZM2.91675 2.91699L2.91675 3.41699L17.0834 3.41699L17.0834 2.91699L17.0834 2.41699L2.91675 2.41699L2.91675 2.91699ZM17.0834 2.91699L16.5834 2.91699L16.5834 17.0837L17.0834 17.0837L17.5834 17.0837L17.5834 2.91699L17.0834 2.91699ZM17.0834 17.0837L17.0834 16.5837L2.91675 16.5837L2.91675 17.0837L2.91675 17.5837L17.0834 17.5837L17.0834 17.0837ZM2.91675 17.0837L3.41675 17.0837L3.41675 2.91699L2.91675 2.91699L2.41675 2.91699L2.41675 17.0837L2.91675 17.0837ZM7.91674 17.0837L8.41674 17.0837L8.41674 2.91699L7.91674 2.91699L7.41674 2.91699L7.41674 17.0837L7.91674 17.0837Z" fill="currentColor"/>
      </>
    ),
  },
  panelBottom: {
    viewBox: "0 0 20 20",
    art: (
      <>
        <path d="M2.91699 17.0832L2.41699 17.0832L2.41699 17.5832L2.91699 17.5832L2.91699 17.0832ZM2.91699 2.91653L2.91699 2.41653L2.41699 2.41653L2.41699 2.91653L2.91699 2.91653ZM17.0837 2.91653L17.5837 2.91653L17.5837 2.41653L17.0837 2.41653L17.0837 2.91653ZM17.0837 17.0832L17.5837 17.0832L17.5837 17.5832L17.0837 17.5832L17.0837 17.0832ZM17.0837 12.5827L17.5837 12.5827L17.5837 11.5827L17.0837 11.5827L17.0837 12.0827L17.0837 12.5827ZM2.91699 11.5827L2.41699 11.5827L2.41699 12.5827L2.91699 12.5827L2.91699 12.0827L2.91699 11.5827ZM2.91699 17.0832L3.41699 17.0832L3.41699 2.91653L2.91699 2.91653L2.41699 2.91653L2.41699 17.0832L2.91699 17.0832ZM2.91699 2.91653L2.91699 3.41653L17.0837 3.41653L17.0837 2.91653L17.0837 2.41653L2.91699 2.41653L2.91699 2.91653ZM17.0837 2.91653L16.5837 2.91653L16.5837 17.0832L17.0837 17.0832L17.5837 17.0832L17.5837 2.91653L17.0837 2.91653ZM17.0837 17.0832L17.0837 16.5832L2.91699 16.5832L2.91699 17.0832L2.91699 17.5832L17.0837 17.5832L17.0837 17.0832ZM17.0837 12.0827L17.0837 11.5827L2.91699 11.5827L2.91699 12.0827L2.91699 12.5827L17.0837 12.5827L17.0837 12.0827Z" fill="currentColor"/>
      </>
    ),
  },
  focus: {
    viewBox: "0 0 16 16",
    art: (
      <>
        <path d="M2.5 6V2.5H6M10 2.5H13.5V6M13.5 10V13.5H10M6 13.5H2.5V10" stroke="currentColor" strokeLinecap="square"/>
      </>
    ),
  },
} satisfies Record<string, { viewBox: string; art: ReactNode }>;

/** The icons there are. */
export type IconName = keyof typeof ICONS;

/** One icon. Hidden from screen readers: the button around it carries the label. */
export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox={ICONS[name].viewBox} aria-hidden>
      {ICONS[name].art}
    </svg>
  );
}

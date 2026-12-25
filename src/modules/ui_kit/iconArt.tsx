/**
 * `ui_kit` module: the drawings of Huginn's icons, line icons and file types alike. Our own set,
 * drawn for the brand look (docs/design/README.md, "Icons"). `Icon.tsx` and `FileIcon.tsx` show them.
 *
 * How they are drawn, so a new one fits in:
 * - A 16 × 16 box, with 1.5 to 2 left free around the drawing.
 * - Straight lines and square corners, like the app's boxes. The only curves are full circles,
 *   which come from the mark (HuginnMark.tsx).
 * - Lines only; the width, square ends and colour are set once, in src/styles/brand/03-controls.css.
 * - `solid` fills a part with the line's own colour. `accent` fills it with the brand's blue: only
 *   for the Mentor's disc. `pane` is the part of a panel button that fills while its panel is open.
 */
import type { ReactNode } from "react";

/** Each drawing, by what it means in the app, not by what it looks like. */
export const ICON_ART = {
  // Actions and places.
  settings: <><path d="M2 5h6M13 5h1M2 11h1M8 11h6" /><circle cx="10.5" cy="5" r="2" /><circle cx="5.5" cy="11" r="2" /></>,
  search: <><circle cx="7" cy="7" r="4.5" /><path d="M10.5 10.5L14 14" /></>,
  folder: <path d="M2 13V3h4.5l2 2H14v8z" />,
  plus: <path d="M8 3v10M3 8h10" />,
  close: <path d="M4 4l8 8M12 4l-8 8" />,
  trash: <path d="M2.5 4.5h11M6 4.5V2h4v2.5M4 4.5V14h8V4.5M6.75 7.5v3.5M9.25 7.5v3.5" />,
  arrowUp: <path d="M8 13V3.5M4 7.5l4-4 4 4" />,
  arrowLeft: <path d="M13 8H3.5M7.5 4l-4 4 4 4" />,
  arrowRight: <path d="M3 8h9.5M8.5 4l4 4-4 4" />,
  chevronDown: <path d="M4.5 6.5L8 10l3.5-3.5" />,
  chevronRight: <path d="M6.5 4.5L10 8l-3.5 3.5" />,
  // Working on code.
  run: <path className="solid" d="M4.5 3v10L13 8z" />,
  /** Step through: lines of code, and the arrow going down them. */
  step: <path d="M2 3h12M2 8h5M2 13h5M11 7v7M8.5 11.5L11 14l2.5-2.5" />,
  flask: <path d="M4.5 2h7M6 2v5l-3.5 7h11L10 7V2M4.5 10h7" />,
  branch: <><circle cx="4.5" cy="4" r="1.75" /><circle cx="4.5" cy="12" r="1.75" /><circle cx="11.5" cy="4" r="1.75" /><path d="M4.5 5.75v4.5M11.5 5.75V8h-7" /></>,
  split: <path d="M2 3h12v10H2zM8 3v10" />,
  panelLeft: <><path className="pane" d="M2 3h4.5v10H2z" /><path d="M2 3h12v10H2zM6.5 3v10" /></>,
  panelBottom: <><path className="pane" d="M2 9h12v4H2z" /><path d="M2 3h12v10H2zM2 9h12" /></>,
  focus: <path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" />,
  /** The Mentor: a speech box with the mark's blue disc. `spk` lets the Setup check grow it on waking. */
  mentor: <><path d="M2 2.5h12v9H8L5 14v-2.5H2z" /><circle className="accent spk" cx="8" cy="7" r="2" /></>,
  // File types.
  filePython: <path d="M5 5V2h6v6H5v3M11 11v3H5V8M2 11V5h6M14 5v6H8" />,
  fileNotebook: <><path d="M4 2h10v12H4zM2 5h2M2 8h2M2 11h2" /><circle cx="9" cy="8" r="2" /></>,
  fileText: <path d="M2.5 4h11M2.5 8h11M2.5 12h7" />,
  fileReadme: <><path d="M3 2h10v12H3z" /><circle className="solid" cx="8" cy="5.25" r=".9" /><path d="M8 8v3.5" /></>,
  fileData: <path d="M6 2.5H4v4L2.5 8 4 9.5v4h2M10 2.5h2v4L13.5 8 12 9.5v4h-2" />,
  fileOptions: <><path d="M2 5h2M9 5h5M2 11h5M12 11h2" /><path d="M5 3h3v4H5zM8 9h3v4H8z" /></>,
  fileTable: <path d="M2 3h12v10H2zM2 6.5h12M2 9.75h12M6.5 3v10" />,
  fileDatabase: <path d="M3 2.5h10v11H3zM3 6h10M3 9.75h10M5 4.25h.5M5 7.9h.5M5 11.6h.5" />,
  fileCode: <path d="M5 4.5L1.5 8 5 11.5M11 4.5L14.5 8 11 11.5M9 3l-2 10" />,
  fileImage: <><path d="M2 3h12v10H2zM2 11.5l3.5-3.5 2.5 2.5L10.5 8 14 11.5" /><circle className="solid" cx="6" cy="5.75" r=".9" /></>,
  fileConsole: <path d="M2 3h12v10H2zM4.5 5.75L6.75 8 4.5 10.25M8.5 10.25h3" />,
  fileDocument: <path d="M3 2h6.5L13 5.5V14H3zM9.5 2v3.5H13" />,
} satisfies Record<string, ReactNode>;

/** The icons there are. */
export type IconName = keyof typeof ICON_ART;

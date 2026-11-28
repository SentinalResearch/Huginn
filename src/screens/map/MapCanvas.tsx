/**
 * Map screen: the diagram at the top. A column per code file with a box per function, the data
 * files at the bottom of the last code column, the tests in the last column, and curved lines
 * for calls, data reads and writes, and tests. Picking a box highlights its lines and fades the
 * boxes it is not joined to.
 *
 * Matches the design's `.mcanvas` (Map tab of "Huginn: design directions"; CSS in
 * src/styles/design/14-map.css). The lines are drawn like the design's `mDraw()`: measured
 * from the boxes on screen into one absolutely placed SVG, again whenever the canvas resizes.
 */
import { useLayoutEffect, useRef } from "react";
import { dataId } from "../../modules/code_map";
import type { Dot, MapColumn, MapEdge, MapFunction } from "../../modules/code_map";

/** How far a line between two boxes in the same column bows out to the left, in px (the design's 36). */
const SAME_COLUMN_BOW = 36;
/** Size of an arrowhead, in px: length and half its height (the design's 6 and 3.5). */
const ARROW_LENGTH = 6;
const ARROW_HALF = 3.5;

export interface MapCanvasProps {
  columns: MapColumn[];
  edges: MapEdge[];
  /** The picked box, or null. */
  selected: string | null;
  /** Boxes joined to the picked one (and the picked one), which stay bright. */
  related: Set<string>;
  /** The dot of a box (tests pass, fail, or none), and the dot of a test box. */
  dotOf: (fn: MapFunction) => Dot;
  onPick: (id: string) => void;
  /** Double-click on a box: open that function in the Code screen. */
  onOpen: (id: string) => void;
}

/** The diagram. Pure display; all data comes in through props. */
export function MapCanvas({ columns, edges, selected, related, dotOf, onPick, onOpen }: MapCanvasProps) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  useEdgeDrawing(canvasRef, svgRef, edges, selected);
  useKeepPickedInView(canvasRef, selected);

  return (
    // The diagram scrolls in its own area, so the picked function below stays in view.
    <div className="mscroll">
    <div
      className={`mcanvas${selected ? " focus" : ""}`}
      ref={canvasRef}
      // The design has four fixed columns; a real project has as many as it has files.
      style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(200px, 1fr))` }}
    >
      <svg className="medges" ref={svgRef} aria-hidden />
      {columns.map((column) => (
        <div className={`mcol${column.kind === "tests" ? " tests" : ""}`} key={column.title}>
          {column.groups.map((group, index) => (
            <Group key={group.title} title={column.groups.length > 1 || index > 0 ? group.title : column.title}>
              {group.functions.map((fn) => (
                <FunctionBox key={fn.id} fn={fn} dot={dotOf(fn)} selected={fn.id === selected} related={related.has(fn.id)} onPick={onPick} onOpen={onOpen} />
              ))}
            </Group>
          ))}
          {column.data.length > 0 && (
            <>
              <p className="mfile mdata">data</p>
              {column.data.map((file) => (
                <div key={file} className={`mnode data${related.has(dataId(file)) ? " rel" : ""}`} data-f={dataId(file)}>
                  {file}
                </div>
              ))}
            </>
          )}
        </div>
      ))}
    </div>
    </div>
  );
}

/**
 * Scrolls the diagram so the picked box is visible, e.g. after clicking a name in the facts
 * column. "nearest" moves only as far as needed, so a box already in view never jumps.
 */
function useKeepPickedInView(canvasRef: React.RefObject<HTMLDivElement | null>, selected: string | null) {
  useLayoutEffect(() => {
    if (!selected) return;
    canvasRef.current?.querySelector<HTMLElement>(`[data-f="${CSS.escape(selected)}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [canvasRef, selected]);
}

/** A file heading and its boxes. */
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <p className="mfile">{title}</p>
      {children}
    </>
  );
}

/** One function's box: a button for code, a quiet row with a pass/fail dot for a test. */
function FunctionBox(props: { fn: MapFunction; dot: Dot; selected: boolean; related: boolean; onPick: (id: string) => void; onOpen: (id: string) => void }) {
  const { fn, dot, selected, related, onPick, onOpen } = props;
  const state = `${selected ? " sel" : ""}${related ? " rel" : ""}`;
  if (fn.isTest) {
    // `ok` / `bad` colour the dot (design); `unrun` is the app's grey dot before any test run.
    const result = dot === "none" ? " unrun" : ` ${dot}`;
    return (
      <button className={`mnode test${result}${state}`} data-f={fn.id} onClick={() => onPick(fn.id)} onDoubleClick={() => onOpen(fn.id)} title={`${fn.file} · double-click to open in code`}>
        {fn.qualname}
      </button>
    );
  }
  return (
    <button className={`mnode${state}`} data-f={fn.id} onClick={() => onPick(fn.id)} onDoubleClick={() => onOpen(fn.id)} title={`${fn.doc || fn.file} · double-click to open in code`}>
      {fn.className ? `${fn.className}.${fn.signature}` : fn.signature}
      <i className={`tb ${dot}`} />
    </button>
  );
}

/**
 * Draws the lines into `svgRef` after every render (boxes move when data or test results
 * change) and whenever the canvas changes size.
 * Side effect: writes the SVG's markup directly (the design does the same); React never owns
 * its children, so there is nothing for React to fight with.
 */
function useEdgeDrawing(
  canvasRef: React.RefObject<HTMLDivElement | null>,
  svgRef: React.RefObject<SVGSVGElement | null>,
  edges: MapEdge[],
  selected: string | null,
) {
  // The latest inputs, read by the resize observer, which is set up once.
  const latest = useRef({ edges, selected });
  latest.current = { edges, selected };
  const draw = useRef(() => {
    const canvas = canvasRef.current;
    const svg = svgRef.current;
    // Hidden screen (offsetParent is null): nothing to measure; it draws again when shown.
    if (!canvas || !svg || !canvas.offsetParent) return;
    svg.innerHTML = edgesMarkup(canvas, latest.current.edges, latest.current.selected);
  });

  // No dependency list on purpose: every render may have moved a box.
  useLayoutEffect(() => draw.current());

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() => draw.current());
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [canvasRef]);
}

/** The SVG markup of every line, measured from the boxes inside `canvas`. */
function edgesMarkup(canvas: HTMLElement, edges: MapEdge[], selected: string | null): string {
  const box = canvas.getBoundingClientRect();
  const nodeOf = (id: string) => canvas.querySelector<HTMLElement>(`[data-f="${CSS.escape(id)}"]`);
  let markup = "";
  for (const edge of edges) {
    const from = nodeOf(edge.from);
    const to = nodeOf(edge.to);
    if (!from || !to) continue;
    const on = edge.from === selected || edge.to === selected;
    // A test line is green when its test passes, red when it fails (design: `.okp`).
    const testClass = edge.kind === "test" ? (from.classList.contains("ok") ? " okp" : from.classList.contains("unrun") ? " unrun" : "") : "";
    const { path, arrow } = curve(from.getBoundingClientRect(), to.getBoundingClientRect(), box);
    const kind = edge.kind === "call" ? "" : edge.kind;
    markup += `<path class="${kind}${on ? " on" : ""}${testClass}" d="${path}"/>`;
    if (edge.kind !== "test") markup += `<path class="ah${on ? " on" : ""}" style="stroke:none" d="${arrow}"/>`;
  }
  return markup;
}

/**
 * A smooth S-curve from box `a` to box `b` (both screen rectangles), in canvas coordinates,
 * plus a small arrowhead at `b`. Same column: out of the left edges and back, bowing left.
 * Otherwise: from the facing edges. The same geometry as the design's `mDraw()`.
 */
function curve(a: DOMRect, b: DOMRect, canvas: DOMRect): { path: string; arrow: string } {
  const y1 = a.top + a.height / 2 - canvas.top;
  const y2 = b.top + b.height / 2 - canvas.top;
  const sameColumn = Math.abs(b.left - a.left) < 5;
  let x1: number;
  let x2: number;
  if (sameColumn) [x1, x2] = [a.left - canvas.left, b.left - canvas.left];
  else if (b.left > a.left) [x1, x2] = [a.right - canvas.left, b.left - canvas.left];
  else [x1, x2] = [a.left - canvas.left, b.right - canvas.left];
  const middle = sameColumn ? x1 - SAME_COLUMN_BOW : (x1 + x2) / 2;
  const direction = sameColumn || x2 > x1 ? -1 : 1;
  return {
    path: `M${x1},${y1} C${middle},${y1} ${middle},${y2} ${x2},${y2}`,
    arrow: `M${x2},${y2} l${ARROW_LENGTH * direction},-${ARROW_HALF} l0,${ARROW_HALF * 2}z`,
  };
}

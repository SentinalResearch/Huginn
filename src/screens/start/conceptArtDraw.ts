/**
 * Start screen concept art: draws one moment of a scene on a 2D canvas.
 *
 * Called every animation frame by conceptArt.ts. Ported from the `draw()` function of the
 * `Art` script in docs/design/mentor-editor.html: same layers in the same order (line
 * numbers, yellow highlights, tokens, caret, links, milestone rings).
 */
import { Ring, Scene, TOKEN_HEIGHT, TYPE_MS_PER_PX, easeOut } from "./conceptArtScene";

/** The design colours the art paints with, read from CSS variables. */
export interface Colours { ink: string; kw: string; str: string; num: string; cm: string; mark: string; line: string; bg: string; acc: string }

/** Point `s` (0..1) on the soft curve from a line's end to a ring (control point level with the line). */
function curvePoint(a: { x: number; y: number }, b: { x: number; y: number }, s: number) {
  const middleX = (a.x + b.x) / 2;
  const x = (1 - s) * (1 - s) * a.x + 2 * (1 - s) * s * middleX + s * s * b.x;
  const y = (1 - s) * (1 - s) * a.y + 2 * (1 - s) * s * a.y + s * s * b.y;
  return { x, y };
}

/** Reads the design colours now, so a theme switch shows on the next frame. */
export function readColours(): Colours {
  const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return { ink: css("--ink"), kw: css("--accent"), str: css("--ok"), num: css("--warn"), cm: css("--mute"), mark: css("--mark"), line: css("--line2"), bg: css("--bg"), acc: css("--accent") };
}

/** Draws one moment `time` (ms of art time) of the scene. */
export function drawScene(cx: CanvasRenderingContext2D, scene: Scene, time: number, fade: number, width: number, height: number, colours: Colours) {
  cx.clearRect(0, 0, width, height);
  drawLineNumbers(cx, scene, time, fade, colours);
  cx.globalAlpha = fade;
  drawHighlights(cx, scene, time, colours);
  const caret = drawTokens(cx, scene, time, fade, colours);
  cx.globalAlpha = fade;
  // The caret blinks every 530 ms (the macOS rate) and rests once typing is done.
  if (caret && time < scene.length - 1200 && Math.floor(time / 530) % 2 === 0) {
    cx.fillStyle = colours.acc;
    roundRect(cx, caret.x, caret.y - 9, 2, 18, 1);
    cx.fill();
  }
  drawLinks(cx, scene, time, colours);
  drawRings(cx, scene, time, fade, colours);
  cx.globalAlpha = 1;
}

// A rounded rectangle path; falls back to a square one in engines without roundRect.
function roundRect(cx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  cx.beginPath();
  if (cx.roundRect) cx.roundRect(x, y, w, h, r);
  else cx.rect(x, y, w, h);
}

// Faint dashes left of each line, brighter once the line has started typing.
function drawLineNumbers(cx: CanvasRenderingContext2D, scene: Scene, time: number, fade: number, colours: Colours) {
  cx.globalAlpha = fade;
  cx.fillStyle = colours.line;
  for (const row of scene.rows) {
    const typed = row.tokens.length > 0 && time > row.tokens[0].at;
    roundRect(cx, row.x - 40, row.y - 1, 10, 2, 1);
    cx.globalAlpha = fade * (typed ? 0.9 : 0.35);
    cx.fill();
  }
}

// The mentor's yellow highlight sweeps in behind each linked line.
function drawHighlights(cx: CanvasRenderingContext2D, scene: Scene, time: number, colours: Colours) {
  for (const link of scene.links) {
    const progress = easeOut((time - link.at) / 600);
    if (progress <= 0) continue;
    cx.fillStyle = colours.mark;
    roundRect(cx, link.row.x - 8, link.row.y - 10, (link.row.end - link.row.x + 16) * progress, 20, 6);
    cx.fill();
  }
}

// Each token grows from the left as it is "typed". Returns where the caret sits now.
function drawTokens(cx: CanvasRenderingContext2D, scene: Scene, time: number, fade: number, colours: Colours) {
  let caret: { x: number; y: number; at: number } | null = null;
  for (const row of scene.rows) {
    for (const token of row.tokens) {
      const progress = easeOut((time - token.at) / (token.width * TYPE_MS_PER_PX));
      if (progress <= 0) continue;
      cx.fillStyle = colours[token.kind === "id" ? "ink" : token.kind];
      // Names stay faint so keywords, strings and numbers read as syntax colour.
      cx.globalAlpha = fade * (token.kind === "id" ? 0.16 : token.kind === "cm" ? 0.18 : 0.55);
      roundRect(cx, token.x, row.y - TOKEN_HEIGHT / 2, token.width * progress, TOKEN_HEIGHT, TOKEN_HEIGHT / 2);
      cx.fill();
      if (progress < 1 || !caret || token.at > caret.at) caret = { x: token.x + token.width * progress + 4, y: row.y, at: token.at };
    }
  }
  return caret;
}

// A dotted curve draws itself from the highlighted line to its milestone, led by a blue dot.
function drawLinks(cx: CanvasRenderingContext2D, scene: Scene, time: number, colours: Colours) {
  const steps = 30;
  for (const link of scene.links) {
    const progress = easeOut((time - link.at - 300) / 900);
    if (progress <= 0) continue;
    const from = { x: link.row.end + 16, y: link.row.y };
    const to = { x: link.ring.x - link.ring.radius - 6, y: link.ring.y };
    cx.strokeStyle = colours.line;
    cx.lineWidth = 1;
    cx.setLineDash([2, 4]);
    cx.beginPath();
    for (let i = 0; i <= steps * progress; i++) {
      const point = curvePoint(from, to, i / steps);
      if (i) cx.lineTo(point.x, point.y);
      else cx.moveTo(point.x, point.y);
    }
    cx.stroke();
    cx.setLineDash([]);
    if (progress < 1) {
      const head = curvePoint(from, to, progress);
      cx.fillStyle = colours.acc;
      cx.beginPath();
      cx.arc(head.x, head.y, 3, 0, Math.PI * 2);
      cx.fill();
    }
  }
}

// The milestone spine, each ring filling clockwise, its label, and a soft pulse when done.
function drawRings(cx: CanvasRenderingContext2D, scene: Scene, time: number, fade: number, colours: Colours) {
  const css = getComputedStyle(document.documentElement);
  const sans = css.getPropertyValue("--sans").trim() || "system-ui, sans-serif";
  const mono = css.getPropertyValue("--mono").trim() || "monospace";
  cx.strokeStyle = colours.line;
  cx.lineWidth = 1;
  cx.beginPath();
  scene.rings.forEach((ring, i) => (i ? cx.lineTo(ring.x, ring.y) : cx.moveTo(ring.x, ring.y)));
  cx.stroke();
  scene.rings.forEach((ring, index) => {
    const progress = easeOut((time - ring.at) / 1100);
    cx.fillStyle = colours.bg;
    cx.beginPath();
    cx.arc(ring.x, ring.y, ring.radius, 0, Math.PI * 2);
    cx.fill();
    cx.strokeStyle = colours.line;
    cx.lineWidth = 1.5;
    cx.beginPath();
    cx.arc(ring.x, ring.y, ring.radius, 0, Math.PI * 2);
    cx.stroke();
    if (progress > 0) {
      cx.strokeStyle = colours.acc;
      cx.lineWidth = 2;
      cx.beginPath();
      cx.arc(ring.x, ring.y, ring.radius, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
      cx.stroke();
    }
    cx.font = `500 12px ${sans}`;
    cx.fillStyle = progress >= 1 ? colours.ink : colours.cm;
    cx.globalAlpha = fade * (progress >= 1 ? 0.9 : 0.5);
    cx.fillText(ring.name, ring.x + 22, ring.y + 4);
    cx.font = `500 11px ${mono}`;
    cx.fillStyle = colours.cm;
    cx.fillText("0" + (index + 1), ring.x + 22, ring.y - 12);
    cx.globalAlpha = fade;
    if (progress >= 1) drawFinishedRing(cx, ring, time, fade, colours);
  });
}

// A filled centre dot, and one ripple that grows and fades as the milestone completes.
function drawFinishedRing(cx: CanvasRenderingContext2D, ring: Ring, time: number, fade: number, colours: Colours) {
  cx.fillStyle = colours.acc;
  cx.beginPath();
  cx.arc(ring.x, ring.y, 4, 0, Math.PI * 2);
  cx.fill();
  const ripple = easeOut((time - ring.at - 1100) / 900);
  if (ripple >= 1) return;
  cx.strokeStyle = colours.acc;
  cx.globalAlpha = fade * (1 - ripple) * 0.5;
  cx.beginPath();
  cx.arc(ring.x, ring.y, ring.radius + ripple * 14, 0, Math.PI * 2);
  cx.stroke();
  cx.globalAlpha = fade;
}

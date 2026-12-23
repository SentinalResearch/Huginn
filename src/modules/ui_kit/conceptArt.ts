/**
 * Concept art (ui_kit): the living art behind the Start screen's greeting and the Setup
 * check's arrival view, drawn on a <canvas>.
 *
 * A program writes itself as soft shapes: tokens type in line by line, a blue caret moves,
 * the mentor highlights a line in yellow and links it to a milestone, and four milestone
 * rings fill. When all four fill, it fades and starts over with a new layout.
 *
 * A faithful port of the `Art` script in docs/design/mentor-editor.html (same numbers, same
 * order of random draws, so it looks the same). Screens use it through `useConceptArt`
 * (useConceptArt.ts), which calls `start()` while the screen shows and `stop()` when it hides. Colours come from the
 * design's CSS variables on <html>, so light and dark follow the app's appearance.
 * It is art: the milestone labels are generic, not the person's real plan.
 *
 * This file only runs the clock (start, stop, resize, fade, restart). The layout of a cycle is
 * in conceptArtScene.ts and the painting in conceptArtDraw.ts.
 */
import { STILL_EXTRA_MS, Scene, TIME_SCALE, buildScene } from "./conceptArtScene";
import { drawScene, readColours } from "./conceptArtDraw";

/** What StartScreen controls. */
export interface ConceptArt {
  /** Sizes the canvas and starts the animation (a still frame under reduced motion). */
  start: () => void;
  /** Stops the animation; the last frame stays on the canvas. */
  stop: () => void;
  /** Draws the finished still frame again with fresh colours (after a theme change) when not animating. */
  redraw: () => void;
  /** Stops and disconnects the resize watcher. Call when the canvas leaves the page. */
  dispose: () => void;
}

/** Creates the art on a canvas, its four rings named `names`. Nothing moves until `start()`. */
export function createConceptArt(canvas: HTMLCanvasElement, names?: string[]): ConceptArt {
  const context = canvas.getContext("2d");
  let width = 0;
  let height = 0;
  let scene: Scene = { rows: [], rings: [], links: [], length: 0 };
  let cycle = 0;
  let startedAt = 0;
  let frameId = 0;
  let running = false;
  let showing = false;
  let fade = 1;

  const prefersStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Matches the canvas buffer to its CSS size; caps at 2x pixels, which is sharp enough.
  function resize() {
    if (!context) return;
    const box = canvas.getBoundingClientRect();
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    width = box.width;
    height = box.height;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function draw(time: number) {
    if (!context) return;
    drawScene(context, scene, time, fade, width, height, readColours());
  }

  function drawStill() {
    fade = 1;
    draw(scene.length + STILL_EXTRA_MS);
  }

  function frame(now: number) {
    if (!running) return;
    const time = (now - startedAt) * TIME_SCALE;
    // Fade in over 0.5 s; after everything filled and rested, fade out over 0.9 s.
    fade = time > scene.length + 2600 ? Math.max(0, 1 - (time - scene.length - 2600) / 900) : Math.min(1, time / 500);
    draw(time);
    if (time > scene.length + 3600) {
      cycle++;
      scene = buildScene(width, height, cycle, names);
      startedAt = now;
    }
    frameId = requestAnimationFrame(frame);
  }

  function start() {
    showing = true;
    resize();
    scene = buildScene(width, height, cycle, names);
    if (prefersStill()) return drawStill();
    running = true;
    startedAt = performance.now();
    cancelAnimationFrame(frameId);
    frameId = requestAnimationFrame(frame);
  }

  function stop() {
    showing = false;
    running = false;
    cancelAnimationFrame(frameId);
  }

  // A new window size needs a new layout; a still frame is redrawn at once.
  const observer = new ResizeObserver(() => {
    if (!showing) return;
    resize();
    scene = buildScene(width, height, cycle, names);
    if (!running || prefersStill()) drawStill();
  });
  observer.observe(canvas);

  return {
    start,
    stop,
    redraw: () => {
      if (!running && width) drawStill();
    },
    dispose: () => {
      stop();
      observer.disconnect();
    },
  };
}

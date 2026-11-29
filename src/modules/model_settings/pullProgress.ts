/**
 * `model_settings` module: the progress of a model download (Ollama `/api/pull`), as pure
 * functions, so the Setup check's progress bar can be tested without a server.
 *
 * Ollama downloads a model as several layers (the weights, the template, the licence...), and
 * reports each layer's bytes separately. A bar that followed only the current layer would jump
 * back to 0 % at each new layer, so this adds them up: the fraction is all bytes received so far
 * over the size of all layers seen so far. The weights come first and are nearly all of it, so
 * the bar moves smoothly from start to end.
 */
import type { PullEvent } from "./api";
import { formatSize } from "./settings";

/** What is known about one download so far. */
export interface PullState {
  /** Ollama's latest words, e.g. "pulling manifest", "verifying sha256 digest". */
  status: string;
  /** Bytes received, and the size, per layer digest. */
  layers: Record<string, { completed: number; total: number }>;
}

/** A download that has not reported anything yet. */
export const EMPTY_PULL: PullState = { status: "starting", layers: {} };

/** Adds one progress line to the state. Lines without a layer only change the status. */
export function addPullEvent(state: PullState, event: PullEvent): PullState {
  if (!event.digest || event.total === null) return { ...state, status: event.status };
  const layer = { completed: event.completed ?? 0, total: event.total };
  return { status: event.status, layers: { ...state.layers, [event.digest]: layer } };
}

/** 0 to 1 over every layer seen so far, or null before any size is known (bar: "end unknown"). */
export function pullFraction(state: PullState): number | null {
  const layers = Object.values(state.layers);
  const total = layers.reduce((sum, layer) => sum + layer.total, 0);
  if (total === 0) return null;
  const completed = layers.reduce((sum, layer) => sum + Math.min(layer.completed, layer.total), 0);
  return completed / total;
}

/** The label under the bar: "1.2 GB of 4.7 GB" while bytes come in, otherwise Ollama's words. */
export function pullLabel(state: PullState): string {
  const layers = Object.values(state.layers);
  const total = layers.reduce((sum, layer) => sum + layer.total, 0);
  const completed = layers.reduce((sum, layer) => sum + Math.min(layer.completed, layer.total), 0);
  if (total === 0 || completed >= total) return state.status;
  // formatSize writes nothing for 0 bytes; at the very start the bar still says "0 MB of …".
  return `${formatSize(completed) || "0 MB"} of ${formatSize(total)}`;
}

/**
 * `editor` module: one-time Monaco setup. Import this file once, before any editor is shown.
 *
 * Why it is needed:
 * 1. By default `@monaco-editor/react` downloads Monaco from a CDN. This app is local-only,
 *    so we hand it the copy installed in node_modules instead (`loader.config`).
 * 2. Monaco does heavy work (tokenizing, diffing) in a background web worker. Vite builds the
 *    worker file for us when it sees the `?worker` import suffix.
 *
 * Only the base editor worker is loaded. Python has no worker of its own in Monaco; real Python
 * smarts will come from basedpyright later. Languages that do have workers (JSON, TypeScript)
 * still get highlighting, just not Monaco's built-in validation.
 */
import * as monaco from "monaco-editor";
// Monaco's package maps "monaco-editor/<x>" to its file esm/vs/<x>.js.
import EditorWorker from "monaco-editor/editor/editor.worker?worker";
import { loader } from "@monaco-editor/react";

self.MonacoEnvironment = {
  getWorker: () => new EditorWorker(),
};

loader.config({ monaco });

export { monaco };

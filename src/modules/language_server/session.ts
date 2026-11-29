/**
 * `language_server` module: one conversation with basedpyright for the open project, from
 * start to stop.
 *
 *   startServer ─► initialize (our capabilities) ─► initialized ─► …requests and notifications…
 *                                                                    ─► shutdown ─► exit ─► stopServer
 *
 * The server asks us for its settings (`workspace/configuration`); `settingsFor` answers, so
 * imports from the project's `.venv` resolve and type checking is the calmer "standard" level
 * (basedpyright's own default, "recommended", flags far more than a learner can act on). A
 * project's own `pyrightconfig.json` or `[tool.basedpyright]` still wins, as basedpyright does.
 *
 * Knows nothing about Monaco: monacoBridge.ts turns the session into editor features.
 * Talks to Tauri only through api.ts.
 */
import { onServerExit, onServerMessage, sendToServer, startServer, stopServer } from "./api";
import { pathToUri, uriToPath } from "./convert";
import type { LspDiagnostic } from "./lspTypes";
import { RpcConnection, createRpc } from "./rpc";

/** A running conversation with the server. */
export interface PythonSession {
  rpc: RpcConnection;
  /** Ends the conversation politely, then stops the process. Safe to call twice. */
  stop: () => Promise<void>;
}

/** What the session reports back while it runs. */
export interface SessionHooks {
  /** New problems for the file at `path` (absolute); an empty list clears them. */
  onDiagnostics: (path: string, diagnostics: LspDiagnostic[]) => void;
  /** The server stopped on its own (crashed, or was killed). */
  onExit: () => void;
}

/** Either a running session, or why there is none (shown quietly to the person). */
export type SessionResult = { ok: true; session: PythonSession } | { ok: false; note: string };

/** How long to wait for a polite `shutdown` answer before stopping the process anyway (ms). */
const SHUTDOWN_WAIT_MS = 1000;

/**
 * What we tell the server we can do. Only what monacoBridge.ts really handles is listed, so the
 * server never sends something we would drop. Snippets are off: plain text completions are
 * easier to read, and a learner sees exactly what gets typed.
 */
export const CLIENT_CAPABILITIES = {
  textDocument: {
    synchronization: { didSave: false, dynamicRegistration: false },
    hover: { contentFormat: ["markdown", "plaintext"] },
    completion: {
      completionItem: { snippetSupport: false, documentationFormat: ["markdown", "plaintext"], resolveSupport: { properties: ["documentation", "detail"] } },
      contextSupport: true,
    },
    signatureHelp: { signatureInformation: { documentationFormat: ["markdown", "plaintext"], parameterInformation: { labelOffsetSupport: true } } },
    definition: { linkSupport: true },
    rename: { prepareSupport: true },
    documentSymbol: { hierarchicalDocumentSymbolSupport: true },
    publishDiagnostics: { tagSupport: { valueSet: [1, 2] } },
  },
  workspace: { configuration: true, workspaceFolders: true, workspaceEdit: { documentChanges: false } },
};

/**
 * The settings basedpyright asks for, by section, for a project using `python`. Unknown
 * sections get null ("no settings"), which the protocol allows. Pure; tested in session.test.ts.
 */
export function settingsFor(section: string | undefined, python: string): unknown {
  const analysis = { typeCheckingMode: "standard", diagnosticMode: "openFilesOnly", autoImportCompletions: true, useLibraryCodeForTypes: true };
  if (section === "python") return { pythonPath: python };
  if (section === "basedpyright.analysis" || section === "python.analysis") return analysis;
  if (section === "basedpyright") return { analysis };
  return null;
}

/**
 * Starts basedpyright for `root` and introduces ourselves. Resolves once the server is ready
 * for requests, or with a note when it can't run (not installed, crashed while starting).
 * Side effects: starts a process (Rust), listens to Tauri events until stopped.
 */
export async function openPythonSession(root: string, hooks: SessionHooks): Promise<SessionResult> {
  let serverId: number | null = null;
  const rpc = createRpc((json) => serverId !== null && void sendToServer(serverId, json).catch(() => undefined));
  // Listen before starting, so no early message is missed; messages are matched by server id.
  const listening = Promise.all([
    onServerMessage((id, json) => id === serverId && rpc.receive(json)),
    onServerExit((id) => {
      if (id !== serverId) return;
      rpc.close("The Python language server stopped");
      hooks.onExit();
    }),
  ]);
  const unlisteners = await listening;
  const unlistenAll = () => unlisteners.forEach((unlisten) => unlisten());

  const started = await startServer(root).catch((error) => ({ id: null, python: "", note: String(error) }));
  if (started.id === null) {
    unlistenAll();
    return { ok: false, note: started.note ?? "The Python language server could not start." };
  }
  serverId = started.id;
  answerServerRequests(rpc, root, started.python, hooks);
  try {
    await introduce(rpc, root);
  } catch (error) {
    unlistenAll();
    void stopServer(started.id);
    return { ok: false, note: `The Python language server did not start: ${String(error)}` };
  }
  const id = started.id;
  let stopped = false;
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    await Promise.race([rpc.request("shutdown", null).catch(() => null), new Promise((resolve) => setTimeout(resolve, SHUTDOWN_WAIT_MS))]);
    rpc.notify("exit", null);
    rpc.close("The Python language server was stopped");
    unlistenAll();
    await stopServer(id).catch(() => undefined);
  };
  return { ok: true, session: { rpc, stop } };
}

/** `initialize`, then `initialized`, then a nudge to read the settings (pyright reads them after this). */
async function introduce(rpc: RpcConnection, root: string): Promise<void> {
  const rootUri = pathToUri(root);
  const name = root.slice(root.lastIndexOf("/") + 1);
  await rpc.request("initialize", {
    processId: null,
    clientInfo: { name: "Huginn" },
    rootUri,
    workspaceFolders: [{ uri: rootUri, name }],
    capabilities: CLIENT_CAPABILITIES,
  });
  rpc.notify("initialized", {});
  rpc.notify("workspace/didChangeConfiguration", { settings: {} });
}

/** Handles what the server sends on its own: settings questions, diagnostics, and a few we only acknowledge. */
function answerServerRequests(rpc: RpcConnection, root: string, python: string, hooks: SessionHooks) {
  rpc.onRequest("workspace/configuration", (params) => {
    const items = (params as { items?: { section?: string }[] }).items ?? [];
    return items.map((item) => settingsFor(item.section, python));
  });
  rpc.onRequest("workspace/workspaceFolders", () => [{ uri: pathToUri(root), name: root.slice(root.lastIndexOf("/") + 1) }]);
  // Progress bars and dynamic features: accepted, but nothing to show for them.
  rpc.onRequest("window/workDoneProgress/create", () => null);
  rpc.onRequest("client/registerCapability", () => null);
  rpc.onRequest("client/unregisterCapability", () => null);
  rpc.onNotification("textDocument/publishDiagnostics", (params) => {
    const { uri, diagnostics } = params as { uri: string; diagnostics: LspDiagnostic[] };
    hooks.onDiagnostics(uriToPath(uri), diagnostics ?? []);
  });
}

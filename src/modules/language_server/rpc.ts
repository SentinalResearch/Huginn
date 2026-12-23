/**
 * `language_server` module: JSON-RPC 2.0, the message format the Language Server Protocol uses.
 *
 * Three kinds of message travel each way:
 * - a request has an `id` and a `method`, and expects one response with the same `id`;
 * - a response has the `id` and either a `result` or an `error`;
 * - a notification has a `method` and no `id`, and gets no answer.
 *
 * `createRpc(send)` returns a connection that numbers our requests, matches responses to them,
 * hands the server's notifications and requests to handlers, and answers the server's requests.
 * It knows nothing about Tauri or Monaco: the caller passes `send` (text out) and calls
 * `receive` (text in), which is how rpc.test.ts drives it without a server.
 */

/** A JSON-RPC error, as servers send it. */
export interface RpcError {
  code: number;
  message: string;
}

/** Something that can be cancelled, in the shape Monaco's CancellationToken has. */
export interface Cancellable {
  onCancellationRequested: (listener: () => void) => unknown;
}

/** A two-way JSON-RPC connection. */
export interface RpcConnection {
  /**
   * Sends a request and resolves with the server's `result`. Rejects with the server's error,
   * or when the connection closes first. If `cancel` fires, tells the server
   * (`$/cancelRequest`) and resolves with null.
   */
  request: <T>(method: string, params: unknown, cancel?: Cancellable) => Promise<T>;
  /** Sends a notification (no answer expected). */
  notify: (method: string, params: unknown) => void;
  /** Calls `handler(params)` for each notification named `method` from the server. One handler per method. */
  onNotification: (method: string, handler: (params: unknown) => void) => void;
  /** Answers the server's requests named `method` with what `handler` returns. One handler per method. */
  onRequest: (method: string, handler: (params: unknown) => unknown) => void;
  /** Feeds one message (JSON text) that arrived from the server. Broken JSON is ignored. */
  receive: (json: string) => void;
  /** Rejects every request still waiting, with `reason`. Later requests reject at once. */
  close: (reason: string) => void;
}

/** JSON-RPC's "method not found" error code, sent for server requests we have no handler for. */
const METHOD_NOT_FOUND = -32601;
/** JSON-RPC's code for a handler that threw. */
const INTERNAL_ERROR = -32603;

/** A request of ours still waiting for its response. */
interface Waiting {
  resolve: (result: unknown) => void;
  reject: (error: Error) => void;
}

/** Creates a connection that writes each outgoing message (as JSON text) with `send`. */
export function createRpc(send: (json: string) => void): RpcConnection {
  const waiting = new Map<number, Waiting>();
  const notificationHandlers = new Map<string, (params: unknown) => void>();
  const requestHandlers = new Map<string, (params: unknown) => unknown>();
  let nextId = 1;
  let closedReason: string | null = null;
  const write = (message: object) => send(JSON.stringify({ jsonrpc: "2.0", ...message }));

  const request = <T>(method: string, params: unknown, cancel?: Cancellable) => {
    if (closedReason !== null) return Promise.reject(new Error(closedReason));
    const id = nextId++;
    const answer = new Promise<T>((resolve, reject) => waiting.set(id, { resolve: resolve as (r: unknown) => void, reject }));
    cancel?.onCancellationRequested(() => {
      const entry = waiting.get(id);
      if (!entry) return;
      waiting.delete(id);
      write({ method: "$/cancelRequest", params: { id } });
      entry.resolve(null);
    });
    write({ id, method, params });
    return answer;
  };

  /** Answers one request from the server, waiting for the handler if it returns a promise. */
  const answerServer = async (id: number | string, method: string, params: unknown) => {
    const handler = requestHandlers.get(method);
    if (!handler) return write({ id, error: { code: METHOD_NOT_FOUND, message: `Unhandled method ${method}` } });
    try {
      write({ id, result: (await handler(params)) ?? null });
    } catch (error) {
      write({ id, error: { code: INTERNAL_ERROR, message: String(error) } });
    }
  };

  const receive = (json: string) => {
    let message: { id?: number | string; method?: string; params?: unknown; result?: unknown; error?: RpcError };
    try {
      message = JSON.parse(json);
    } catch {
      return; // Not JSON: nothing sensible to do with it.
    }
    if (message.method !== undefined && message.id !== undefined) return void answerServer(message.id, message.method, message.params);
    if (message.method !== undefined) return notificationHandlers.get(message.method)?.(message.params);
    const entry = typeof message.id === "number" ? waiting.get(message.id) : undefined;
    if (!entry) return; // A response to a cancelled request, or an id we never sent.
    waiting.delete(message.id as number);
    if (message.error) entry.reject(new Error(message.error.message));
    else entry.resolve(message.result ?? null);
  };

  const close = (reason: string) => {
    closedReason = reason;
    for (const entry of waiting.values()) entry.reject(new Error(reason));
    waiting.clear();
  };

  return {
    request,
    notify: (method, params) => closedReason === null && write({ method, params }),
    onNotification: (method, handler) => void notificationHandlers.set(method, handler),
    onRequest: (method, handler) => void requestHandlers.set(method, handler),
    receive,
    close,
  };
}

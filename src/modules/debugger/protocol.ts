/**
 * `debugger` module: the Debug Adapter Protocol, the part we use. Pairs each request with its
 * answer and passes events on. No Tauri and no React; tested in session.test.ts through a stand-in.
 *
 * The protocol: https://microsoft.github.io/debug-adapter-protocol. The shapes below are written
 * out from it, only the fields we read.
 */

/** One step of the call stack: a function and the line it is on. */
export interface StackFrame {
  id: number;
  name: string;
  line: number;
  source?: { path?: string };
}

/** One variable as debugpy sends it. */
export interface Variable {
  name: string;
  value: string;
  type?: string;
  /** Not 0 when there is something inside (a list, a dict, an object): ask with this number. */
  variablesReference: number;
}

/** A message from debugpy: an answer to a request, or an event. */
interface Incoming {
  type: "response" | "event" | "request";
  event?: string;
  request_seq?: number;
  success?: boolean;
  message?: string;
  body?: Record<string, unknown>;
}

/** The two ends of a conversation with debugpy. */
export interface Protocol {
  /** Sends a request. Resolves with the answer's body; rejects when debugpy refuses or the program ended. */
  request: <Body = Record<string, unknown>>(command: string, args?: object) => Promise<Body>;
  /** Give it each message that arrives (JSON text). */
  receive: (json: string) => void;
  /** The connection ended: every request still waiting is rejected. */
  end: () => void;
}

/**
 * Starts a conversation.
 *
 * @param send Sends one message (JSON text).
 * @param onEvent Hears each event, such as "stopped", with its body.
 */
export function createProtocol(send: (json: string) => void, onEvent: (event: string, body: Record<string, unknown>) => void): Protocol {
  let lastNumber = 0;
  const waiting = new Map<number, { resolve: (body: never) => void; reject: (reason: Error) => void }>();
  return {
    request: (command, args = {}) =>
      new Promise((resolve, reject) => {
        const seq = ++lastNumber;
        waiting.set(seq, { resolve, reject });
        send(JSON.stringify({ seq, type: "request", command, arguments: args }));
      }),
    receive: (json) => {
      const message = JSON.parse(json) as Incoming;
      if (message.type === "event" && message.event) return onEvent(message.event, message.body ?? {});
      if (message.type !== "response" || message.request_seq === undefined) return;
      const request = waiting.get(message.request_seq);
      waiting.delete(message.request_seq);
      if (message.success === false) request?.reject(new Error(message.message ?? "The debugger refused."));
      else request?.resolve((message.body ?? {}) as never);
    },
    end: () => {
      waiting.forEach(({ reject }) => reject(new Error("The program has ended.")));
      waiting.clear();
    },
  };
}

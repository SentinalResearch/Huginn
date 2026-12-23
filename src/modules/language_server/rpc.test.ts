/** Tests for rpc.ts: a JSON-RPC connection driven with plain text, no server needed. */
import { describe, expect, it } from "vitest";
import { createRpc } from "./rpc";

/** Helper: a connection whose sent messages are collected as objects. */
function connection() {
  const sent: Record<string, unknown>[] = [];
  const rpc = createRpc((json) => sent.push(JSON.parse(json)));
  return { rpc, sent };
}

describe("createRpc", () => {
  it("numbers requests and resolves each with its own response", async () => {
    const { rpc, sent } = connection();
    const hover = rpc.request("textDocument/hover", { a: 1 });
    const symbols = rpc.request("textDocument/documentSymbol", {});
    expect(sent.map((m) => m.id)).toEqual([1, 2]);
    rpc.receive(JSON.stringify({ jsonrpc: "2.0", id: 2, result: ["s"] }));
    rpc.receive(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { contents: "h" } }));
    await expect(hover).resolves.toEqual({ contents: "h" });
    await expect(symbols).resolves.toEqual(["s"]);
  });

  it("rejects with the server's error message", async () => {
    const { rpc } = connection();
    const answer = rpc.request("textDocument/rename", {});
    rpc.receive(JSON.stringify({ id: 1, error: { code: -32600, message: "Cannot rename" } }));
    await expect(answer).rejects.toThrow("Cannot rename");
  });

  it("sends notifications without an id and hands the server's to their handler", () => {
    const { rpc, sent } = connection();
    rpc.notify("initialized", {});
    expect(sent[0]).toEqual({ jsonrpc: "2.0", method: "initialized", params: {} });
    const seen: unknown[] = [];
    rpc.onNotification("textDocument/publishDiagnostics", (params) => seen.push(params));
    rpc.receive(JSON.stringify({ method: "textDocument/publishDiagnostics", params: { uri: "file:///a.py" } }));
    expect(seen).toEqual([{ uri: "file:///a.py" }]);
  });

  it("answers the server's requests, or says the method is unknown", async () => {
    const { rpc, sent } = connection();
    rpc.onRequest("workspace/configuration", () => [{ pythonPath: "/p/.venv/bin/python" }]);
    rpc.receive(JSON.stringify({ id: 7, method: "workspace/configuration", params: {} }));
    rpc.receive(JSON.stringify({ id: 8, method: "window/showDocument", params: {} }));
    await new Promise((resolve) => setTimeout(resolve, 0)); // Handlers may answer later.
    expect(sent.find((m) => m.id === 7)).toEqual({ jsonrpc: "2.0", id: 7, result: [{ pythonPath: "/p/.venv/bin/python" }] });
    expect((sent.find((m) => m.id === 8)?.error as { code: number }).code).toBe(-32601);
  });

  it("a cancelled request tells the server and resolves with null", async () => {
    const { rpc, sent } = connection();
    let cancel = () => {};
    const answer = rpc.request("textDocument/completion", {}, { onCancellationRequested: (listener) => (cancel = listener) });
    cancel();
    await expect(answer).resolves.toBeNull();
    expect(sent[1]).toEqual({ jsonrpc: "2.0", method: "$/cancelRequest", params: { id: 1 } });
  });

  it("closing rejects what is still waiting, and everything after", async () => {
    const { rpc } = connection();
    const answer = rpc.request("textDocument/hover", {});
    rpc.close("The server stopped");
    await expect(answer).rejects.toThrow("The server stopped");
    await expect(rpc.request("textDocument/hover", {})).rejects.toThrow("The server stopped");
  });
});

/**
 * `language_server` module: answers Monaco's questions about Python code by asking basedpyright.
 *
 * One of the module's two Monaco files (monacoSync.ts keeps the files in step). Registers, for
 * the "python" language:
 *
 * | Monaco feature (key)                    | LSP request                         |
 * | --------------------------------------- | ----------------------------------- |
 * | Hover (point at a name)                 | textDocument/hover                  |
 * | Completions (⌃Space, or after ".")      | textDocument/completion (+ resolve) |
 * | Parameter hints (after "(" and ",")     | textDocument/signatureHelp          |
 * | Go to definition (F12, ⌘-click)         | textDocument/definition             |
 * | Rename (F2)                             | textDocument/prepareRename + rename |
 * | Go to symbol in the file (⌘⇧O)          | textDocument/documentSymbol         |
 *
 * Every answer passes through convert.ts. A failed request (server stopped) quietly shows
 * nothing, as if there were no answer.
 */
import { monaco } from "../editor";
import { applyTextEdits, completionKindName, editsByUri, hoverMarkdown, symbolKind, toEditorRange, toLocations, toLspPosition, toMarkdown, uriToPath } from "./convert";
import type {
  LspCompletionAnswer,
  LspCompletionItem,
  LspDocumentSymbol,
  LspHover,
  LspLocation,
  LspLocationLink,
  LspRange,
  LspSignatureHelp,
  LspSymbolInformation,
  LspTextEdit,
  LspWorkspaceEdit,
} from "./lspTypes";
import type { RpcConnection } from "./rpc";

/** What the providers need besides the server. */
export interface ProviderDeps {
  /**
   * Applies `change` to a file other than the one being edited (a rename reaches into it). The
   * caller does it the way open tabs need: an open tab gets an unsaved edit, any other file is
   * written. Monaco is never asked to edit a hidden tab's model itself, because the tab's state
   * would then fall behind its model.
   */
  editOtherFile: (path: string, change: (text: string) => string) => Promise<void>;
}

/** Characters after which completions open by themselves: members after a dot. */
const COMPLETION_TRIGGERS = ["."];
/** Characters after which parameter hints open: a call starts, the next argument starts. */
const SIGNATURE_TRIGGERS = ["(", ","];

/** The document and cursor, as every LSP request about a position names them. */
function at(model: monaco.editor.ITextModel, position: monaco.Position) {
  return { textDocument: { uri: model.uri.toString() }, position: toLspPosition(position.lineNumber, position.column) };
}

/** Runs a request and turns any failure into null, so a stopped server only means "no answer". */
async function ask<T>(rpc: RpcConnection, method: string, params: unknown, token: monaco.CancellationToken): Promise<T | null> {
  return rpc.request<T>(method, params, token).catch(() => null);
}

/** Registers every provider. Returns one disposable that removes them all. */
export function registerProviders(rpc: RpcConnection, deps: ProviderDeps): monaco.IDisposable {
  const registered = [
    monaco.languages.registerHoverProvider("python", hoverProvider(rpc)),
    monaco.languages.registerCompletionItemProvider("python", completionProvider(rpc)),
    monaco.languages.registerSignatureHelpProvider("python", signatureProvider(rpc)),
    monaco.languages.registerDefinitionProvider("python", definitionProvider(rpc)),
    monaco.languages.registerRenameProvider("python", renameProvider(rpc, deps)),
    monaco.languages.registerDocumentSymbolProvider("python", symbolProvider(rpc)),
  ];
  return { dispose: () => registered.forEach((item) => item.dispose()) };
}

/** Hover: the type and docstring of the name under the pointer. */
function hoverProvider(rpc: RpcConnection): monaco.languages.HoverProvider {
  return {
    provideHover: async (model, position, token) => {
      const hover = await ask<LspHover>(rpc, "textDocument/hover", at(model, position), token);
      const blocks = hoverMarkdown(hover);
      if (blocks.length === 0) return null;
      return { contents: blocks.map((value) => ({ value })), range: hover?.range ? toEditorRange(hover.range) : undefined };
    },
  };
}

/** Text for people → Monaco's documentation (Markdown, or plain text as is). */
function toDocumentation(documentation: LspCompletionItem["documentation"]): monaco.IMarkdownString | string | undefined {
  if (documentation === undefined) return undefined;
  return typeof documentation === "string" ? documentation : { value: toMarkdown(documentation) };
}

/** Completions: names that fit at the cursor, with auto-imports, and docs fetched when one is picked. */
function completionProvider(rpc: RpcConnection): monaco.languages.CompletionItemProvider {
  // The server's own item behind each Monaco item, so `resolve` can hand it back whole.
  const original = new WeakMap<monaco.languages.CompletionItem, LspCompletionItem>();
  const toItem = (item: LspCompletionItem, wordRange: monaco.IRange): monaco.languages.CompletionItem => {
    const kind = monaco.languages.CompletionItemKind[completionKindName(item.kind) as keyof typeof monaco.languages.CompletionItemKind];
    const converted: monaco.languages.CompletionItem = {
      label: item.label,
      kind,
      detail: item.detail,
      documentation: toDocumentation(item.documentation),
      sortText: item.sortText,
      filterText: item.filterText,
      insertText: item.textEdit?.newText ?? item.insertText ?? item.label,
      range: item.textEdit ? toEditorRange(item.textEdit.range) : wordRange,
      additionalTextEdits: item.additionalTextEdits?.map((edit) => ({ range: toEditorRange(edit.range), text: edit.newText })),
    };
    original.set(converted, item);
    return converted;
  };
  return {
    triggerCharacters: COMPLETION_TRIGGERS,
    provideCompletionItems: async (model, position, context, token) => {
      // Monaco numbers trigger kinds from 0, LSP from 1.
      const params = { ...at(model, position), context: { triggerKind: context.triggerKind + 1, triggerCharacter: context.triggerCharacter } };
      const answer = await ask<LspCompletionAnswer>(rpc, "textDocument/completion", params, token);
      const items = Array.isArray(answer) ? answer : (answer?.items ?? []);
      const word = model.getWordUntilPosition(position);
      const wordRange = { startLineNumber: position.lineNumber, endLineNumber: position.lineNumber, startColumn: word.startColumn, endColumn: word.endColumn };
      return { suggestions: items.map((item) => toItem(item, wordRange)), incomplete: !Array.isArray(answer) && Boolean(answer?.isIncomplete) };
    },
    resolveCompletionItem: async (item, token) => {
      const lspItem = original.get(item);
      if (!lspItem) return item;
      const resolved = await ask<LspCompletionItem>(rpc, "completionItem/resolve", lspItem, token);
      if (!resolved) return item;
      return { ...item, detail: resolved.detail ?? item.detail, documentation: toDocumentation(resolved.documentation) ?? item.documentation };
    },
  };
}

/** Parameter hints: the function being called and which argument the cursor is on. */
function signatureProvider(rpc: RpcConnection): monaco.languages.SignatureHelpProvider {
  return {
    signatureHelpTriggerCharacters: SIGNATURE_TRIGGERS,
    signatureHelpRetriggerCharacters: [","],
    provideSignatureHelp: async (model, position, token) => {
      const help = await ask<LspSignatureHelp>(rpc, "textDocument/signatureHelp", at(model, position), token);
      if (!help || help.signatures.length === 0) return null;
      const signatures = help.signatures.map((signature) => ({
        label: signature.label,
        documentation: toDocumentation(signature.documentation),
        parameters: (signature.parameters ?? []).map((parameter) => ({ label: parameter.label, documentation: toDocumentation(parameter.documentation) })),
        activeParameter: signature.activeParameter,
      }));
      return { value: { signatures, activeSignature: help.activeSignature ?? 0, activeParameter: help.activeParameter ?? 0 }, dispose: () => undefined };
    },
  };
}

/** Go to definition: where a name was defined, in this file or another (monacoSync.ts opens other files). */
function definitionProvider(rpc: RpcConnection): monaco.languages.DefinitionProvider {
  return {
    provideDefinition: async (model, position, token) => {
      const answer = await ask<LspLocation | LspLocation[] | LspLocationLink[]>(rpc, "textDocument/definition", at(model, position), token);
      return toLocations(answer).map((location) => ({ uri: monaco.Uri.parse(location.uri), range: toEditorRange(location.range) }));
    },
  };
}

/** Rename: checks the name can be renamed, then changes it everywhere it is used. */
function renameProvider(rpc: RpcConnection, deps: ProviderDeps): monaco.languages.RenameProvider {
  return {
    resolveRenameLocation: async (model, position, token) => {
      const answer = await ask<LspRange | { range: LspRange; placeholder: string }>(rpc, "textDocument/prepareRename", at(model, position), token);
      if (!answer) return { range: new monaco.Range(1, 1, 1, 1), text: "", rejectReason: "This can't be renamed." };
      const range = "start" in answer ? answer : answer.range;
      const editorRange = toEditorRange(range);
      return { range: editorRange, text: "placeholder" in answer ? answer.placeholder : model.getValueInRange(editorRange) };
    },
    provideRenameEdits: async (model, position, newName, token) => {
      const edit = await ask<LspWorkspaceEdit>(rpc, "textDocument/rename", { ...at(model, position), newName }, token);
      return splitRename(model, editsByUri(edit), deps);
    },
  };
}

/**
 * Edits in the file being renamed in go back to Monaco (one undo step there); every other
 * file's edits go to `deps.editOtherFile`.
 */
async function splitRename(model: monaco.editor.ITextModel, changes: Record<string, LspTextEdit[]>, deps: ProviderDeps): Promise<monaco.languages.WorkspaceEdit> {
  const here: monaco.languages.IWorkspaceTextEdit[] = [];
  for (const [uri, edits] of Object.entries(changes)) {
    const path = uriToPath(uri);
    if (path === model.uri.path) {
      for (const edit of edits) here.push({ resource: model.uri, textEdit: { range: toEditorRange(edit.range), text: edit.newText }, versionId: undefined });
    } else {
      await deps.editOtherFile(path, (text) => applyTextEdits(text, edits));
    }
  }
  return { edits: here };
}

/** Go to symbol (⌘⇧O): the classes, functions and variables of the file, nested as written. */
function symbolProvider(rpc: RpcConnection): monaco.languages.DocumentSymbolProvider {
  const convert = (symbol: LspDocumentSymbol): monaco.languages.DocumentSymbol => ({
    name: symbol.name,
    detail: symbol.detail ?? "",
    kind: symbolKind(symbol.kind),
    tags: [],
    range: toEditorRange(symbol.range),
    selectionRange: toEditorRange(symbol.selectionRange),
    children: symbol.children?.map(convert),
  });
  return {
    provideDocumentSymbols: async (model, token) => {
      const params = { textDocument: { uri: model.uri.toString() } };
      const answer = await ask<(LspDocumentSymbol | LspSymbolInformation)[]>(rpc, "textDocument/documentSymbol", params, token);
      return (answer ?? []).map((symbol) =>
        "location" in symbol
          ? convert({ name: symbol.name, kind: symbol.kind, detail: symbol.containerName, range: symbol.location.range, selectionRange: symbol.location.range })
          : convert(symbol),
      );
    },
  };
}

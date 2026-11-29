/**
 * `language_server` module: the few Language Server Protocol (LSP) shapes this module uses,
 * written out by hand from the LSP 3.17 specification
 * (https://microsoft.github.io/language-server-protocol/specifications/lsp/3.17/specification/).
 *
 * Why not a package: the official type package brings much more than these dozen shapes, and
 * having them here lets a reader see exactly what travels between Huginn and basedpyright.
 * Only the fields we read or send are listed; servers may send more, which we ignore.
 * Positions are 0-based (line and character), unlike Monaco's 1-based ones: convert.ts converts.
 */

/** A place in a document: 0-based line, and 0-based character (UTF-16 units) in that line. */
export interface LspPosition {
  line: number;
  character: number;
}

/** A span of text, from `start` up to (not including) `end`. */
export interface LspRange {
  start: LspPosition;
  end: LspPosition;
}

/** A span in some file, named by its `file://` URI. */
export interface LspLocation {
  uri: string;
  range: LspRange;
}

/** Go to definition may answer with links instead of locations (when the client allows it). */
export interface LspLocationLink {
  targetUri: string;
  targetRange: LspRange;
  targetSelectionRange: LspRange;
}

/** Replace `range` with `newText`. */
export interface LspTextEdit {
  range: LspRange;
  newText: string;
}

/**
 * Edits to several files (rename answers with this). Either form may come: `changes` keyed by
 * URI, or `documentChanges`, one entry per file. basedpyright sends `documentChanges` even when
 * the client did not ask for it, so both are read (convert.ts `editsByUri`).
 */
export interface LspWorkspaceEdit {
  changes?: Record<string, LspTextEdit[]>;
  documentChanges?: { textDocument: { uri: string; version?: number | null }; edits: LspTextEdit[] }[];
}

/** Text for people: Markdown or plain. */
export interface LspMarkupContent {
  kind: "markdown" | "plaintext";
  value: string;
}

/** An older form of hover text: a string, or code in a language. */
export type LspMarkedString = string | { language: string; value: string };

/** The answer to `textDocument/hover`. */
export interface LspHover {
  contents: LspMarkupContent | LspMarkedString | LspMarkedString[];
  range?: LspRange;
}

/** 1 error, 2 warning, 3 information, 4 hint. */
export type LspSeverity = 1 | 2 | 3 | 4;

/** One problem the server found, from `textDocument/publishDiagnostics`. */
export interface LspDiagnostic {
  range: LspRange;
  severity?: LspSeverity;
  /** The rule's name, such as "reportAttributeAccessIssue". */
  code?: string | number;
  source?: string;
  message: string;
  /** 1 = unnecessary (shown faded), 2 = deprecated (struck through). */
  tags?: number[];
}

/** One completion offered at the cursor. */
export interface LspCompletionItem {
  label: string;
  /** LSP's CompletionItemKind number (1 text, 2 method, 3 function, … 25 type parameter). */
  kind?: number;
  detail?: string;
  documentation?: string | LspMarkupContent;
  sortText?: string;
  filterText?: string;
  insertText?: string;
  textEdit?: LspTextEdit;
  /** Extra edits made when it is chosen, such as an `import` line at the top (auto-import). */
  additionalTextEdits?: LspTextEdit[];
  /** Anything else the server sent, kept so `completionItem/resolve` gets the item back whole. */
  [other: string]: unknown;
}

/** The answer to `textDocument/completion`: a list, or a list with an "incomplete" flag. */
export type LspCompletionAnswer = LspCompletionItem[] | { isIncomplete: boolean; items: LspCompletionItem[] } | null;

/** One function signature for signature help. */
export interface LspSignature {
  label: string;
  documentation?: string | LspMarkupContent;
  parameters?: { label: string | [number, number]; documentation?: string | LspMarkupContent }[];
  activeParameter?: number;
}

/** The answer to `textDocument/signatureHelp`. */
export interface LspSignatureHelp {
  signatures: LspSignature[];
  activeSignature?: number;
  activeParameter?: number;
}

/** A symbol in a file, with its children (methods of a class), for go to symbol. */
export interface LspDocumentSymbol {
  name: string;
  detail?: string;
  /** LSP's SymbolKind number (5 class, 6 method, 12 function, 13 variable…). */
  kind: number;
  range: LspRange;
  selectionRange: LspRange;
  children?: LspDocumentSymbol[];
}

/** The older, flat form of a symbol. */
export interface LspSymbolInformation {
  name: string;
  kind: number;
  location: LspLocation;
  containerName?: string;
}

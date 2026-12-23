/**
 * `language_server` module: converts between the Language Server Protocol's shapes
 * (lspTypes.ts) and the plain shapes Monaco takes.
 *
 * Pure functions with no Monaco import, so convert.test.ts runs them without an editor. The
 * one difference that matters everywhere: LSP counts lines and characters from 0, Monaco counts
 * lines and columns from 1. Kinds and severities are returned as the *names* of Monaco's enum
 * members ("Method", "Error"); monacoBridge.ts looks the numbers up, so they can never drift.
 */
import type {
  LspDiagnostic,
  LspHover,
  LspLocation,
  LspLocationLink,
  LspMarkedString,
  LspMarkupContent,
  LspPosition,
  LspRange,
  LspTextEdit,
  LspWorkspaceEdit,
} from "./lspTypes";

/** Monaco's range shape (1-based, end column exclusive). */
export interface EditorRange {
  startLineNumber: number;
  startColumn: number;
  endLineNumber: number;
  endColumn: number;
}

/** LSP range → Monaco range. */
export function toEditorRange(range: LspRange): EditorRange {
  return {
    startLineNumber: range.start.line + 1,
    startColumn: range.start.character + 1,
    endLineNumber: range.end.line + 1,
    endColumn: range.end.character + 1,
  };
}

/** Monaco position (1-based line and column) → LSP position. */
export function toLspPosition(lineNumber: number, column: number): LspPosition {
  return { line: lineNumber - 1, character: column - 1 };
}

/** Text for people (hover, docs) → Markdown text Monaco renders. Code in a language becomes a fenced block. */
export function toMarkdown(content: LspMarkupContent | LspMarkedString | undefined): string {
  if (content === undefined) return "";
  if (typeof content === "string") return content;
  if ("kind" in content) return content.value;
  return "```" + content.language + "\n" + content.value + "\n```";
}

/** A hover answer → the Markdown blocks Monaco shows; empty when there is nothing to show. */
export function hoverMarkdown(hover: LspHover | null): string[] {
  if (!hover) return [];
  const parts = Array.isArray(hover.contents) ? hover.contents : [hover.contents];
  return parts.map(toMarkdown).filter((text) => text.trim() !== "");
}

/** Go to definition may answer with one location, a list, or links: always a list of locations. */
export function toLocations(answer: LspLocation | LspLocation[] | LspLocationLink[] | null): LspLocation[] {
  if (!answer) return [];
  const list = Array.isArray(answer) ? answer : [answer];
  return list.map((item) => ("targetUri" in item ? { uri: item.targetUri, range: item.targetSelectionRange } : item));
}

/** Monaco's marker severities, by name. */
export type SeverityName = "Error" | "Warning" | "Info" | "Hint";

/** LSP severity (1-4) → Monaco severity name. A missing severity counts as an error, as the spec suggests clients may. */
export function severityName(severity: LspDiagnostic["severity"]): SeverityName {
  const names: Record<number, SeverityName> = { 1: "Error", 2: "Warning", 3: "Info", 4: "Hint" };
  return names[severity ?? 1] ?? "Error";
}

/** A diagnostic as Monaco's marker data, with the severity still as a name. */
export interface MarkerShape extends EditorRange {
  severity: SeverityName;
  message: string;
  source?: string;
  code?: string;
  /** Same numbers in LSP and Monaco: 1 unnecessary (faded), 2 deprecated (struck through). */
  tags?: number[];
}

/** LSP diagnostic → Monaco marker shape. */
export function toMarker(diagnostic: LspDiagnostic): MarkerShape {
  return {
    ...toEditorRange(diagnostic.range),
    severity: severityName(diagnostic.severity),
    message: diagnostic.message,
    source: diagnostic.source,
    code: diagnostic.code === undefined ? undefined : String(diagnostic.code),
    tags: diagnostic.tags,
  };
}

/**
 * LSP CompletionItemKind (1-25) → the name of Monaco's CompletionItemKind member. The two
 * enums list the same kinds in different orders, so a table is the only safe mapping.
 */
const COMPLETION_KIND_NAMES: Record<number, string> = {
  1: "Text", 2: "Method", 3: "Function", 4: "Constructor", 5: "Field", 6: "Variable", 7: "Class",
  8: "Interface", 9: "Module", 10: "Property", 11: "Unit", 12: "Value", 13: "Enum", 14: "Keyword",
  15: "Snippet", 16: "Color", 17: "File", 18: "Reference", 19: "Folder", 20: "EnumMember",
  21: "Constant", 22: "Struct", 23: "Event", 24: "Operator", 25: "TypeParameter",
};

/** The Monaco CompletionItemKind name for an LSP kind; "Text" when unknown. */
export function completionKindName(kind: number | undefined): string {
  return COMPLETION_KIND_NAMES[kind ?? 1] ?? "Text";
}

/**
 * LSP SymbolKind → Monaco SymbolKind. Both list the same 26 kinds in the same order, but LSP
 * starts at 1 (File) and Monaco at 0 (File).
 */
export function symbolKind(lspKind: number): number {
  return Math.max(lspKind - 1, 0);
}

/**
 * A workspace edit in either form → the edits for each file, keyed by URI. Entries of
 * `documentChanges` that create, rename or delete files (they have no `edits`) are skipped:
 * we never ask for them, and a rename of a name never needs them.
 */
export function editsByUri(edit: LspWorkspaceEdit | null): Record<string, LspTextEdit[]> {
  if (!edit) return {};
  const result: Record<string, LspTextEdit[]> = { ...(edit.changes ?? {}) };
  for (const change of edit.documentChanges ?? []) {
    if (!Array.isArray(change.edits)) continue;
    const uri = change.textDocument.uri;
    result[uri] = [...(result[uri] ?? []), ...change.edits];
  }
  return result;
}

/**
 * Applies LSP text edits to a whole text (for a file that has no open editor, such as the other
 * files a rename touches). Edits must not overlap, as the protocol requires; they are applied
 * from the end of the text backwards, so earlier positions stay valid.
 */
export function applyTextEdits(text: string, edits: LspTextEdit[]): string {
  const lineStarts = startsOfLines(text);
  const offsetOf = (position: LspPosition) => {
    const lineStart = lineStarts[Math.min(position.line, lineStarts.length - 1)] ?? 0;
    return Math.min(lineStart + position.character, text.length);
  };
  const ordered = [...edits].sort((a, b) => offsetOf(b.range.start) - offsetOf(a.range.start));
  let result = text;
  for (const edit of ordered) {
    result = result.slice(0, offsetOf(edit.range.start)) + edit.newText + result.slice(offsetOf(edit.range.end));
  }
  return result;
}

/** Where each line of `text` starts, as character offsets. */
function startsOfLines(text: string): number[] {
  const starts = [0];
  for (let index = 0; index < text.length; index++) if (text[index] === "\n") starts.push(index + 1);
  return starts;
}

/** A `file://` URI → a filesystem path ("file:///Users/me/a%20b.py" → "/Users/me/a b.py"). */
export function uriToPath(uri: string): string {
  return decodeURIComponent(uri.replace(/^file:\/\//, ""));
}

/** A filesystem path → a `file://` URI, encoding each part of it (spaces become %20). */
export function pathToUri(path: string): string {
  return "file://" + path.split("/").map(encodeURIComponent).join("/");
}

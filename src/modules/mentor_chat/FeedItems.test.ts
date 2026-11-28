/**
 * Tests for FeedItems.tsx: the feed items render the mockup's markup (docs/design/
 * mentor-editor.html, `#mentor`). Rendered to HTML text in Node, no browser needed.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HintCard, IdeaCard, TestsEvent, YouBubble } from "./FeedItems";

describe("feed item markup", () => {
  it("draws a test run like the mockup's pytest event", () => {
    const html = renderToStaticMarkup(createElement(TestsEvent, { item: { id: "t", at: 0, kind: "tests", passed: 4, failed: 1 }, now: 1000 }));
    expect(html).toContain('<span class="evi bad">!</span>');
    expect(html).toContain('<span class="okc">4 passed</span>, <span class="badc">1 failed</span>');
    expect(html).toContain("<small>just now</small>");
  });

  it("draws a question with its file and line chip", () => {
    const html = renderToStaticMarkup(createElement(YouBubble, { item: { id: "y", at: 0, kind: "you", text: "Why?", ref: "habits.py:16" } }));
    expect(html).toBe('<div class="u you"><span class="ref">habits.py:16</span><span class="q">Why?</span></div>');
  });

  it("shows only the first hint of a ready ladder", () => {
    const item = { id: "h", at: 0, kind: "hint" as const, status: "ready" as const, hints: ["one", "two", "three", "four"], shown: 1, error: "" };
    const html = renderToStaticMarkup(createElement(HintCard, { item, onNext: () => {}, onRetry: () => {} }));
    expect(html).toContain("<span>Hint 1 of 4</span>");
    expect(html).toContain('<i class="on"></i><i class=""></i>');
    expect(html).toContain("one");
    expect(html).not.toContain("two");
    expect(html).toContain("Next hint →");
  });

  it("draws an idea as a dedented diff with its three links", () => {
    const idea = { path: "/p/habits.py", fromLine: 8, toLine: 8, oldLines: ["    return json.load(f)"], newLines: ["    return {}"], why: "Starts empty.", functionName: "load_habits" };
    const html = renderToStaticMarkup(createElement(IdeaCard, { idea, actions: { onRewrite: () => {}, onApply: () => {}, onDismiss: () => {} } }));
    expect(html).toContain('<button class="ln">load_habits · line 8</button>');
    expect(html).toContain('<span class="d">- return json.load(f)</span><span class="a">+ return {}</span>');
    expect(html).toContain("I&#x27;ll rewrite it");
    expect(html).toContain("Apply");
    expect(html).toContain("Not now");
  });
});

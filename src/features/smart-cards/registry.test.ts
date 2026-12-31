import { describe, expect, it } from "vitest";
import { detectContentType } from "./registry";

describe("smart-cards detector registry", () => {
  it("falls back to plain text when no specialized detector matches", () => {
    const result = detectContentType("hello copyeverything");
    expect(result.type).toBe("plain");
  });

  it("handles whitespace-only strings safely", () => {
    const result = detectContentType("   ");
    expect(result.type).toBe("plain");
  });
});

describe("typed detector order", () => {
  it.each([
    ["eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJkZW1vIn0.ZGVtbw", "jwt"],
    ["   #FF00AA   ", "color"],
    ['{"url":"https://example.com","code":"console.log(1)"}', "json"],
    ["https://site.test/?q=sqrt(144)", "url"],
    ["2026-12-12T00:00Z", "timestamp"],
    ["* * * * *", "cron"],
    ["sqrt(16)+4^2", "math"],
    ["Q29weUV2ZXJ5dGhpbmcgaXMgb2ZmbGluZS4=", "base64"],
    ["const colors = { key: 1 };", "code"],
    ["interface User { id: number }", "code"],
    ["Some notes\nfor tomorrow", "plain"],
  ])("identifies %s", (text, type) =>
    expect(detectContentType(text).type).toBe(type),
  );
  it("preserves original whitespace in text metrics", () => {
    const result = detectContentType("   a\n");
    expect(result.meta).toEqual({ chars: 5, words: 1, lines: 2 });
  });
  it("restricts highlighted language matching to a short sample", () => {
    const source = "SELECT" + " ".repeat(10000) + " FROM items";
    expect(detectContentType(source).type).toBe("plain");
  });
});

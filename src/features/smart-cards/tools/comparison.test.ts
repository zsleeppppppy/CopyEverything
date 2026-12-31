import { describe, it, expect } from "vitest";
import { applyPatch } from "diff";
import { compareText } from "./comparison";
describe("clip diff", () => {
  it("aligns replacement blocks and highlights changed words", () => {
    const result = compareText(
      "a\nhello world\nend",
      "a\nhello there\nmore\nend",
      false,
      true,
    );
    expect(result.added).toBe(2);
    expect(result.removed).toBe(1);
    expect(result.rows).toHaveLength(4);
    expect(result.rows[1].a?.words?.find((w) => w.changed)?.text).toBe("world");
    expect(result.rows[1].b?.words?.find((w) => w.changed)?.text).toBe("there");
    expect(result.rows[2].a).toBeUndefined();
    expect(result.rows[3].b?.n).toBe(4);
  });
  it("renders unified changes in order", () => {
    const { rows } = compareText("a\nb", "a\nc", true, false);
    expect(rows.map((r) => r.a?.text ?? r.b?.text)).toEqual(["a\n", "b", "c"]);
    expect(compareText("same", "same", true, true).patch).toBe("");
  });
  it.each([
    ["x", ""],
    ["", "hello"],
    ["x\ny\n", "a\nb\nc\n"],
    ["a\nb\nc", "a\nd\ne\nc"],
    ["hello", "hello\n"],
  ])("produces a round-trip patch #%#", (a, b) => {
    expect(applyPatch(a, compareText(a, b, false, true).patch)).toBe(b);
  });
});

import { describe, it, expect } from "vitest";
import { parseColor, nearestTailwind } from "./color";
import { parseJSON, formatJSON } from "./json";
import { parseBase64, MAX_BYTES } from "./base64";
import { parseJWT } from "./jwt";
import { parseTimestamp, relativeTime } from "./timestamp";
import { parseURL } from "./url";
import { parseCode } from "./code";
import { parsePlain, transformations } from "./plain";

describe("color", () => {
  it.each([
    ["#fff", "#FFFFFF"],
    ["#09090B", "#09090B"],
    ["#fF000080", "#FF000080"],
    ["rgb(255 0 0 / 50%)", "#FF000080"],
    ["rgba(255, 0, 0, .5)", "#FF000080"],
    ["hsla(120, 100%, 50%, 0.2)", "#00FF0033"],
    ["oklch(0% 0 0)", "#000000"],
    ["hsl(240 100% 50%)", "#0000FF"],
  ])("converts %s", (s, hex) => expect(parseColor(s)?.hex).toBe(hex));
  it("composites alpha for WCAG contrast", () => {
    expect(parseColor("#000")?.onWhite).toBeCloseTo(21);
    expect(parseColor("#09090B")?.onBlack).toBeCloseTo(1);
    expect(parseColor("#ff000000")?.onWhite).toBeCloseTo(1);
    expect(parseColor("#ff000000")?.onBlack).toBeCloseTo(1);
    expect(parseColor("#6366F1")?.onWhite).toBeCloseTo(4.467);
  });
  it("matches the local Tailwind palette", () => {
    expect(nearestTailwind("#6366F1").name).toBe("indigo-500");
    expect(nearestTailwind("#ffffff").name).toBe("white");
  });
  it.each([
    "#ab",
    "#zzzzzz",
    "#fffff",
    "rgb()",
    "rgb(255,0)",
    "rgb(255 0 0) junk",
    "oklch(1 2 3 4)",
    "rgb(0 0 invalid)",
  ])("rejects %s", (text) => expect(parseColor(text)).toBeNull());
});

describe("URL", () => {
  it("strips only tracking fields, including encoded ones", () => {
    const keys =
      "utm_content UtM_a %75tm_source spm vd_source fbclid gclid igshid si ref yclid mc_cid mc_eid _hsenc share_token".split(
        " ",
      );
    const url =
      "https://example.org/a?" +
      keys.map((k) => k + "=abc").join("&") +
      "&tag=%20&tag=2&flag#q?utm_source=b";
    const parsed = parseURL(url)!;
    expect(parsed.host).toBe("example.org");
    expect(parsed.params.at(-3)?.value).toBe(" ");
    expect(parsed.clean).toBe(
      "https://example.org/a?tag=%20&tag=2&flag#q?utm_source=b",
    );
    expect(parsed.removedCount).toBe(keys.length);
  });
  it("preserves untouched URLs byte-for-byte", () => {
    expect(parseURL("http://TEST?q=+%2F")?.clean).toBe("http://TEST?q=+%2F");
    expect(parseURL("https://example.com?gclid=2#anchor")?.clean).toBe(
      "https://example.com#anchor",
    );
  });
  it.each([
    "https://",
    "http:///path",
    "ftp://example.org",
    "javascript:alert()",
    "https://a b",
  ])("rejects %s", (url) => expect(parseURL(url)).toBeNull());
});

describe("JSON", () => {
  it("preserves raw strings, key order and integers while formatting", () => {
    const json = JSON.stringify({
      s: 'line1\n"hello"\\x, {}[]',
      second: [1, 2, {}, []],
    });
    expect(formatJSON(json)).toBe(JSON.stringify(JSON.parse(json), null, 2));
    const raw = '{"id":12345678901234567890,"10":"a","2":"b"}';
    expect(formatJSON(formatJSON(raw), false)).toBe(raw);
    expect(parseJSON("[]")?.value).toEqual([]);
    expect(parseJSON('{"a":42}')?.value).toEqual({ a: 42 });
  });
  it("guards the input in bytes", () => {
    expect(parseJSON('["' + "x".repeat(MAX_BYTES - 4) + '"]')).not.toBeNull();
    expect(parseJSON('["' + "中".repeat(MAX_BYTES / 2) + '"]')).toBeNull();
  });
  it.each(["42", "null", "[1,]", "{'x':2}", "{ bad }"])("rejects %s", (s) =>
    expect(parseJSON(s)).toBeNull(),
  );
});

const encode = (s: string) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const part = (s: string) =>
  encode(s).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
describe("JWT", () => {
  const header = part('{"alg":"HS256"}'),
    payload = part('{"name":"你好","exp":123,"iat":5}');
  it("decodes UTF-8 claims and seconds", () => {
    const meta = parseJWT("Bearer " + header + "." + payload + ".abcd")!;
    expect(JSON.parse(meta.payload).name).toBe("你好");
    expect(meta.expires).toBe(123000);
    expect(meta.issued).toBe(5000);
    expect(parseJWT(header + "." + part("{}") + ".abcd")?.expires).toBeNull();
  });
  it.each([
    "e30.e30.foo",
    "word.word",
    "a.b.c",
    header + "." + payload + ".",
    header + "." + part('{"exp":"123"}') + ".abcd",
    header + "." + part("[]") + ".abcd",
  ])("rejects %s", (s) => expect(parseJWT(s)).toBeNull());
});
describe("Base64", () => {
  it("decodes printable unicode", () => {
    expect(parseBase64(encode("Hello 世界 👋"))?.decoded).toBe("Hello 世界 👋");
    expect(
      parseBase64(encode("123456789012345678\u0000\u0000")),
    ).not.toBeNull();
  });
  it.each([
    "AAAA",
    "=".repeat(16),
    "A".repeat(16),
    encode("12345678901234567\u0000\u0000\u0000"),
    "/".repeat(16),
    "not-a-valid-base64",
  ])("rejects binary or malformed #%#", (s) =>
    expect(parseBase64(s)).toBeNull(),
  );
});

describe("timestamps", () => {
  it("normalizes unix units, ISO offsets and milliseconds", () => {
    expect(parseTimestamp("1000000000")?.ms).toBe(1000000000000);
    expect(parseTimestamp("4102444800000")?.seconds).toBe(4102444800);
    expect(parseTimestamp("2024-02-29T14:05:00.012+08:00")?.iso).toBe(
      "2024-02-29T06:05:00.012Z",
    );
    expect(relativeTime(0, 60000)).toBe("1 minute ago");
    expect(relativeTime(60000, 0)).toBe("in 1 minute");
  });
  it.each([
    "999999999",
    "4102444801",
    "2023-02-29T00:00Z",
    "2023-01-01T25:00Z",
    "2022-03-14",
    "hello",
  ])("rejects %s", (s) => expect(parseTimestamp(s)).toBeNull());
});

describe("code", () => {
  it.each([
    ["let name: string = 'A'", "TypeScript"],
    ["const x = 3", "JavaScript"],
    ["fn main() {}", "Rust"],
    ["def hello():\n  pass", "Python"],
    ["SELECT x FROM items", "SQL"],
    ["#!/bin/sh", "Shell"],
    ["<div>x</div>", "HTML"],
    [".x {color: red}", "CSS"],
  ])("recognizes %s", (s, language) =>
    expect(parseCode(s)?.language).toBe(language),
  );
  it.each(["two lines\nof prose", "</missing", "select one", "<3", "{}"])(
    "does not misclassify %s",
    (s) => expect(parseCode(s)).toBeNull(),
  );
});
describe("plain", () => {
  it("counts Unicode code points and normalizes line endings", () => {
    expect(parsePlain("ab cd\r\n😊")).toEqual({ chars: 8, words: 3, lines: 2 });
    expect(parsePlain("")).toEqual({ chars: 0, words: 0, lines: 0 });
    expect(parsePlain(" \t \r")).toEqual({ chars: 4, words: 0, lines: 2 });
  });
  it("applies transforms", () => {
    expect(transformations.UPPER("a")).toBe("A");
    expect(transformations.lower("A")).toBe("a");
    expect(transformations.snake_case("APIKey · newToken")).toBe(
      "api_key_new_token",
    );
    expect(transformations.camelCase("hey_there!")).toBe("heyThere");
    expect(transformations["Trim lines"](" a  \rb\t")).toBe("a\nb");
    expect(transformations["Dedupe lines"]("a\nb\na")).toBe("a\nb");
    expect(transformations["Sort lines"]("z\r\na")).toBe("a\nz");
  });
});

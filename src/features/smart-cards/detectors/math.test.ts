import { describe, it, expect } from "vitest";
import { evaluateExpression as evaluate, parseMath } from "./math";

describe("arithmetic grammar", () => {
  it.each([
    ["1 + 2 * 3", 7],
    ["((1+2)*3)", 9],
    ["2^3^2", 512],
    ["-2^2", -4],
    ["2^-3", 0.125],
    ["12/3/2", 2],
    ["(13%6) + abs(-5)", 6],
    ["sqrt(9)+round(2.99)", 6],
    ["sin(pi/2)+cos(pi)", 0],
    ["2.5e3+.5", 2500.5],
    ["--1", 1],
  ] as const)("evaluates %s", (text, value) =>
    expect(evaluate(text)).toBeCloseTo(value),
  );
  it.each([
    "",
    "(",
    ")",
    "0/0",
    "1/0",
    "9%0",
    "(-2)^.2",
    "9^9999",
    "sqrt(-1)",
    "1+Infinity",
    "1/*test*/",
    "1 2",
    "sin pi",
    "pi(4)",
    "1 + globalThis",
    "(2).constructor('x')()",
    "(()=>1)()",
    "throw 2",
    "1;2",
    "sin.apply([], [0])",
    "1+0x2",
    "{}",
    "NaN",
    "1+".repeat(512) + "1",
    "(".repeat(100) + "1" + ")".repeat(100),
    "-".repeat(2048) + "4",
  ])("rejects unsupported input #%#", (text) =>
    expect(evaluate(text)).toBeNull(),
  );
});
describe("unit conversion", () => {
  it.each([
    ["100px", "6.25 rem"],
    ["1.5rem to px", "24 px"],
    ["256MB to GB", "0.256 GB"],
    ["256 MiB to GiB", "0.25 GiB"],
    ["1TB to B", "1000000000000 B"],
    ["32F to C", "0 °C"],
    ["-40 °C to °F", "-40 °F"],
    ["1 mi to km", "1.609344 km"],
    ["1 lb to kg", "0.45359237 kg"],
    ["2*3", "6"],
  ])("converts %s", (text, result) =>
    expect(parseMath(text)?.result).toBe(result),
  );
  it.each([
    "32F to rem",
    "100 MB to km",
    "xyz",
    "1ft to yards",
    "2026-09-13",
    "123456",
    "100px;run()",
  ])("rejects %s", (text) => expect(parseMath(text)).toBeNull());
});

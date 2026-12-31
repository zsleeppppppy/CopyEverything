const functions = new Map(
  Object.entries({
    sqrt: Math.sqrt,
    abs: Math.abs,
    round: Math.round,
    sin: Math.sin,
    cos: Math.cos,
  }),
);

/** Only the grammar below can perform work. Reject unknown tokens, overflows and deep nesting. */
export function evaluateExpression(input: string): number | null {
  if (input.length > 2048) return null;
  const token =
    /\s*(\d+(?:\.\d*)?(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?|[a-z]+|[()+\-*/%^])/iy;
  const text = input.trim().toLowerCase();
  const tokens: string[] = [];
  while (token.lastIndex < text.length) {
    const match = token.exec(text);
    if (!match || tokens.length >= 512) return null;
    tokens.push(match[1]);
  }
  let index = 0;
  function accept(symbol: string) {
    if (tokens[index] !== symbol) return false;
    index++;
    return true;
  }
  function finite(n: number) {
    if (!Number.isFinite(n)) throw Error("Undefined result");
    return n;
  }
  function primary(depth: number): number {
    if (accept("pi")) return Math.PI;
    const fn = functions.get(tokens[index]);
    if (fn) index++;
    if (accept("(")) {
      const n = expression(depth + 1);
      if (!accept(")")) throw Error("Missing parenthesis");
      return fn ? finite(fn(n)) : n;
    }
    if (fn) throw Error("Expected function argument");
    return finite(Number(tokens[index++]));
  }
  // Unary operators bind more loosely than powers. Exponents are right-associative.
  function unary(depth: number): number {
    if (depth > 64) throw Error("Expression too deep");
    if (accept("-")) return -unary(depth + 1);
    if (accept("+")) return unary(depth + 1);
    const a = primary(depth);
    return accept("^") ? finite(a ** unary(depth + 1)) : a;
  }
  function product(depth: number) {
    let n = unary(depth);
    while (true) {
      if (accept("*")) n = finite(n * unary(depth));
      else if (accept("/")) n = finite(n / unary(depth));
      else if (accept("%")) n = finite(n % unary(depth));
      else return n;
    }
  }
  function expression(depth: number) {
    let n = product(depth);
    while (true) {
      if (accept("+")) n = finite(n + product(depth));
      else if (accept("-")) n = finite(n - product(depth));
      else return n;
    }
  }
  try {
    const n = expression(0);
    return index === tokens.length ? n : null;
  } catch {
    return null;
  }
}

type Unit = {
  name: string;
  scale: number;
  target: string;
  family: string;
  hint: string;
};
const units: Unit[] = [];
function addUnits(
  family: string,
  hint: string,
  entries: Record<string, number>,
) {
  const names = Object.keys(entries);
  names.forEach((name, i) =>
    units.push({
      name,
      scale: entries[name],
      target: names[i + 1] ?? names[i - 1],
      family,
      hint,
    }),
  );
}
addUnits("bytes", "Decimal · 1 GB = 1,000 MB", {
  B: 1,
  KB: 1e3,
  MB: 1e6,
  GB: 1e9,
  TB: 1e12,
});
addUnits("bytes", "Binary · 1 GiB = 1,024 MiB", {
  KiB: 1024,
  MiB: 1024 ** 2,
  GiB: 1024 ** 3,
  TiB: 1024 ** 4,
});
addUnits("type", "16 px per rem", { px: 1, rem: 16 });
addUnits("length", "1 mi = 1.609344 km", {
  km: 1000,
  mi: 1609.344,
  m: 1,
  cm: 0.01,
  mm: 0.001,
  in: 0.0254,
  ft: 0.3048,
});
addUnits("mass", "1 lb = 0.45359237 kg", { kg: 1, lb: 0.45359237, g: 0.001 });
addUnits("temperature", "Temperature", { "°C": 1, "°F": 1 });
const pretty = (value: number) => String(Number(value.toPrecision(14)));
function unit(s: string) {
  const name = /^[CF]$/i.test(s) ? "°" + s : s;
  return units.find((u) => u.name.toLowerCase() === name.toLowerCase());
}
export function parseMath(content: string) {
  const text = content.trim();
  if (!text || text.length > 2048) return null;
  const conversion =
    /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*(°?[a-z]+)(?:\s+(?:to|in|->|→)\s+(°?[a-z]+))?$/i.exec(
      text,
    );
  if (conversion) {
    const from = unit(conversion[2]);
    if (!from) return null;
    const to = unit(conversion[3] ?? from.target);
    if (!to || to.family !== from.family) return null;
    const n = Number(conversion[1]);
    let value = (n * from.scale) / to.scale;
    if (from.family === "temperature" && from !== to)
      value = from.name === "°F" ? ((n - 32) * 5) / 9 : (n * 9) / 5 + 32;
    return Number.isFinite(value)
      ? {
          value,
          result: pretty(value) + " " + to.name,
          hint:
            from.family === "bytes" && from.name === "B" ? to.hint : from.hint,
        }
      : null;
  }
  if (!/[+*/%^()]|.\s*-|\bpi\b/i.test(text) || /^\d{4}-\d\d-\d\d$/.test(text))
    return null;
  const value = evaluateExpression(text);
  return value === null
    ? null
    : {
        value,
        result: pretty(value),
        hint: /\b(?:sin|cos)\b/i.test(text) ? "Angles in radians" : "Result",
      };
}

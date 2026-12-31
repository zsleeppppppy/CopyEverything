function parts(text: string) {
  return text
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}
const lines = (text: string) => text.split(/\r\n?|\n/);
export const transformations = {
  UPPER: (s: string) => s.toUpperCase(),
  lower: (s: string) => s.toLowerCase(),
  camelCase: (s: string) =>
    parts(s)
      .map((word, i) =>
        i ? word.charAt(0).toUpperCase() + word.slice(1) : word,
      )
      .join(""),
  snake_case: (s: string) => parts(s).join("_"),
  "Trim lines": (s: string) =>
    lines(s)
      .map((l) => l.trim())
      .join("\n"),
  "Dedupe lines": (s: string) => [...new Set(lines(s))].join("\n"),
  "Sort lines": (s: string) => lines(s).sort().join("\n"),
};
export function parsePlain(text: string) {
  let chars = 0,
    words = 0,
    lines = text.length ? 1 : 0,
    inWord = false,
    cr = false;
  for (const c of text) {
    chars++;
    if (c === "\r" || (c === "\n" && !cr)) lines++;
    cr = c === "\r";
    const word = !/\s/.test(c);
    if (word && !inWord) words++;
    inWord = word;
  }
  return { chars, words, lines };
}

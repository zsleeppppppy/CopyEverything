import { diffLines, diffWordsWithSpace } from "diff";

export type DiffLine = {
  text: string;
  n: number;
  words?: { text: string; changed: boolean }[];
};
export type DiffRow = { a?: DiffLine; b?: DiffLine; same?: boolean };
const lines = (s: string) => s.match(/[^\n]*\n|[^\n]+$/g) ?? [];
function wordChanges(a: DiffLine, b: DiffLine) {
  if (a.text.length + b.text.length > 4000) return;
  const changes = diffWordsWithSpace(a.text, b.text, { maxEditLength: 80 });
  if (!changes) return;
  a.words = changes
    .filter((c) => !c.added)
    .map((c) => ({ text: c.value, changed: !!c.removed }));
  b.words = changes
    .filter((c) => !c.removed)
    .map((c) => ({ text: c.value, changed: !!c.added }));
}
function patchLines(prefix: string, entries: DiffLine[]) {
  return entries
    .map(
      ({ text }) =>
        prefix +
        text +
        (text.endsWith("\n") ? "" : "\n\\ No newline at end of file\n"),
    )
    .join("");
}
/** A large edit block falls back to replacement. The patch still contains every byte of both inputs. */
export function compareText(
  a: string,
  b: string,
  unified: boolean,
  words: boolean,
) {
  const changes = diffLines(a, b, { maxEditLength: 700 }) ?? [
    { removed: true, added: false, value: a },
    { added: true, removed: false, value: b },
  ];
  let left = 0,
    right = 0,
    added = 0,
    removed = 0;
  const rows: DiffRow[] = [];
  let patch = "";
  for (let i = 0; i < changes.length; i++) {
    const part = changes[i];
    if (!part.added && !part.removed) {
      const entries = lines(part.value).map((text) => ({ text, n: ++left }));
      for (const line of entries)
        rows.push({ a: line, b: { text: line.text, n: ++right }, same: true });
      patch += patchLines(" ", entries);
      continue;
    }
    const minus = part.removed
      ? lines(part.value).map((text) => ({ text, n: ++left }))
      : [];
    const plus = part.added
      ? part.value
      : changes[i + 1]?.added
        ? changes[++i].value
        : "";
    const more = lines(plus).map((text) => ({ text, n: ++right }));
    added += more.length;
    removed += minus.length;
    patch += patchLines("-", minus) + patchLines("+", more);
    const count = Math.max(minus.length, more.length);
    for (let j = 0; j < count; j++) {
      if (words && minus[j] && more[j]) wordChanges(minus[j], more[j]);
      if (!unified) rows.push({ a: minus[j], b: more[j] });
    }
    if (unified) {
      for (const line of minus) rows.push({ a: line });
      for (const line of more) rows.push({ b: line });
    }
  }
  const span = (count: number) => (count ? "1" : "0") + "," + count;
  patch =
    added + removed
      ? "--- a/clip.txt\n+++ b/clip.txt\n@@ -" +
        span(left) +
        " +" +
        span(right) +
        " @@\n" +
        patch
      : "";
  return { rows, added, removed, patch };
}

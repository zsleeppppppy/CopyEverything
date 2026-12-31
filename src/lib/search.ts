import { hasImage } from "./imageFiles";
import type { ClipItem, SearchFilter } from "@/types/clip";
import { pinyin } from "pinyin-pro";

export function searchTokens(text: string) {
  const groups = text.match(/\p{Script=Han}+/gu);
  if (!groups) return "";
  return groups
    .map((g) => {
      const parts = pinyin(g, { toneType: "none", type: "array" });
      return parts.join("") + " " + parts.map((s) => s[0]).join("");
    })
    .join(" ");
}

export function fuzzy(value: string, q: string) {
  if (value.includes(q)) return true;
  if (q.length > 128 || !/^[a-z0-9]+$/.test(q) || /^\d+$/.test(q)) return false;
  let pos = -1;
  for (let j = 0; j < q.length; j++) {
    pos = value.indexOf(q[j], pos + 1);
    if (pos < 0) return false;
  }
  return true;
}

const cache = new WeakMap<ClipItem, { fields: string[]; tokens: string }>();
export function indexClip(item: ClipItem) {
  let index = cache.get(item);
  if (!index) {
    index = {
      fields: [
        item.textContent.toLowerCase(),
        item.sourceApp?.toLowerCase() ?? "",
        item.detectedType,
      ],
      tokens: searchTokens(item.textContent),
    };
    cache.set(item, index);
  }
  return index;
}
export function filterClips(
  items: ClipItem[],
  f: SearchFilter,
  enablePinyin: boolean,
) {
  const q = f.query.trim().toLowerCase(),
    since = Date.now(),
    skip = f.offset ?? 0,
    limit = f.limit ?? 100;
  const out: ClipItem[] = [],
    loose: ClipItem[] = [];
  let n = 0;
  for (const item of items) {
    if (out.length >= limit) break;
    if (
      (item.expiresAt !== null && item.expiresAt <= since) ||
      (f.pinnedOnly && !item.isPinned) ||
      (f.group === "images" && !hasImage(item)) ||
      ((f.group === "text" || f.group === "code") &&
        item.kind !== "text" &&
        item.kind !== "html") ||
      (f.group === "code" &&
        item.detectedType !== "code" &&
        item.detectedType !== "json") ||
      (f.kind && f.kind !== "all" && item.kind !== f.kind) ||
      (f.detectedType &&
        f.detectedType !== "all" &&
        item.detectedType !== f.detectedType) ||
      (f.sourceApp && item.sourceApp !== f.sourceApp)
    )
      continue;
    if (q) {
      const { fields, tokens } = indexClip(item);
      if (
        !fields.some((v) => v.includes(q)) &&
        !(enablePinyin && tokens.includes(q))
      ) {
        if (
          loose.length < skip + limit &&
          (fields.some((v) => fuzzy(v, q)) ||
            (enablePinyin && tokens && fuzzy(tokens, q)))
        )
          loose.push(item);
        continue;
      }
    }
    if (n++ >= skip) out.push(item);
  }
  return out.concat(
    loose.slice(
      Math.max(0, skip - n),
      Math.max(0, skip - n) + limit - out.length,
    ),
  );
}

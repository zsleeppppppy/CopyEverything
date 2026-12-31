import { categoryLabel, type Translator } from "@/lib/i18n";
import type { ClipItem } from "@/types/clip";

export type CardKind =
  ClipItem["detectedType"] | "file" | "image" | "group" | "note" | "html";

// An unnamed note or group has no stored title. User-provided names, including
// names that happen to match a default, stay exactly as they were entered.
export function cardLabel(kind: CardKind, t: Translator) {
  if (kind === "note") return t("Note", "便签", "便箋");
  if (kind === "group") return t("Group", "分组", "群組");
  if (kind === "html") return t("html", "HTML", "HTML");
  const label = categoryLabel(kind, t);
  return t(kind, label, label);
}

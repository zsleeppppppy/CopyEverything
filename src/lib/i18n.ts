import { createContext, useContext } from "react";
import type { Language, DetectedType } from "@/types/clip";
export type { Language };

export type Translator = (
  en: string,
  simplified: string,
  traditional: string,
) => string;
const translators: Record<Language, Translator> = {
  en: (en) => en,
  "zh-CN": (_, cn) => cn,
  "zh-TW": (_, __, tw) => tw,
};
export function translator(lang: Language) {
  return translators[lang] ?? translators.en;
}
export const LanguageContext = createContext<Language>("en");
export function useI18n() {
  const lang = useContext(LanguageContext);
  return { lang, t: translator(lang) };
}

const categories = {
  plain: ["Text", "文本", "文字"],
  color: ["Color", "颜色", "顏色"],
  url: ["Link", "链接", "連結"],
  json: ["JSON", "JSON", "JSON"],
  code: ["Code", "代码", "程式碼"],
  image: ["Image", "图片", "圖片"],
  file: ["File", "文件", "檔案"],
  jwt: ["JWT", "JWT", "JWT"],
  base64: ["Base64", "Base64", "Base64"],
  math: ["Math", "计算", "計算"],
  timestamp: ["Time", "时间", "時間"],
  cron: ["Cron", "Cron", "Cron"],
} as const;
export function categoryLabel(
  type: DetectedType | "image" | "file",
  t: Translator,
) {
  const [en, cn, tw] = categories[type];
  return t(en, cn, tw);
}

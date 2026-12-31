import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { createMockClip } from "@/lib/bridge";
import { LanguageContext, translator } from "@/lib/i18n";
import { PrivacyGuard } from "@/features/privacy/PrivacyGuard";
import { QuickBar, title } from "./QuickBar";

describe("Quick Bar localization", () => {
  const languages = [
    [
      "en",
      "Search clipboard history",
      "Pinned",
      "Files",
      "Plain paste",
      "Sensitive content",
      "Burns in 1:02",
      "Expired",
    ],
    [
      "zh-CN",
      "搜索剪贴板历史记录",
      "置顶",
      "文件",
      "粘贴为纯文本",
      "敏感内容",
      "1:02 后销毁",
      "已过期",
    ],
    [
      "zh-TW",
      "搜尋剪貼簿歷史記錄",
      "釘選",
      "檔案",
      "貼上純文字",
      "敏感內容",
      "1:02 後銷毀",
      "已過期",
    ],
  ] as const;
  for (const [
    lang,
    search,
    pinned,
    files,
    paste,
    sensitive,
    countdown,
    expired,
  ] of languages) {
    it(`renders ${lang} labels with stable filter keys`, () => {
      const html = renderToStaticMarkup(
        <LanguageContext.Provider value={lang}>
          <QuickBar />
        </LanguageContext.Provider>,
      );
      expect(html).toContain(`aria-label="${search}"`);
      expect(html).toContain(pinned);
      expect(html).toContain(`value="Files">${files}</option>`);
      expect(html).toContain(paste);
    });
    it(`protects sensitive clips across ${lang} states`, () => {
      vi.useFakeTimers();
      try {
        const item = createMockClip("sk-" + "a".repeat(20));
        const markup = () =>
          renderToStaticMarkup(
            <LanguageContext.Provider value={lang}>
              <PrivacyGuard item={item}>{item.textContent}</PrivacyGuard>
            </LanguageContext.Provider>,
          );
        expect(title(item, translator(lang))).toBe(sensitive);
        item.expiresAt = Date.now() + 62_000;
        expect(markup()).toContain(countdown);
        expect(markup()).not.toContain(item.textContent);
        vi.advanceTimersByTime(62_000);
        expect(markup()).toBe(`<small>${expired}</small>`);
        item.expiresAt = null;
        expect(markup()).not.toContain(item.textContent);
      } finally {
        vi.useRealTimers();
      }
    });
  }
  it("only translates generated image captions and preserves clipboard text", () => {
    const cn = translator("zh-CN");
    const tw = translator("zh-TW");
    const item = createMockClip("Image · 1280 × 960");
    const image = { ...item, kind: "image" as const };
    expect(title(item, tw)).toBe(item.textContent);
    expect(title(image, cn)).toBe("图片 · 1280 × 960");
    expect(title(image, tw)).toBe("圖片 · 1280 × 960");
    expect(image.textContent).toBe(item.textContent);
    expect(title(createMockClip("Edited image"), cn)).toBe("Edited image");
  });
});

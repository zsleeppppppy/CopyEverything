import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { LanguageContext, translator, type Language } from "@/lib/i18n";
import type { ClipItem } from "@/types/clip";
import { SmartCard } from "./SmartCard";
import { ImageEditorModal } from "../tools/ImageEditorModal";
import { DiffModal } from "../tools/DiffModal";
import { relativeTime } from "../detectors/timestamp";
import { parseCron } from "../detectors/cron";
import { actionError, transformationLabels, lineCount } from "./labels";

const noop = () => {};
function clip(textContent: string): ClipItem {
  return {
    id: "example",
    contentHash: "hash",
    kind: "text",
    detectedType: "plain",
    textContent,
    previewMeta: {},
    blobPath: null,
    thumbnailPath: null,
    sourceApp: null,
    isPinned: false,
    isSensitive: false,
    expiresAt: null,
    createdAt: 1,
    lastUsedAt: 1,
  };
}
function show(lang: Language, ui: ReactNode) {
  return renderToStaticMarkup(
    <LanguageContext.Provider value={lang}>{ui}</LanguageContext.Provider>,
  );
}
function card(lang: Language, text: string) {
  return show(
    lang,
    <SmartCard
      item={clip(text)}
      notify={noop}
      onCompare={noop}
      onEdit={noop}
    />,
  );
}

describe("card languages", () => {
  it("keeps the English actions and singular/plural rules", () => {
    expect(card("en", "Sample")).toContain("Dedupe lines");
    expect(card("en", "#6366f1")).toContain('title="Copy RGB"');
    expect(lineCount(1, translator("en"))).toBe("1 line");
    expect(lineCount(2, translator("en"))).toBe("2 lines");
  });
  it("localizes native messages and browser permission failures", () => {
    expect(actionError("Invalid PNG", translator("zh-CN"))).toContain("图片");
    expect(
      actionError(
        new DOMException("denied", "NotAllowedError"),
        translator("zh-TW"),
      ),
    ).toContain("剪貼簿");
    expect(actionError("unknown error", translator("zh-CN"))).toBe(
      "unknown error",
    );
  });
  it("uses local date and relative time names", () => {
    expect(relativeTime(0, 0, "zh-CN")).toBe("现在");
    expect(relativeTime(0, 0, "zh-TW")).toBe("現在");
    expect(relativeTime(0, 60000, "zh-CN")).toContain("分钟前");
    expect(relativeTime(0, 60000, "zh-TW")).toContain("鐘前");
    expect(card("zh-CN", "1700000000")).toContain("本地时间");
    expect(card("zh-TW", "1700000000")).toContain("當地時間");
  });
  it("retains both languages in Cron and picks the right Chinese script", () => {
    const expression = "*/5 * * * *";
    const schedule = parseCron(expression)!;
    expect(schedule.zh).toContain("分钟");
    expect(schedule.tw).toContain("分鐘");
    for (const lang of ["en", "zh-CN", "zh-TW"] as const) {
      const html = card(lang, expression);
      expect(html).toContain(schedule.en);
      expect(html).toContain(lang === "zh-TW" ? schedule.tw : schedule.zh);
    }
  });
  it.each([
    [
      "zh-CN",
      "复制",
      "图片",
      "压缩复制",
      "对比",
      "马赛克",
      "十进制",
      "链接",
      "去除重复行",
    ],
    [
      "zh-TW",
      "複製",
      "圖片",
      "壓縮後複製",
      "比對",
      "馬賽克",
      "十進位",
      "連結",
      "移除重複行",
    ],
  ] as const)(
    "localizes %s controls without translating clip data",
    (lang, copy, image, minify, compare, mosaic, decimal, link, dedupe) => {
      const json = card(lang, '{"project":["First"]}');
      expect(json).toContain(minify);
      expect(json).toContain(compare);
      expect(json).toContain("$.project");
      expect(transformationLabels(translator(lang))["Dedupe lines"]).toBe(
        dedupe,
      );
      expect(card(lang, "A local title")).toContain("A local title");
      expect(card(lang, "A local title")).toContain(dedupe);
      expect(card(lang, "#6366F1")).toContain('title="' + copy + ' RGB"');
      expect(card(lang, "256MB to GB")).toContain(decimal);
      expect(card(lang, "256MB to GB")).toContain("0.256 GB");
      expect(card(lang, "https://site.test/?utm_medium=demo")).toContain(link);
      const diff = show(
        lang,
        <DiffModal
          left={clip("Before")}
          right={clip("After")}
          onClose={noop}
        />,
      );
      expect(diff).toContain(compare);
      expect(diff).toContain("Before");
      expect(diff).toContain("After");
      expect(diff).not.toContain("Copy patch");
      const editor = show(
        lang,
        <ImageEditorModal item={clip("")} notify={noop} onClose={noop} />,
      );
      expect(editor).toContain(copy + image);
      expect(editor).toContain(mosaic);
      expect(editor).not.toContain("Annotation color");
    },
  );
});

describe("image files in SmartCard", () => {
  const files = [
    "/tmp/Notes.txt",
    "/tmp/设计 图.PNG",
    "C:\\Images\\test.JPEG",
    "/tmp/Project.pdf",
  ];
  function fileCard(paths: string[], lang: Language = "en", compact = false) {
    const item: ClipItem = {
      ...clip(paths.join("\n")),
      kind: "file",
      previewMeta: { files: paths },
    };
    return show(
      lang,
      <SmartCard
        item={item}
        compact={compact}
        notify={noop}
        onCompare={noop}
        onEdit={noop}
      />,
    );
  }
  it("preserves every path but counts only images in mixed selections", () => {
    const html = fileCard(files);
    expect(html).toContain('title="/tmp/设计 图.PNG"');
    expect(html).toContain(">设计 图.PNG</strong>");
    expect(html).toContain('aria-label="Previous image"');
    expect(html).toContain('aria-label="Next image"');
    expect(html).toContain("1 / 2");
    expect(html).toContain(files.join("\n"));
  });
  it("retains the name on Windows, without a pager for one picture", () => {
    const html = fileCard([files[2]]);
    expect(html).toContain(">test.JPEG</strong>");
    expect(html).toContain("Reading image");
    expect(html).not.toContain("sc-pager");
  });
  it("does not request previews for non-images, arbitrary text or remote paths", () => {
    for (const path of [
      "https://example.org/a.png",
      "notes.jpg.txt",
      "//host/image.jpg",
      "/notes.txt",
    ]) {
      const html = fileCard([path]);
      expect(html).toContain(path);
      expect(html).not.toContain("Reading image");
    }
    expect(card("en", "/tmp/abc.png")).not.toContain("Reading image");
  });
  it.each([
    ["zh-CN", "下一张图片", "正在读取图片", "文件路径"],
    ["zh-TW", "下一張圖片", "正在讀取圖片", "檔案路徑"],
  ] as const)(
    "localizes compact pagers in %s",
    (lang, next, reading, paths) => {
      const html = fileCard(files, lang, true);
      expect(html).toContain("sc-compact");
      expect(html).toContain(next);
      expect(html).toContain(reading);
      expect(html).toContain(paths);
    },
  );
  it("keeps file-only affordances out of normal screenshots", () => {
    const html = show(
      "en",
      <SmartCard
        item={{ ...clip("Screenshot"), kind: "image" }}
        notify={noop}
        onEdit={noop}
        onCompare={noop}
      />,
    );
    expect(html).toContain("Reading image");
    expect(html).not.toContain("sc-file-heading");
    expect(html).not.toContain("sc-file-paths");
  });
});

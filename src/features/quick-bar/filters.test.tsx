import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LanguageContext, translator } from "@/lib/i18n";
import { createMockClip } from "@/lib/bridge";
import { filterClips } from "@/lib/search";
import type { ClipItem } from "@/types/clip";
import { ClipIcon, QuickBar, category, title } from "./QuickBar";
import { emptyHistory, filterHint, historyFilter, type Tab } from "./filters";

const en = translator("en");
function fileItem(...paths: string[]): ClipItem {
  return {
    ...createMockClip(paths.join("\n"), "Finder"),
    kind: "file",
    previewMeta: { files: paths },
  };
}

describe("Quick Bar file presentation", () => {
  it.each([
    ["/Users/test/Desktop/Poster draft.PNG", "Poster draft.PNG"],
    ["C:\\Project\\测试 截图.jpeg", "测试 截图.jpeg"],
    ["/tmp/archive.v2.heic", "archive.v2.heic"],
  ])("recognizes %s solely from clipboard file metadata", (path, name) => {
    const item = fileItem(path);
    const original = structuredClone(item);
    expect(category(item)).toBe("image");
    expect(title(item, en)).toBe(name);
    expect(renderToStaticMarkup(<ClipIcon item={item} />)).toContain(
      "type-image",
    );
    expect(item).toEqual(original);
    expect(category(createMockClip(path))).not.toBe("image");
  });
  it("labels a mixed selection with the first image and the count of other files", () => {
    const item = fileItem(
      "/folder/spec.pdf",
      "/other/first.png",
      "/more/last.jpg",
    );
    expect(title(item, en)).toBe("first.png +2");
    expect(item.kind).toBe("file");
    expect(item.textContent).toContain("spec.pdf");
  });
  it("does not expose the path or an image icon when masked", () => {
    const item = { ...fileItem("/private/access-key.png"), isSensitive: true };
    const markup = renderToStaticMarkup(<ClipIcon item={item} />);
    expect(title(item, en)).toBe("Sensitive content");
    expect(markup).toContain("sensitive");
    expect(markup).not.toMatch(/access-key|private|type-image|<img/);
  });
  it("keeps files classified as files when no supported local image is present", () => {
    const file = fileItem(
      "/folder/a.png.pdf",
      "https://example.com/remote.png",
    );
    expect(category(file)).toBe("file");
    expect(title(file, en)).toBe("a.png.pdf +1");
    const old = { ...file, previewMeta: {} };
    expect(category(old)).toBe("file");
    expect(title(old, en)).toContain("/folder/a.png.pdf");
  });
});

describe("Quick Bar category and query composition", () => {
  const imageFile = fileItem("/folder/Design.webp");
  const otherFile = fileItem("/folder/Design.psd");
  const screenshot = createMockClip(
    "Design screenshot",
    "Screenshot",
    "data:image/png;base64,QUJD",
  );
  const json = createMockClip('{"key":"Design"}', "Code");
  const code = createMockClip(
    "const label = 'Design';\nconsole.log(label);",
    "Code",
  );
  const rich = {
    ...createMockClip("Design document", "Browser"),
    kind: "html" as const,
  };
  const link = createMockClip("https://example.com/Design", "Browser");
  const list = [imageFile, otherFile, screenshot, json, code, rich, link];
  const results = (tab: Tab, q = "", source = "") =>
    filterClips(list, historyFilter(tab, q, source, 100), true);
  it.each([
    ["Images", "images"],
    ["Text", "text"],
    ["Code", "code"],
  ] as const)(
    "sends one inclusive group for %s with all active constraints",
    (tab, group) => {
      expect(historyFilter(tab, "Design", "Finder", 200)).toEqual({
        group,
        query: "Design",
        sourceApp: "Finder",
        limit: 201,
      });
    },
  );
  it("keeps Finder copies available from both Files and Images", () => {
    expect(results("Images")).toEqual([imageFile, screenshot]);
    expect(results("Files")).toEqual([imageFile, otherFile]);
    expect(results("Images", "design", "Finder")).toEqual([imageFile]);
    expect(results("Images", "psd", "Finder")).toEqual([]);
    expect(results("Images", "design", "Code")).toEqual([]);
  });
  it("lets Text include rich text, links, code and JSON and keeps the exact filters narrow", () => {
    expect(results("Text")).toEqual([json, code, rich, link]);
    expect(results("Rich text")).toEqual([rich]);
    expect(results("Links")).toEqual([link]);
    expect(results("Code")).toEqual([json, code]);
    expect(results("JSON")).toEqual([json]);
    expect(results("Text", "design", "Browser")).toEqual([rich, link]);
  });
  it("separates empty categories, source or query misses, and a paused history", () => {
    expect(emptyHistory("All", "", "", false, en).filtered).toBe(false);
    expect(emptyHistory("Images", "", "", false, en)).toMatchObject({
      heading: "No images yet",
      filtered: true,
    });
    expect(emptyHistory("Images", "abc", "", false, en).detail).toContain(
      "search",
    );
    expect(emptyHistory("Images", "", "Finder", false, en).detail).toContain(
      "All sources",
    );
    expect(emptyHistory("Images", "abc", "Finder", false, en).detail).toContain(
      "another search or switch",
    );
    expect(emptyHistory("All", "", "", true, en).heading).toBe(
      "Recording paused",
    );
    expect(emptyHistory("Pinned", "", "", true, en).detail).toContain(
      "Pin a clip",
    );
    expect(emptyHistory("Colors", " ", "", false, en).detail).toContain(
      "#6366F1",
    );
    expect(emptyHistory("Links", "", "", false, en).detail).toContain(
      "https://",
    );
  });
  it.each([
    ["en", "local image files", "rich text", "No code or JSON yet"],
    ["zh-CN", "本地图片文件", "富文本", "暂无代码或 JSON"],
    ["zh-TW", "本機圖片檔案", "格式化文字", "尚無程式碼或 JSON"],
  ] as const)(
    "explains overlapping categories in %s",
    (lang, imageHint, textHint, emptyCode) => {
      const t = translator(lang);
      const html = renderToStaticMarkup(
        <LanguageContext.Provider value={lang}>
          <QuickBar />
        </LanguageContext.Provider>,
      );
      expect(filterHint("Images", t)).toContain(imageHint);
      expect(filterHint("Text", t)).toContain(textHint);
      expect(filterHint("Code", t)).toContain("JSON");
      expect(emptyHistory("Code", "", "", false, t).heading).toBe(emptyCode);
      for (const tab of ["Images", "Text", "Code"] as const)
        expect(html).toContain(`title="${filterHint(tab, t)}"`);
    },
  );
});

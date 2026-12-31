import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { LanguageContext, translator, type Language } from "@/lib/i18n";
import type { CanvasNode } from "@/types/clip";
import { CanvasNodeCard } from "./CanvasNodeCard";
import { BoardDialog } from "./BoardDialog";
import { HistoryDock } from "./HistoryDock";
import { SelectionBar } from "./SelectionBar";
import { collectCards, markdown, pngScale } from "./exporters";
import { cardLabel } from "./labels";

const note: CanvasNode = {
  id: "n",
  boardId: "b",
  x: 0,
  y: 0,
  width: 220,
  height: 160,
  zIndex: 1,
  nodeType: "note",
  clipId: null,
  title: null,
  noteContent: "Copy · 下载 · 複製",
  color: null,
};
const group: CanvasNode = {
  ...note,
  id: "g",
  nodeType: "group",
  title: "Note",
  noteContent: null,
};
const ignore = vi.fn();

function preview(lang: Language) {
  return renderToStaticMarkup(
    <LanguageContext.Provider value={lang}>
      <HistoryDock
        revision={0}
        notify={ignore}
        onAdd={ignore}
        onHide={ignore}
      />
      <CanvasNodeCard
        selected
        node={note}
        notify={ignore}
        onEdit={ignore}
        onCompare={ignore}
        rename={ignore}
        remove={ignore}
        update={ignore}
        finish={ignore}
      />
      <SelectionBar
        nodes={[note, group]}
        clips={new Map()}
        notify={ignore}
        onCompare={ignore}
        remove={ignore}
        wrap={ignore}
        arrange={ignore}
      />
      <BoardDialog
        close={ignore}
        options={{
          title: (t) => t("Rename board", "重命名画布", "重新命名畫布"),
          confirm: (t) => t("Rename", "重命名", "重新命名"),
          initial: "Project 草稿",
          onSave: ignore,
        }}
      />
    </LanguageContext.Provider>,
  );
}

describe("canvas languages", () => {
  it.each([
    [
      "en",
      "Note",
      "Find a clip",
      "Rename board",
      "Copy stitched PNG",
      "Cancel",
      "color",
    ],
    [
      "zh-CN",
      "便签",
      "搜索剪贴记录",
      "重命名画布",
      "复制拼接长图（PNG）",
      "取消",
      "颜色",
    ],
    [
      "zh-TW",
      "便箋",
      "搜尋剪貼記錄",
      "重新命名畫布",
      "複製拼接長圖（PNG）",
      "取消",
      "顏色",
    ],
  ] as const)(
    "renders %s titles, controls and accessible names without editing data",
    (lang, title, search, rename, copy, cancel, color) => {
      const html = preview(lang);
      expect(html).toContain(`aria-label="${title}"`);
      expect(html).toContain(`placeholder="${search}"`);
      expect(html).toContain(`aria-label="${rename}"`);
      expect(html).toContain(`title="${copy}"`);
      expect(html).toContain(cancel);
      expect(html).toContain("Copy · 下载 · 複製");
      expect(html).toContain("Project 草稿");
      expect(cardLabel("color", translator(lang))).toBe(color);
      expect(ignore).not.toHaveBeenCalled();
    },
  );
  it.each([
    ["zh-CN", "便签", "剪贴板图片", "颜色", "图片过长"],
    ["zh-TW", "便箋", "剪貼簿圖片", "顏色", "圖片過長"],
  ] as const)(
    "localizes generated %s labels and preserves explicit names, text and colors",
    async (lang, title, image, color, warning) => {
      const t = translator(lang);
      const cards = await collectCards(
        [note, group],
        new Map(),
        async () => "",
        t,
      );
      expect(
        markdown(
          [
            ...cards,
            {
              kind: "image",
              title: "",
              image: "data:image/png;base64,QUJD",
              text: "",
            },
            { kind: "color", title: "", text: "#ABC" },
          ],
          t,
        ),
      ).toBe(
        `### ${title}\n\n> Copy · 下载 · 複製\n\n## Note\n\n![${image}](data:image/png;base64,QUJD)\n\n**${color}** · \`#ABC\``,
      );
      expect(() => pngScale(20000, t)).toThrow(warning);
      expect(note.title).toBeNull();
      expect(group.title).toBe("Note");
    },
  );
});

it.each([
  ["en", "Deselect protected clips before exporting."],
  ["zh-CN", "请先取消选中受保护的记录再导出。"],
  ["zh-TW", "匯出前請先取消選取受保護的記錄。"],
] as const)(
  "reports sensitive selections in %s before loading any image data",
  async (lang, message) => {
    const imageUrl = vi.fn(async () => "");
    const item = {
      id: "sensitive",
      contentHash: "local",
      kind: "image",
      detectedType: "plain",
      textContent: "sk-example",
      previewMeta: {},
      blobPath: null,
      thumbnailPath: null,
      sourceApp: null,
      isPinned: false,
      isSensitive: true,
      expiresAt: null,
      createdAt: 0,
      lastUsedAt: 0,
    } as const;
    await expect(
      collectCards(
        [{ ...note, nodeType: "clip", clipId: item.id }],
        new Map([[item.id, item]]),
        imageUrl,
        translator(lang),
      ),
    ).rejects.toThrow(message);
    expect(imageUrl).not.toHaveBeenCalled();
  },
);

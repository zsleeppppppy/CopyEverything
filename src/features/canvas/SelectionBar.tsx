import { useI18n } from "@/lib/i18n";
import { useState } from "react";
import {
  AlignStartHorizontal,
  AlignStartVertical,
  CodeXml,
  Copy,
  Download,
  Frame,
  GitCompareArrows,
  Grid2x2,
  Trash2,
} from "lucide-react";
import { clipBridge } from "@/lib/bridge";
import { useClips } from "@/store/useClipStore";
import { canvasTitle } from "./canvasKeys";
import type { CanvasProps } from "@/types/actions";
import type { CanvasNode, ClipItem } from "@/types/clip";
import type { Layout } from "./math";
import { collectCards, markdown, stitchedPng } from "./exporters";

type SelectionProps = Pick<CanvasProps, "onCompare" | "notify"> & {
  nodes: CanvasNode[];
  clips: Map<string, ClipItem>;
  arrange: (layout: Layout) => void;
  wrap: () => void;
  remove: () => void;
};
export function SelectionBar({
  nodes,
  clips,
  notify,
  onCompare,
  arrange,
  wrap,
  remove,
}: SelectionProps) {
  const { lang, t } = useI18n();
  const settings = useClips((s) => s.settings);
  const [busy, setBusy] = useState(false);
  if (nodes.length < 2) return null;
  const pair = nodes.flatMap((n) => (n.clipId && clips.get(n.clipId)) || []);
  const compare =
    nodes.length === 2 &&
    pair.length === 2 &&
    pair.every(
      (item) =>
        !item.isSensitive && (item.kind === "text" || item.kind === "html"),
    );
  async function run(mode: "markdown" | "copy" | "download") {
    setBusy(true);
    try {
      const cards = await collectCards(
        nodes,
        clips,
        (item) => clipBridge.imageUrl(item),
        t,
      );
      if (mode === "markdown") {
        await clipBridge.copyText(markdown(cards, t));
        notify(t("Markdown copied", "已复制为 Markdown", "已複製為 Markdown"));
      } else {
        const data = await stitchedPng(
          cards,
          document.documentElement.classList.contains("dark"),
          t,
        );
        if (mode === "copy") {
          await clipBridge.copyImage(data);
          notify(t("PNG copied", "已复制 PNG 图片", "已複製 PNG 圖片"));
        } else {
          await clipBridge.download(`CopyEverything-${Date.now()}.png`, data);
          notify(t("PNG exported", "已导出 PNG 图片", "已匯出 PNG 圖片"));
        }
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      className="cv-batch cv-float"
      role="toolbar"
      aria-label={t("Selection tools", "选区工具", "選取工具")}
    >
      <b>{nodes.length.toLocaleString(lang)}</b>
      <button
        title={t("Align left", "左对齐", "靠左對齊")}
        onClick={() => arrange("left")}
      >
        <AlignStartVertical />
      </button>
      <button
        title={t("Align top", "顶部对齐", "靠上對齊")}
        onClick={() => arrange("top")}
      >
        <AlignStartHorizontal />
      </button>
      <button
        title={t("Tidy into grid", "整理成网格", "排列成格狀")}
        onClick={() => arrange("grid")}
      >
        <Grid2x2 />
      </button>
      <button
        title={t("Wrap in group", "将所选卡片分组", "將選取的卡片組成群組")}
        onClick={wrap}
      >
        <Frame />
      </button>
      {compare && (
        <button
          title={t("Compare selected", "对比所选卡片", "比對選取的卡片")}
          onClick={() => onCompare(pair[0], pair[1])}
        >
          <GitCompareArrows />
        </button>
      )}
      <span className="cv-divider" />
      <button
        title={t("Copy as Markdown", "复制为 Markdown", "複製為 Markdown")}
        disabled={busy}
        onClick={() => void run("markdown")}
      >
        <CodeXml />
        <span>Markdown</span>
      </button>
      <button
        title={t(
          "Copy stitched PNG",
          "复制拼接长图（PNG）",
          "複製拼接長圖（PNG）",
        )}
        disabled={busy}
        onClick={() => void run("copy")}
      >
        <Copy />
        <span>PNG</span>
      </button>
      <button
        title={t(
          "Download stitched PNG",
          "下载拼接长图（PNG）",
          "下載拼接長圖（PNG）",
        )}
        disabled={busy}
        onClick={() => void run("download")}
      >
        <Download />
      </button>
      <button
        title={canvasTitle(
          settings,
          "canvasDelete",
          t("Remove selected", "移除所选卡片", "移除選取的卡片"),
        )}
        onClick={remove}
      >
        <Trash2 />
      </button>
    </div>
  );
}

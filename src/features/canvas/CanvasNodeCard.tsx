import { useI18n } from "@/lib/i18n";
import { cardLabel } from "./labels";
import { memo } from "react";
import {
  ArrowDownRight,
  Copy,
  Frame,
  GitCompareArrows,
  GripHorizontal,
  Crop,
  Link2,
  PencilLine,
  StickyNote,
  X,
} from "lucide-react";
import { PrivacyGuard } from "@/features/privacy/PrivacyGuard";
import { SmartCard } from "@/features/smart-cards/renderers/SmartCard";
import { hasImage } from "@/lib/imageFiles";
import { clipBridge } from "@/lib/bridge";
import type { CanvasProps } from "@/types/actions";
import type { ClipItem, CanvasNode } from "@/types/clip";

export const tints = ["#9d98ff", "#eeb448", "#49c3a4", "#f0809b", "#999ca6"];
type Props = Omit<CanvasProps, "revision"> & {
  node: CanvasNode;
  selected: boolean;
  item?: ClipItem;
  rename: (node: CanvasNode) => void;
  remove: (id: string) => void;
  update: (id: string, changes: Partial<CanvasNode>, batch?: string) => void;
  finish: () => void;
};
export const CanvasNodeCard = memo(function CanvasNodeCard({
  node: n,
  item,
  selected,
  notify,
  onEdit,
  onCompare,
  rename,
  remove,
  update,
  finish,
}: Props) {
  const { t } = useI18n();
  const group = n.nodeType === "group";
  const note = n.nodeType === "note";
  const title =
    note || group
      ? (n.title ?? cardLabel(group ? "group" : "note", t))
      : item
        ? cardLabel(
            hasImage(item)
              ? "image"
              : item.kind === "text"
                ? item.detectedType
                : item.kind,
            t,
          )
        : t("Clip", "剪贴记录", "剪貼記錄");
  const tint = n.color ?? tints[0];
  const protectedItem =
    item?.isSensitive ||
    (item?.expiresAt != null && item.expiresAt <= Date.now());
  async function copy() {
    try {
      if (item) await clipBridge.copyClip(item.id);
      else await clipBridge.copyText(n.noteContent ?? "");
      notify(t("Copied", "已复制", "已複製"));
    } catch (e) {
      notify(String(e));
    }
  }
  return (
    <article
      className={`cv-node cv-${n.nodeType}${selected ? " is-selected" : ""}`}
      data-node={n.id}
      aria-label={title}
      style={
        {
          left: n.x,
          top: n.y,
          width: n.width,
          height: n.height,
          zIndex: (group ? 0 : 100000) + n.zIndex,
          "--cv-tint": tint,
        } as React.CSSProperties
      }
    >
      <header className="cv-handle" data-gesture="move">
        {group ? <Frame /> : note ? <StickyNote /> : <GripHorizontal />}
        <strong>{title}</strong>
        {(note || group) && (
          <>
            <button
              title={t("Rename", "重命名", "重新命名")}
              onClick={() => rename(n)}
            >
              <PencilLine />
            </button>
            <button
              title={t("Change tint", "更换颜色", "變更顏色")}
              onClick={() =>
                update(n.id, {
                  color: tints[(tints.indexOf(tint) + 1) % tints.length],
                })
              }
            >
              <span className="cv-color" />
            </button>
          </>
        )}
        {item &&
          !protectedItem &&
          (item.kind === "image" ? (
            <button
              title={t("Edit image", "编辑图片", "編輯圖片")}
              onClick={() => onEdit(item)}
            >
              <Crop />
            </button>
          ) : (
            item.kind !== "file" && (
              <button
                title={t(
                  "Compare with another clip",
                  "与另一条记录对比",
                  "與另一筆記錄比對",
                )}
                onClick={() => onCompare(item)}
              >
                <GitCompareArrows />
              </button>
            )
          ))}
        {(note || (item && !protectedItem)) && (
          <button title={t("Copy", "复制", "複製")} onClick={() => void copy()}>
            <Copy />
          </button>
        )}
        <button
          title={t("Remove from canvas", "从画布移除", "從畫布移除")}
          onClick={() => remove(n.id)}
        >
          <X />
        </button>
      </header>
      {note && (
        <textarea
          className="cv-note-content"
          aria-label={t("Note text", "便签内容", "便箋內容")}
          placeholder={t("Write a note…", "写点什么…", "寫點什麼…")}
          value={n.noteContent ?? ""}
          onChange={(e) => update(n.id, { noteContent: e.target.value }, n.id)}
          onBlur={finish}
        />
      )}
      {n.nodeType === "clip" && (
        <div className="cv-content">
          {item && (
            <PrivacyGuard item={item}>
              <SmartCard
                item={item}
                notify={notify}
                onEdit={onEdit}
                onCompare={onCompare}
                compact
              />
            </PrivacyGuard>
          )}
        </div>
      )}
      <span
        className="cv-resize"
        data-gesture="resize"
        title={t("Drag to resize", "拖动调整大小", "拖曳調整大小")}
      >
        <ArrowDownRight />
      </span>
      <span
        className="cv-port"
        data-gesture="link"
        title={t(
          "Drag to another card to connect",
          "拖到另一张卡片以连接",
          "拖曳至另一張卡片以連線",
        )}
      >
        <Link2 />
      </span>
    </article>
  );
});

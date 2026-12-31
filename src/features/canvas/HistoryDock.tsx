import { useI18n, categoryLabel } from "@/lib/i18n";
import { cardLabel } from "./labels";
import { memo, useEffect, useRef, useState } from "react";
import {
  Braces,
  Code2,
  File,
  GripVertical,
  ImageIcon,
  Link,
  Lock,
  PanelLeftClose,
  Pin,
  Search,
  Type,
} from "lucide-react";
import { hasImage, imageFiles } from "@/lib/imageFiles";
import { clipBridge } from "@/lib/bridge";
import { useClips } from "@/store/useClipStore";
import { canvasTitle } from "./canvasKeys";
import type { ClipItem, Notify } from "@/types/clip";

export const dragKind = "application/x-copyeverything-id";

function DockIcon({ item }: { item: ClipItem }) {
  const [src, setSrc] = useState("");
  const target = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!hasImage(item) || item.isSensitive) return;
    let active = true;
    function load() {
      void clipBridge
        .imageUrl(item, true)
        .then((url) => {
          if (active) setSrc(url);
        })
        .catch(() => {});
    }
    const tile = target.current;
    let observer: IntersectionObserver | undefined;
    if (tile && typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          if (!active || !entries.some((entry) => entry.isIntersecting)) return;
          observer?.disconnect();
          load();
        },
        { root: tile.closest(".cv-list"), rootMargin: "96px" },
      );
      observer.observe(tile);
    } else load();
    return () => {
      active = false;
      observer?.disconnect();
    };
  }, [item.id, item.isSensitive, item.lastUsedAt]);
  if (item.isSensitive) return <Lock />;
  if (hasImage(item))
    return src ? (
      <img src={src} alt="" />
    ) : (
      <span ref={target}>
        <ImageIcon />
      </span>
    );
  if (item.kind === "file") return <File />;
  switch (item.detectedType) {
    case "color":
      return (
        <span
          className="cv-chip"
          style={{ backgroundColor: item.textContent.trim() }}
        />
      );
    case "url":
      return <Link />;
    case "json":
      return <Braces />;
    case "code":
      return <Code2 />;
    default:
      return <Type />;
  }
}

export const HistoryDock = memo(function HistoryDock({
  revision,
  notify,
  onAdd,
  onHide,
}: {
  revision: number;
  notify: Notify;
  onAdd: (item: ClipItem) => void;
  onHide: () => void;
}) {
  const { t } = useI18n();
  const settings = useClips((s) => s.settings);
  const findClip = t("Find a clip", "搜索剪贴记录", "搜尋剪貼記錄");
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<ClipItem[]>([]);
  const [more, setMore] = useState(false);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    setLoading(true);
    const limit = pages * 40;
    void clipBridge
      .listClips({ query, limit: limit + 1 })
      .then((next) => {
        if (!active) return;
        setItems(next.slice(0, limit));
        setMore(next.length > limit);
      })
      .catch((error) => {
        if (active) notify(String(error));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [query, revision, pages, notify]);

  return (
    <aside className="cv-dock">
      <header>
        {t("History", "历史记录", "歷史記錄")}
        <button
          title={t("Collapse history", "收起历史记录", "收合歷史記錄")}
          onClick={onHide}
        >
          <PanelLeftClose />
        </button>
      </header>
      <label>
        <Search />
        <input
          type="search"
          placeholder={findClip}
          aria-label={findClip}
          title={
            settings.keybindings?.focusSearch
              ? canvasTitle(settings, "focusSearch", findClip)
              : undefined
          }
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPages(1);
          }}
        />
      </label>
      <div className="cv-list">
        {items.map((item) => (
          <button
            key={item.id}
            className="cv-tile"
            draggable
            title={t(
              "Click to add or drag onto the canvas",
              "点击添加或拖到画布上",
              "點按新增或拖曳到畫布上",
            )}
            onClick={() => onAdd(item)}
            onDragStart={(e) => {
              e.dataTransfer.setData(dragKind, item.id);
              e.dataTransfer.effectAllowed = "copy";
            }}
          >
            <i>
              <DockIcon key={item.id + ":" + item.lastUsedAt} item={item} />
            </i>
            <span>
              <b>
                {item.isSensitive
                  ? t("Protected clip", "受保护的记录", "受保護的記錄")
                  : item.kind === "image"
                    ? categoryLabel("image", t)
                    : imageFiles(item)[0]?.split(/[\\/]/).pop() ||
                      item.textContent.slice(0, 160) ||
                      t("Clip", "剪贴记录", "剪貼記錄")}
              </b>
              <small>
                {item.isPinned && <Pin />}
                {item.sourceApp || cardLabel(item.detectedType, t)}
              </small>
            </span>
            <GripVertical />
          </button>
        ))}
        {!loading && !items.length && (
          <p>
            {query
              ? t("No matching clips", "没有匹配的记录", "找不到符合的記錄")
              : t(
                  "Copy something to get started.",
                  "复制内容后会在这里显示。",
                  "複製內容後會顯示在這裡。",
                )}
          </p>
        )}
        {more && (
          <button
            className="cv-more"
            disabled={loading}
            onClick={() => setPages((n) => n + 1)}
          >
            {t("Load more", "加载更多", "載入更多")}
          </button>
        )}
      </div>
      <footer>
        {t("Click or drag to add", "点击或拖动添加", "點按或拖曳即可新增")}
      </footer>
    </aside>
  );
});

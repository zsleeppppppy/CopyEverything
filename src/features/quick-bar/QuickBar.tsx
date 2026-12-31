import { useEffect, useMemo, useRef, useState } from "react";
import {
  Search,
  Pin,
  Trash2,
  ClipboardPaste,
  Braces,
  CodeXml,
  Link2,
  Type,
  CalendarClock,
  Clock,
  Image,
  ImageOff,
  File,
  KeyRound,
  Calculator,
  Binary,
  Palette,
  Layers,
  Copy,
  X,
  Filter,
  ChevronsUpDown,
  Clipboard,
  SearchX,
  LockKeyhole,
  GitCompareArrows,
  PinOff,
  Check,
} from "lucide-react";
import { clipBridge, isTauriRuntime } from "@/lib/bridge";
import { categoryLabel, useI18n, type Translator } from "@/lib/i18n";
import {
  pasteAction,
  positions,
  shortcutLabel,
  type ShortcutAction,
} from "@/lib/shortcuts";
import {
  change,
  focusSearch,
  navigate,
  notify,
  onCompare,
  onEdit,
  refresh,
  useClips,
} from "@/store/useClipStore";
import { PrivacyGuard } from "@/features/privacy/PrivacyGuard";
import { SmartCard } from "@/features/smart-cards/renderers/SmartCard";
import { queueCanvasClip } from "@/features/canvas/queue";
import type { ClipItem } from "@/types/clip";
import { hasImage, imageFiles } from "@/lib/imageFiles";
import { viewAction } from "./keyboard";
import {
  historyFilter,
  filterHint,
  emptyHistory,
  tabLabel,
  tabs,
  otherTabs,
  type Tab,
} from "./filters";

const icons = {
  plain: Type,
  color: Palette,
  url: Link2,
  json: Braces,
  code: CodeXml,
  image: Image,
  file: File,
  jwt: KeyRound,
  base64: Binary,
  math: Calculator,
  timestamp: Clock,
  cron: CalendarClock,
} as const;
type Category = keyof typeof icons;
// Visual classification only. Copy and paste always use the original clip id.
export function category(item: ClipItem): Category {
  if (hasImage(item)) return "image";
  return item.kind === "file" ? "file" : item.detectedType;
}
function age(ms: number, t: Translator) {
  const minutes = Math.floor((Date.now() - ms) / 60000);
  if (minutes < 1) return t("just now", "刚刚", "剛剛");
  if (minutes < 60) return minutes + t("m ago", " 分钟前", " 分鐘前");
  if (minutes < 1440)
    return Math.floor(minutes / 60) + t("h ago", " 小时前", " 小時前");
  return Math.floor(minutes / 1440) + t("d ago", " 天前", " 天前");
}
function Thumbnail({ item }: { item: ClipItem }) {
  const { t } = useI18n();
  const ref = useRef<HTMLSpanElement>(null);
  const [url, setUrl] = useState<string | null>();
  useEffect(() => {
    let active = true;
    function load() {
      void clipBridge
        .imageUrl(item, true)
        .then((url) => {
          if (active) setUrl(url.startsWith("data:image/") ? url : null);
        })
        .catch(() => {
          if (active) setUrl(null);
        });
    }
    // Do not decode offscreen files just because a history page contains them.
    const target = ref.current;
    let observer: IntersectionObserver | undefined;
    if (target && typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          if (!active || !entries.some((entry) => entry.isIntersecting)) return;
          observer?.disconnect();
          load();
        },
        { root: target.closest(".q-stream"), rootMargin: "100px" },
      );
      observer.observe(target);
    } else load();
    return () => {
      active = false;
      observer?.disconnect();
    };
  }, [item.id, item.lastUsedAt]);
  return (
    <span
      ref={ref}
      className="q-icon type-image"
      title={
        url === null
          ? t("Thumbnail unavailable", "缩略图不可用", "縮圖無法顯示")
          : undefined
      }
    >
      {url ? (
        <img alt="" src={url} onError={() => setUrl(null)} />
      ) : url === null ? (
        <ImageOff size={17} />
      ) : (
        <Image size={17} />
      )}
    </span>
  );
}
export function ClipIcon({ item }: { item: ClipItem }) {
  if (item.isSensitive)
    return (
      <span className="q-icon sensitive">
        <LockKeyhole size={16} />
      </span>
    );
  const type = category(item);
  if (type === "image")
    return <Thumbnail key={item.id + ":" + item.lastUsedAt} item={item} />;
  const Icon = icons[type];
  return (
    <span className={"q-icon type-" + type}>
      {type === "color" ? (
        <span
          className="q-paint"
          style={{ backgroundColor: item.textContent.trim() }}
        />
      ) : (
        <Icon size={17} />
      )}
    </span>
  );
}
export function title(item: ClipItem, t: Translator) {
  if (item.isSensitive) return t("Sensitive content", "敏感内容", "敏感內容");
  if (item.kind === "file" && Array.isArray(item.previewMeta.files)) {
    const paths = item.previewMeta.files.filter(
      (p): p is string => typeof p === "string" && !!p.trim(),
    );
    // When a selection contains other files, match the thumbnail and count
    // every additional file that the original clipboard operation will paste.
    const first = imageFiles(item)[0] ?? paths[0];
    if (first) {
      const name = first.split(/[\\/]/).filter(Boolean).at(-1) ?? first;
      return name + (paths.length > 1 ? " +" + (paths.length - 1) : "");
    }
  }
  const text = item.textContent.slice(0, 240).replace(/\s+/g, " ").trim();
  // Only image records have generated captions. Never translate pasted text.
  if (item.kind === "image") {
    if (text === "Pasted image") return t(text, "粘贴的图片", "貼上的圖片");
    if (text === "Edited image") return t(text, "编辑后的图片", "編輯後的圖片");
    if (/^Image · \d+ × \d+$/.test(text))
      return categoryLabel("image", t) + text.slice(5);
  }
  return text;
}
function eligible(i: ClipItem) {
  return !i.isSensitive && (i.kind === "text" || i.kind === "html");
}

export function QuickBar() {
  const { lang, t } = useI18n();
  const compareHint = t(
    "Select another text clip to compare",
    "再选一条文本记录进行对比",
    "再選一筆文字記錄進行比對",
  );
  const pausedLabel = t("Recording paused", "已暂停记录", "已暫停記錄");
  const allSources = t("All sources", "全部来源", "所有來源");
  const clipboard = t("Clipboard", "剪贴板", "剪貼簿");
  const { revision, stats, settings, query, activeId, pending, remove, ready } =
    useClips();
  const label = (action: ShortcutAction) => shortcutLabel(settings, action);
  const hint = (action: "pin" | "delete", description: string) =>
    settings.keybindings[action]
      ? `${description} · ${label(action)}`
      : description;
  const [tab, setTab] = useState<Tab>("All"),
    [source, setSource] = useState("");
  const filterKey = JSON.stringify([query, tab, source]);
  const [limit, setLimit] = useState({ key: filterKey, size: 100 });
  const page = limit.key === filterKey ? limit.size : 100;
  const showMore = () => setLimit({ key: filterKey, size: page + 100 });
  const [items, setItems] = useState<ClipItem[]>([]);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [resultKey, setResultKey] = useState("");
  const current = resultKey === filterKey;
  useEffect(() => {
    if (loaded && ready)
      void clipBridge.frontendReady().catch((e) => notify(String(e)));
  }, [loaded, ready]);
  const [first, setFirst] = useState<ClipItem>();
  const list = useRef<HTMLDivElement>(null);
  const [epoch, tick] = useState(Date.now);
  function reset() {
    setTab("All");
    setSource("");
    change({ query: "", activeId: "" });
    focusSearch();
  }
  useEffect(() => {
    const interval = setInterval(() => tick(Date.now()), 30000);
    const reveal = () => {
      reset();
      setFirst(undefined);
    };
    window.addEventListener("quick-reset", reveal);
    return () => {
      clearInterval(interval);
      window.removeEventListener("quick-reset", reveal);
    };
  }, []);
  useEffect(() => {
    setLimit({ key: filterKey, size: 100 });
    change({ activeId: "" });
    list.current?.scrollTo(0, 0);
  }, [filterKey]);
  useEffect(() => {
    let cancelled = false;
    void clipBridge
      .listClips(historyFilter(tab, query, source, page))
      .then((result) => {
        if (cancelled) return;
        setItems(result);
        setFailed(false);
        setResultKey(filterKey);
        setLoaded(true);
      })
      .catch((error) => {
        if (cancelled) return;
        setItems([]);
        setFailed(true);
        setResultKey(filterKey);
        setLoaded(true);
        notify(String(error));
      });
    return () => {
      cancelled = true;
    };
  }, [revision, query, tab, source, page, filterKey]);
  useEffect(() => {
    const next = Math.min(...items.map((i) => i.expiresAt ?? Infinity));
    if (!Number.isFinite(next)) return;
    const id = setTimeout(
      () => {
        tick(Date.now());
        refresh();
      },
      Math.max(1, Math.min(2147483647, next - Date.now() + 10)),
    );
    return () => clearTimeout(id);
  }, [items]);
  const visible = useMemo(
    () =>
      current
        ? items
            .slice(0, page)
            .filter(
              (i) =>
                !pending.includes(i.id) &&
                (!i.expiresAt || i.expiresAt > Date.now()),
            )
        : [],
    [items, page, pending, epoch, current],
  );
  const index = Math.max(
      0,
      visible.findIndex((v) => v.id === activeId),
    ),
    item = visible[index];
  useEffect(() => {
    list.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [item?.id, index]);
  const set = (i: number) => change({ activeId: visible[i]?.id ?? "" });
  function choose(clip: ClipItem, multi: boolean) {
    if (multi && eligible(clip)) {
      const prev = first ?? item;
      if (prev && eligible(prev) && prev.id !== clip.id) {
        onCompare(prev, clip);
        setFirst(undefined);
        return;
      }
      setFirst(clip);
      notify(compareHint);
      return;
    }
    if (first && first.id !== clip.id && eligible(clip)) {
      onCompare(first, clip);
      setFirst(undefined);
      return;
    }
    change({ activeId: clip.id });
    setFirst(undefined);
  }
  async function pin(i: ClipItem) {
    try {
      const saved = await clipBridge.togglePin(i.id);
      change({ activeId: i.id });
      refresh();
      if (saved)
        notify(
          saved.isPinned
            ? t("Pinned to history", "已置顶", "已釘選")
            : t("Unpinned", "已取消置顶", "已取消釘選"),
        );
    } catch (e) {
      notify(String(e));
    }
  }
  async function paste(i?: ClipItem, plain = false) {
    // Never paste the previous search result while an IPC response is pending.
    if (resultKey !== filterKey) return;
    if (!i) return;
    try {
      const result = await clipBridge.pasteClip(i.id, plain);
      if (!result.pasted) notify(result.message);
    } catch (e) {
      notify(String(e));
    }
  }
  function copy(i: ClipItem) {
    void clipBridge
      .copyClip(i.id)
      .then(() =>
        notify(t("Copied to clipboard", "已复制到剪贴板", "已複製到剪貼簿")),
      )
      .catch((e) => notify(String(e)));
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      const action = viewAction(e);
      if (!action) return;
      if (action === "previous" || action === "next") {
        set(navigate(index, visible.length, action === "previous" ? -1 : 1));
        if (
          action === "next" &&
          current &&
          index === visible.length - 1 &&
          items.length > page
        )
          showMore();
      } else if (action === "focusSearch") focusSearch();
      else if (action === "dismiss") {
        if (first) setFirst(undefined);
        else if (query || source || tab !== "All") reset();
        else if (isTauriRuntime()) void clipBridge.hide();
        else {
          set(0);
          focusSearch();
        }
      } else if (action === "undoDelete") {
        const undo = useClips.getState().toast?.undo;
        if (!undo) return;
        undo();
      } else if (item && action === "pin") void pin(item);
      else if (item && action === "copy") copy(item);
      else if (item && (action === "paste" || action === "plainPaste"))
        void paste(item, action === "plainPaste");
      else if (item && action === "delete") {
        if (!e.repeat) {
          set(index + 1 < visible.length ? index + 1 : index - 1);
          remove(item);
        }
      } else {
        const row = positions.findIndex((position) => position === action);
        if (row === -1) return;
        void paste(visible[row]);
      }
      e.preventDefault();
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const selected = item ? category(item) : "plain";
  const empty = emptyHistory(tab, query, source, settings.paused, t);
  const count = empty.filtered ? visible.length : stats.count;
  const more = empty.filtered && items.length > page;
  const countLabel =
    !current || failed
      ? ""
      : count.toLocaleString(lang) +
        (more ? "+" : "") +
        t(count === 1 && !more ? " clip" : " clips", " 条记录", " 筆記錄");
  return (
    <section className="qb">
      <div className="q-search">
        <Search size={19} />
        <input
          id="clip-query"
          type="search"
          autoFocus
          autoComplete="off"
          spellCheck={false}
          placeholder={t(
            "Search clipboard history…",
            "搜索剪贴板历史记录…",
            "搜尋剪貼簿歷史記錄…",
          )}
          aria-label={t(
            "Search clipboard history",
            "搜索剪贴板历史记录",
            "搜尋剪貼簿歷史記錄",
          )}
          value={query}
          onChange={(e) => change({ query: e.target.value })}
        />
        {query ? (
          <button
            className="icon"
            onClick={() => {
              change({ query: "" });
              focusSearch();
            }}
            title={t("Clear search", "清空搜索", "清除搜尋")}
          >
            <X size={15} />
          </button>
        ) : (
          <kbd>{label("focusSearch")}</kbd>
        )}
        <div className="q-source">
          <Filter size={14} />
          <span>{source || allSources}</span>
          <ChevronsUpDown size={13} />
          <select
            value={source}
            title={t(
              "Filter by source app",
              "按来源应用筛选",
              "依來源應用程式篩選",
            )}
            aria-label={t("Source app", "来源应用", "來源應用程式")}
            onChange={(e) => {
              setSource(e.target.value);
              focusSearch();
            }}
          >
            <option value="">{allSources}</option>
            {source && !stats.sources.includes(source) && (
              <option value={source}>{source}</option>
            )}
            {stats.sources.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="q-filters">
        {tabs.map((key) => (
          <button
            aria-pressed={key === tab}
            title={filterHint(key, t)}
            key={key}
            onClick={() => {
              setTab(key);
              focusSearch();
            }}
          >
            {key === "Pinned" && <Pin size={13} />}
            {tabLabel(key, t)}
          </button>
        ))}
        <div
          className={
            "q-extra " + (!tabs.some((key) => key === tab) ? "active" : "")
          }
        >
          {tabs.some((key) => key === tab)
            ? t("More", "更多", "更多")
            : tabLabel(tab, t)}
          <ChevronsUpDown size={12} />
          <select
            aria-label={t("Other types", "其他类型", "其他類型")}
            title={
              tabs.some((key) => key === tab)
                ? t(
                    "Filter by another type",
                    "按其他类型筛选",
                    "依其他類型篩選",
                  )
                : filterHint(tab, t)
            }
            value={tabs.some((key) => key === tab) ? "" : tab}
            onChange={(e) => {
              setTab(e.target.value as Tab);
              focusSearch();
            }}
          >
            <option disabled value="">
              {t("More types", "更多类型", "更多類型")}
            </option>
            {otherTabs.map((key) => (
              <option key={key} value={key}>
                {tabLabel(key, t)}
              </option>
            ))}
          </select>
        </div>
        <span className="grow" />
        <small aria-live="polite">
          {settings.paused ? pausedLabel : countLabel}
        </small>
      </div>
      <div className="q-content">
        <div
          className="q-stream"
          role="listbox"
          aria-busy={!current}
          aria-label={t(
            "Clipboard history",
            "剪贴板历史记录",
            "剪貼簿歷史記錄",
          )}
          ref={list}
          onScroll={(e) => {
            const el = e.currentTarget;
            if (
              current &&
              el.scrollHeight - el.clientHeight - el.scrollTop < 60 &&
              items.length > page
            )
              showMore();
          }}
        >
          {visible.map((i, n) => {
            const Icon = i.isPinned ? PinOff : Pin;
            const head =
              (!n || visible[n - 1].isPinned !== i.isPinned) &&
              tab === "All" &&
              !query.trim() &&
              !source;
            return (
              <div key={i.id}>
                {head && (
                  <div className="q-label">
                    {i.isPinned
                      ? tabLabel("Pinned", t)
                      : t("Recent", "最近", "最近")}
                  </div>
                )}
                <div
                  role="option"
                  aria-selected={item?.id === i.id}
                  className="q-row"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) =>
                    choose(i, e.shiftKey || e.ctrlKey || e.metaKey)
                  }
                  onDoubleClick={() => void paste(i)}
                >
                  <ClipIcon item={i} />
                  <div className="q-title">
                    <div>{title(i, t)}</div>
                    <small>
                      {i.sourceApp || clipboard} <span>·</span>{" "}
                      {age(i.lastUsedAt, t)}
                    </small>
                  </div>
                  {i.isPinned && <Pin size={12} className="pin-mark" />}
                  <div className="q-tail min-w-max">
                    {n < positions.length && (
                      <kbd>{label(pasteAction(n + 1))}</kbd>
                    )}
                  </div>
                  <div className="q-hover">
                    {eligible(i) && (
                      <button
                        title={t(
                          "Select for comparison",
                          "选择此条进行对比",
                          "選取此筆進行比對",
                        )}
                        onClick={(e) => {
                          e.stopPropagation();
                          setFirst(i);
                          notify(compareHint);
                        }}
                      >
                        {first?.id === i.id ? <Check /> : <GitCompareArrows />}
                      </button>
                    )}
                    <button
                      title={
                        i.isPinned
                          ? t("Unpin", "取消置顶", "取消釘選")
                          : t("Pin", "置顶", "釘選")
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        void pin(i);
                      }}
                    >
                      <Icon />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
          {current && !visible.length && (
            <div className="q-empty px-4">
              {empty.filtered || failed ? <SearchX /> : <Clipboard />}
              {failed ? (
                <>
                  <b>
                    {t(
                      "Could not load history",
                      "无法加载历史记录",
                      "無法載入歷史記錄",
                    )}
                  </b>
                  <button className="subtle" onClick={refresh}>
                    {t("Retry", "重试", "重試")}
                  </button>
                </>
              ) : (
                <>
                  <b>{empty.heading}</b>
                  <p className="max-w-64">{empty.detail}</p>
                </>
              )}
              {empty.filtered && (
                <button className="subtle" onClick={reset}>
                  {t("Reset filters", "重置筛选", "重設篩選條件")}
                </button>
              )}
            </div>
          )}
        </div>
        {item ? (
          <article className="q-detail">
            <div className="q-toolbar">
              <b>
                {item.isSensitive
                  ? t("Sensitive", "敏感内容", "敏感內容")
                  : categoryLabel(selected, t)}
              </b>
              <span>{item.sourceApp ?? clipboard}</span>
              <span className="grow" />
              <button
                className={"icon " + (item.isPinned ? "pressed" : "")}
                title={hint(
                  "pin",
                  item.isPinned
                    ? t("Unpin clip", "取消置顶", "取消釘選")
                    : t("Pin clip", "置顶记录", "釘選記錄"),
                )}
                onClick={() => void pin(item)}
              >
                {item.isPinned ? <Pin fill="currentColor" /> : <Pin />}
              </button>
              <button
                className="icon"
                title={t("Add to canvas", "添加到画布", "加入畫布")}
                onClick={() => {
                  queueCanvasClip(item);
                  change({ mode: "canvas" });
                }}
              >
                <Layers />
              </button>
              <button
                className="icon destructive"
                title={hint("delete", t("Delete clip", "删除记录", "刪除記錄"))}
                onClick={() => remove(item)}
              >
                <Trash2 />
              </button>
            </div>
            <div className="q-preview" key={item.id}>
              <PrivacyGuard item={item}>
                <SmartCard
                  item={item}
                  notify={notify}
                  onCompare={onCompare}
                  onEdit={onEdit}
                />
              </PrivacyGuard>
            </div>
            <div className="q-actions">
              <small title={new Date(item.lastUsedAt).toLocaleString(lang)}>
                {age(item.lastUsedAt, t)}
              </small>
              <span className="grow" />
              <button
                className="subtle"
                title={
                  item.kind === "file"
                    ? t(
                        "Copy the original file selection",
                        "复制原来选中的文件",
                        "複製原先選取的檔案",
                      )
                    : undefined
                }
                onClick={() => copy(item)}
              >
                <Copy size={14} /> {t("Copy", "复制", "複製")}{" "}
                <kbd>{label("copy")}</kbd>
              </button>
              <button
                className="primary"
                title={
                  item.kind === "file"
                    ? t(
                        `Paste the original files · ${label("plainPaste")} pastes their paths`,
                        `粘贴原文件 · ${label("plainPaste")} 粘贴文件路径`,
                        `貼上原始檔案 · ${label("plainPaste")} 貼上檔案路徑`,
                      )
                    : undefined
                }
                onClick={() => void paste(item)}
              >
                <ClipboardPaste size={14} /> {t("Paste", "粘贴", "貼上")}{" "}
                <kbd className="text-white/80" aria-hidden="true">
                  {label("paste")}
                </kbd>
              </button>
            </div>
          </article>
        ) : (
          <div className="q-empty">
            <Layers size={28} />
            <b>{t("Clip preview", "内容预览", "內容預覽")}</b>
            <p>
              {t(
                "Select a clip to inspect it here.",
                "选择一条记录查看详情。",
                "選取一筆記錄以查看詳細內容。",
              )}
            </p>
          </div>
        )}
      </div>
      <footer className="q-status overflow-x-auto whitespace-nowrap">
        <span>
          <kbd>{label("previous")}</kbd>
          <kbd>{label("next")}</kbd> {t("Navigate", "切换记录", "切換記錄")}
        </span>
        <span>
          <kbd>{label("plainPaste")}</kbd>{" "}
          {t("Plain paste", "粘贴为纯文本", "貼上純文字")}
        </span>
        <span>
          <kbd>{label("pin")}</kbd> {t("Pin", "置顶", "釘選")}
        </span>
        <span>
          <kbd>{label("switchMode")}</kbd> {t("Canvas", "画布", "畫布")}
        </span>
        <div className="grow" />
        {isTauriRuntime()
          ? t("Local only", "仅保存在本机", "僅儲存在本機")
          : t(
              "Browser mock · Paste to add",
              "浏览器模拟 · 粘贴即可添加",
              "瀏覽器模擬 · 貼上即可新增",
            )}
      </footer>
    </section>
  );
}

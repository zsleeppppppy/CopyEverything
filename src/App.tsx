import { useEffect, useState, lazy, Suspense } from "react";
import {
  ClipboardList,
  PanelsTopLeft,
  Settings2,
  Pause,
  Play,
  Keyboard,
  Check,
  ChevronRight,
  ShieldCheck,
} from "lucide-react";
import { LanguageContext, translator, useI18n } from "@/lib/i18n";
import { shortcutLabel } from "@/lib/shortcuts";
import { QuickBar, ClipIcon, title } from "@/features/quick-bar/QuickBar";
import { viewAction } from "@/features/quick-bar/keyboard";
import { ScratchpadCanvas } from "@/features/canvas/ScratchpadCanvas";
import { SettingsModal, Modal } from "@/features/settings/SettingsModal";
import { clipBridge, isTauriRuntime } from "@/lib/bridge";
import {
  change,
  focusSearch,
  modalActive,
  notify,
  onCompare,
  onEdit,
  refresh,
  useClips,
} from "@/store/useClipStore";
import type { ClipItem } from "@/types/clip";

const DiffModal = lazy(() =>
  import("@/features/smart-cards/tools/DiffModal").then((m) => ({
    default: m.DiffModal,
  })),
);
const ImageEditor = lazy(() =>
  import("@/features/smart-cards/tools/ImageEditorModal").then((m) => ({
    default: m.ImageEditorModal,
  })),
);
const close = () => {
  change({ dialog: undefined });
  requestAnimationFrame(focusSearch);
};
function selectMode(mode: "canvas" | "quick") {
  change({ mode });
  if (mode === "quick") requestAnimationFrame(focusSearch);
}
function preferences(page: "General" | "Shortcuts" | "Storage", clear = false) {
  change({ dialog: { type: "settings", page, clear } });
  refresh();
}
function ComparePicker({ item }: { item: ClipItem }) {
  const { t } = useI18n();
  const [clips, set] = useState<ClipItem[]>([]),
    [query, find] = useState(""),
    [limit, more] = useState(100);
  useEffect(() => {
    let active = true;
    void clipBridge
      .listClips({ query, limit })
      .then((rows) => {
        if (active) set(rows);
      })
      .catch((e) => notify(String(e)));
    return () => {
      active = false;
    };
  }, [query, limit]);
  const rows = clips.filter(
    (i) =>
      i.id !== item.id &&
      !i.isSensitive &&
      (i.kind === "text" || i.kind === "html"),
  );
  return (
    <Modal
      label={t(
        "Compare with another clip",
        "与另一条记录对比",
        "與另一筆記錄比對",
      )}
      close={close}
    >
      <div className="prefs-content picker">
        <input
          placeholder={t(
            "Find a text or JSON clip…",
            "查找文本或 JSON 记录…",
            "搜尋文字或 JSON 記錄…",
          )}
          autoFocus
          value={query}
          onChange={(e) => find(e.target.value)}
        />
        {rows.map((i) => (
          <button key={i.id} onClick={() => onCompare(item, i)}>
            <ClipIcon item={i} />
            <span>{title(i, t)}</span>
            <ChevronRight size={14} />
          </button>
        ))}
        {!rows.length && (
          <p>
            {t(
              "No other matching text clips.",
              "没有其他匹配的文本记录。",
              "沒有其他相符的文字記錄。",
            )}
          </p>
        )}
        {clips.length === limit && (
          <button className="subtle" onClick={() => more(limit + 100)}>
            {t("Load more", "加载更多", "載入更多")}
          </button>
        )}
      </div>
    </Modal>
  );
}

export default function App() {
  const { mode, revision, settings, dialog, toast, ready, save } = useClips();
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    function apply() {
      document.documentElement.classList.toggle(
        "dark",
        settings.theme === "system" ? media.matches : settings.theme === "dark",
      );
    }
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [settings.theme]);
  useEffect(() => {
    async function init() {
      try {
        const settings = await clipBridge.getSettings();
        change({ settings, ready: true });
        refresh();
        if (!(await clipBridge.shortcutReady()))
          notify("Global shortcut unavailable. Choose another in Settings.");
      } catch (e) {
        notify(String(e));
      }
    }
    function reveal() {
      change({ mode: "quick", dialog: undefined, activeId: "", query: "" });
      window.dispatchEvent(new Event("quick-reset"));
      requestAnimationFrame(focusSearch);
      refresh();
    }
    void init();
    const unsubscribe = clipBridge.subscribe(
      refresh,
      init,
      reveal,
      (p) => preferences(p === "clear" ? "Storage" : "General", p === "clear"),
      notify,
    );
    function keys(e: KeyboardEvent) {
      const action = viewAction(e);
      if (
        action !== "switchMode" &&
        action !== "preferences" &&
        action !== "help"
      )
        return;
      e.preventDefault();
      if (e.repeat) return;
      if (action === "switchMode")
        selectMode(useClips.getState().mode === "quick" ? "canvas" : "quick");
      else preferences(action === "preferences" ? "General" : "Shortcuts");
    }
    function paste(e: ClipboardEvent) {
      if (
        isTauriRuntime() ||
        modalActive() ||
        useClips.getState().settings.paused ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target instanceof HTMLInputElement && e.target.id !== "clip-query")
      )
        return;
      const file = Array.from(e.clipboardData?.files ?? []).find((f) =>
        f.type.startsWith("image/"),
      );
      const text = e.clipboardData?.getData("text/plain") ?? "";
      if (!file && !text) return;
      e.preventDefault();
      void clipBridge
        .ingest(text, file)
        .then((item) => {
          if (item) {
            change({ query: "", activeId: item.id });
            notify("Added to browser history");
          }
        })
        .catch((err) => notify(String(err)));
    }
    window.addEventListener("keydown", keys);
    window.addEventListener("paste", paste);
    return () => {
      void unsubscribe.then((stop) => stop());
      window.removeEventListener("keydown", keys);
      window.removeEventListener("paste", paste);
    };
  }, []);
  const paused = settings.paused;
  const t = translator(settings.language);
  const switchHint = shortcutLabel(settings, "switchMode");
  useEffect(() => {
    document.documentElement.lang = settings.language;
  }, [settings.language]);
  return (
    <LanguageContext.Provider value={settings.language}>
      <div className="shell">
        <header className="top">
          <div className="brand">
            <img src="/copyeverything.svg" alt="" />
            CopyEverything
          </div>
          <nav className="segmented" aria-label={t("View", "视图", "檢視")}>
            <button
              aria-pressed={mode === "quick"}
              title={mode === "canvas" ? switchHint : undefined}
              onClick={() => selectMode("quick")}
            >
              <ClipboardList size={15} />
              {t("Quick Bar", "快捷栏", "快捷列")}
            </button>
            <button
              aria-pressed={mode === "canvas"}
              title={mode === "quick" ? switchHint : undefined}
              onClick={() => selectMode("canvas")}
            >
              <PanelsTopLeft size={15} />
              {t("Canvas", "画布", "畫布")}
            </button>
          </nav>
          <div className="top-controls">
            <button
              className={"record " + (paused ? "paused" : "")}
              disabled={!ready}
              title={
                paused
                  ? t("Resume recording", "恢复记录", "繼續記錄")
                  : t("Pause recording", "暂停记录", "暫停記錄")
              }
              onClick={() =>
                void save({ ...settings, paused: !paused })
                  .then(() =>
                    notify(
                      paused
                        ? t("Recording resumed", "已恢复记录", "已繼續記錄")
                        : t("Recording paused", "已暂停记录", "已暫停記錄"),
                    ),
                  )
                  .catch((e) => notify(String(e)))
              }
            >
              {paused ? (
                <Play size={13} />
              ) : (
                <>
                  <ShieldCheck className="shield" size={14} />
                  <Pause className="pause" size={13} />
                </>
              )}
              {paused
                ? t("Paused", "已暂停", "已暫停")
                : t("Listening", "记录中", "記錄中")}
            </button>
            <div className="divider" />
            <button
              className="icon"
              title={`${t("Keyboard shortcuts", "快捷键", "快速鍵")} (${shortcutLabel(settings, "help")})`}
              onClick={() => preferences("Shortcuts")}
            >
              <Keyboard />
            </button>
            <button
              className="icon"
              title={`${t("Settings", "设置", "設定")} (${shortcutLabel(settings, "preferences")})`}
              onClick={() => preferences("General")}
            >
              <Settings2 />
            </button>
          </div>
        </header>
        <main>
          {mode === "quick" ? (
            <QuickBar />
          ) : (
            <ScratchpadCanvas
              revision={revision}
              notify={notify}
              onCompare={onCompare}
              onEdit={onEdit}
            />
          )}
        </main>
        {dialog?.type === "settings" && (
          <SettingsModal dialog={dialog} close={close} />
        )}
        <Suspense fallback={null}>
          {dialog?.type === "edit" && (
            <ImageEditor
              item={dialog.item}
              fileIndex={dialog.fileIndex}
              notify={notify}
              onClose={close}
            />
          )}
          {dialog?.type === "compare" &&
            (dialog.second ? (
              <DiffModal
                left={dialog.item}
                right={dialog.second}
                onClose={close}
              />
            ) : (
              <ComparePicker item={dialog.item} />
            ))}
        </Suspense>
        {toast && (
          <div className="toast" role="status">
            <Check size={15} />
            {toast.message}
            {toast.undo && (
              <button
                title={
                  mode === "quick"
                    ? shortcutLabel(settings, "undoDelete")
                    : undefined
                }
                onClick={toast.undo}
              >
                {t("Undo", "撤销", "復原")}
              </button>
            )}
          </div>
        )}
      </div>
    </LanguageContext.Provider>
  );
}

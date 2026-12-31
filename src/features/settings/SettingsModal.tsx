import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  HardDrive,
  Keyboard,
  ShieldCheck,
  Settings2,
  X,
  Download,
  Trash2,
  Plus,
} from "lucide-react";
import { notify, refresh, useClips, type Dialog } from "@/store/useClipStore";
import { clipBridge, isTauriRuntime } from "@/lib/bridge";
import {
  LanguageContext,
  translator,
  useI18n,
  type Language,
} from "@/lib/i18n";
import { localizedMessage } from "@/lib/messages";
import type { AppSettings, ShortcutAction } from "@/types/clip";

import { assigned, assignShortcut, bindings } from "@/lib/shortcuts";
import { Keycaps, ShortcutList } from "./ShortcutList";
import { ShortcutPicker } from "./ShortcutPicker";
import "./shortcut.css";

const pages = {
  General: Settings2,
  Privacy: ShieldCheck,
  Storage: HardDrive,
  Shortcuts: Keyboard,
};
const languages = [
  ["en", "English"],
  ["zh-CN", "简体中文"],
  ["zh-TW", "繁體中文"],
] as const satisfies ReadonlyArray<readonly [Language, string]>;
export function Modal({
  children,
  label,
  close,
}: {
  children: ReactNode;
  label: string;
  close: () => void;
}) {
  const { lang, t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dlg = ref.current!;
    dlg.showModal();
    return () => dlg.close();
  }, []);
  return (
    <dialog
      className="prefs"
      lang={lang}
      aria-label={label}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="prefs-body">
        <div className="prefs-title">
          <strong>{label}</strong>
          <button
            title={t("Close", "关闭", "關閉")}
            className="icon"
            onClick={close}
          >
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
function Toggle({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="pref-row">
      <span>
        {label}
        <small>{hint}</small>
      </span>
      <input
        className="toggle"
        type="checkbox"
        checked={value}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}
export function SettingsModal({
  dialog,
  close,
}: {
  dialog: Extract<Dialog, { type: "settings" }>;
  close: () => void;
}) {
  const { settings, stats, save } = useClips();
  const [form, set] = useState(settings),
    [page, select] = useState(dialog.page);
  const [confirm, ask] = useState<"export" | "clear" | null>(
    dialog.clear ? "clear" : null,
  );
  const [error, setError] = useState(""),
    [busy, wait] = useState(false),
    [ignored, app] = useState("");
  const [editing, edit] = useState<ShortcutAction>();
  // Read the system preference afresh when opening the dialog. Opening the
  // dialog, cancelling or saving unrelated settings must never write to macOS.
  const [screenshotOriginal, setScreenshotOriginal] = useState<boolean | null>(
    null,
  );
  const [screenshotDraft, setScreenshotDraft] = useState<boolean>();
  const [screenshotReadFailed, setScreenshotReadFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    void clipBridge
      .screenshotTarget()
      .then((target) => {
        if (active) {
          setScreenshotOriginal(target);
          setScreenshotReadFailed(false);
        }
      })
      .catch(() => {
        if (active) setScreenshotReadFailed(true);
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  const t = translator(form.language);
  const tabNames = {
    General: t("General", "常规", "一般"),
    Privacy: t("Privacy", "隐私", "隱私權"),
    Storage: t("Storage", "存储", "儲存空間"),
    Shortcuts: t("Shortcuts", "快捷键", "快速鍵"),
  };
  const themeNames = {
    light: t("light", "浅色", "淺色"),
    dark: t("dark", "深色", "深色"),
    system: t("system", "跟随系统", "跟隨系統"),
  };
  const update = (patch: Partial<AppSettings>) => {
    set((s) => ({ ...s, ...patch }));
    setError("");
  };
  function add() {
    const name = ignored.trim();
    if (
      name &&
      !form.ignoredApps.some((v) => v.toLowerCase() === name.toLowerCase())
    )
      update({ ignoredApps: [...form.ignoredApps, name] });
    app("");
  }
  async function submit() {
    wait(true);
    setError("");
    try {
      if (confirm === "clear") {
        await clipBridge.clearUnpinned();
        refresh();
        ask(null);
        setError(
          t(
            "Unpinned history cleared.",
            "已清除未置顶的历史记录。",
            "已清除未釘選的歷史記錄。",
          ),
        );
      } else if (confirm === "export") {
        await clipBridge.backup();
        ask(null);
        setError(
          t(
            "Backup exported to Downloads.",
            "已将备份导出到下载文件夹。",
            "已將備份匯出至下載檔案夾。",
          ),
        );
      } else {
        if (
          form.retentionDays < 1 ||
          form.retentionDays > 36500 ||
          form.maxHistoryItems < 1 ||
          form.maxHistoryItems > 100000
        )
          throw Error(
            t(
              "Choose 1–100,000 clips and 1–36,500 days.",
              "请保留 1–100,000 条记录，期限为 1–36,500 天。",
              "請保留 1–100,000 筆記錄，期限為 1–36,500 天。",
            ),
          );
        await save(form, screenshotDraft);
        close();
        notify(t("Settings saved", "设置已保存", "設定已儲存"));
      }
    } catch (e) {
      setError(localizedMessage(e, t));
    } finally {
      wait(false);
    }
  }
  return (
    <LanguageContext.Provider value={form.language}>
      <Modal label={t("Settings", "设置", "設定")} close={close}>
        <div className="prefs-tabs">
          {(Object.keys(pages) as (keyof typeof pages)[]).map((p) => {
            const Icon = pages[p];
            return (
              <button
                key={p}
                aria-pressed={p === page}
                onClick={() => {
                  select(p);
                  ask(null);
                  setError("");
                }}
              >
                <Icon size={14} />
                {tabNames[p]}
              </button>
            );
          })}
        </div>
        <div className="prefs-content">
          {page === "General" && (
            <>
              <div className="pref-row">
                <span id="language-label">{t("Language", "语言", "語言")}</span>
                <div
                  className="segmented"
                  role="group"
                  aria-labelledby="language-label"
                >
                  {languages.map(([language, name]) => (
                    <button
                      key={language}
                      lang={language}
                      aria-pressed={form.language === language}
                      onClick={() => update({ language })}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              </div>
              <div className="pref-row">
                {t("Appearance", "外观", "外觀")}
                <div className="segmented">
                  {(["light", "dark", "system"] as const).map((theme) => (
                    <button
                      key={theme}
                      aria-pressed={form.theme === theme}
                      onClick={() => update({ theme })}
                    >
                      {themeNames[theme]}
                    </button>
                  ))}
                </div>
              </div>
              <div className="pref-row">
                <span>
                  {t("Global shortcut", "全局快捷键", "全域快速鍵")}
                  <small>
                    {isTauriRuntime()
                      ? t(
                          "Click to choose keys. Availability is checked on save.",
                          "点击选择按键，保存时检查是否被占用。",
                          "點按即可選鍵，儲存時檢查是否已被占用。",
                        )
                      : t(
                          "Click to preview. Global shortcuts require the desktop app.",
                          "点击预览，全局快捷键仅在桌面版生效。",
                          "點按預覽，全域快速鍵僅在桌面版生效。",
                        )}
                  </small>
                </span>
                <button
                  className="shortcut"
                  aria-haspopup="dialog"
                  aria-label={t("Global shortcut", "全局快捷键", "全域快速鍵")}
                  onClick={() => edit("toggle")}
                >
                  <Keycaps value={assigned(form, "toggle")} />
                  <Keyboard size={16} />
                </button>
              </div>
              {screenshotOriginal !== null && (
                <Toggle
                  label={t(
                    "Save Mac screenshots to the clipboard",
                    "Mac 截图直接存到剪贴板",
                    "Mac 截圖直接儲存到剪貼簿",
                  )}
                  hint={t(
                    "Changes the macOS default for ⇧⌘3 and ⇧⌘4, even when CopyEverything is closed. Turn off to restore the previous destination.",
                    "⌘⇧3 和 ⌘⇧4 截图后不再生成文件。此设置对整个系统生效，退出应用后仍有效。关闭可恢复原保存位置。",
                    "⌘⇧3 和 ⌘⇧4 截圖後不再建立檔案。此設定適用於整個系統，結束應用程式後仍有效。關閉可還原原本的儲存位置。",
                  )}
                  value={screenshotDraft ?? screenshotOriginal}
                  onChange={(value) => {
                    setScreenshotDraft(
                      value === screenshotOriginal ? undefined : value,
                    );
                    setError("");
                  }}
                />
              )}
              {screenshotReadFailed && (
                <div className="pref-row">
                  <span>
                    {localizedMessage(
                      "Cannot read the macOS screenshot destination.",
                      t,
                    )}
                  </span>
                  <button
                    className="subtle"
                    onClick={() => retry((n) => n + 1)}
                  >
                    {t("Retry", "重试", "重試")}
                  </button>
                </div>
              )}
              <Toggle
                label={t("Start hidden", "启动时隐藏窗口", "啟動時隱藏視窗")}
                hint={t(
                  "Keep the desktop window in the tray on launch.",
                  "启动后常驻系统托盘。",
                  "啟動後常駐系統匣。",
                )}
                value={form.startHidden}
                onChange={(startHidden) => update({ startHidden })}
              />
              <Toggle
                label={t("Pinyin search", "拼音搜索", "拼音搜尋")}
                hint={t(
                  "Find 剪贴板 by typing jiantieban or jtb.",
                  "输入 jiantieban 或 jtb 即可找到「剪贴板」。",
                  "輸入 jiantie 或 jtb 即可找到「剪貼簿」。",
                )}
                value={form.enablePinyinSearch}
                onChange={(enablePinyinSearch) =>
                  update({ enablePinyinSearch })
                }
              />
            </>
          )}
          {page === "Privacy" && (
            <>
              <Toggle
                label={t("Pause recording", "暂停记录", "暫停記錄")}
                hint={t(
                  "Stop adding new clipboard items. Expiration continues.",
                  "停止记录新内容，过期清理仍会继续。",
                  "停止記錄新內容，仍會清除過期記錄。",
                )}
                value={form.paused}
                onChange={(paused) => update({ paused })}
              />
              <Toggle
                label={t("Protect JSON Web Tokens", "保护 JWT", "保護 JWT")}
                hint={t(
                  "Recognized keys and bearer tokens are always masked.",
                  "识别出的密钥和 Bearer 令牌始终会被遮罩。",
                  "偵測到的金鑰和 Bearer 權杖一律會隱藏。",
                )}
                value={form.protectJwt}
                onChange={(protectJwt) => update({ protectJwt })}
              />
              <label className="pref-row">
                <span>
                  {t(
                    "Expire new sensitive clips",
                    "新敏感记录的过期时间",
                    "新敏感記錄的到期時間",
                  )}
                  <small>
                    {t(
                      "Pin a clip to prevent expiration. History is stored locally as plaintext.",
                      "置顶可防止记录过期。历史记录以明文存储在本机。",
                      "釘選可防止記錄過期。歷史記錄以明文儲存在本機。",
                    )}
                  </small>
                </span>
                <select
                  value={form.sensitiveAutoExpireMinutes}
                  onChange={(e) =>
                    update({
                      sensitiveAutoExpireMinutes: Number(e.target.value),
                    })
                  }
                >
                  {[1, 5, 10, 15, 30, 60, 0].map((n) => (
                    <option key={n} value={n}>
                      {n
                        ? n + t(" min", " 分钟", " 分鐘")
                        : t("Never", "永不过期", "永不過期")}
                    </option>
                  ))}
                </select>
              </label>
              <div className="ignored">
                <strong>
                  {t("Ignored apps", "忽略的应用", "忽略的應用程式")}
                </strong>
                <div className="chips">
                  {form.ignoredApps.map((name) => (
                    <button
                      key={name}
                      onClick={() =>
                        update({
                          ignoredApps: form.ignoredApps.filter(
                            (v) => v !== name,
                          ),
                        })
                      }
                    >
                      {name}
                      <X size={12} />
                    </button>
                  ))}
                </div>
                <div className="inline-pref">
                  <input
                    placeholder={t(
                      "App name contains…",
                      "应用名称包含…",
                      "應用程式名稱包含…",
                    )}
                    aria-label={t(
                      "Ignored app",
                      "忽略的应用",
                      "忽略的應用程式",
                    )}
                    value={ignored}
                    onChange={(e) => app(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") add();
                    }}
                  />
                  <button
                    className="subtle"
                    disabled={!ignored.trim()}
                    onClick={add}
                  >
                    <Plus size={14} />
                    {t("Add", "添加", "新增")}
                  </button>
                </div>
              </div>
            </>
          )}
          {page === "Storage" && (
            <>
              <div className="metrics">
                {[
                  [stats.count, t("Clips", "记录数", "記錄筆數")],
                  [stats.pinned, t("Pinned", "已置顶", "已釘選")],
                  [
                    (stats.bytes / 1048576).toFixed(2) + " MB",
                    t("Disk usage", "磁盘用量", "磁碟用量"),
                  ],
                ].map(([v, k]) => (
                  <div key={k}>
                    <small>{k}</small>
                    <b>{v}</b>
                  </div>
                ))}
              </div>
              <label className="pref-row">
                {t("Maximum history", "最多保留条数", "最多保留筆數")}
                <input
                  type="number"
                  min="1"
                  max="100000"
                  value={form.maxHistoryItems || ""}
                  onChange={(e) =>
                    update({ maxHistoryItems: Number(e.target.value) })
                  }
                />
              </label>
              <label className="pref-row">
                {t("Retention in days", "保留天数", "保留天數")}
                <input
                  type="number"
                  min="1"
                  max="36500"
                  value={form.retentionDays || ""}
                  onChange={(e) =>
                    update({ retentionDays: Number(e.target.value) })
                  }
                />
              </label>
              <p className="pref-hint">
                {t(
                  "Saving lower limits removes older clips. Pinned and canvas clips are kept unless they expire.",
                  "调低上限并保存后，较早的记录将被移除。置顶和画布中的记录会保留，除非已过期。",
                  "調低上限並儲存後，較早的記錄將被移除。已釘選和畫布中的記錄會保留，除非已過期。",
                )}
              </p>
              <div className="inline-pref">
                <button className="subtle" onClick={() => ask("export")}>
                  <Download size={14} />
                  {t(
                    "Export backup (JSON)",
                    "导出备份 (JSON)",
                    "匯出備份 (JSON)",
                  )}
                </button>
                <button
                  className="subtle destructive"
                  onClick={() => ask("clear")}
                >
                  <Trash2 size={14} />
                  {t(
                    "Clear unpinned history",
                    "清除未置顶的历史记录",
                    "清除未釘選的歷史記錄",
                  )}
                </button>
              </div>
              {confirm && (
                <p className="alert">
                  {confirm === "clear"
                    ? t(
                        "Permanently remove unpinned clips? Clips on boards will be kept.",
                        "永久删除未置顶的历史记录？画布上的记录将保留。",
                        "要永久刪除未釘選的歷史記錄嗎？畫布上的記錄會保留。",
                      )
                    : t(
                        "This plaintext file includes images, notes and sensitive clips. Keep it private.",
                        "备份以明文存储，包含图片、便签和敏感记录。请妥善保管。",
                        "備份以明文儲存，包含圖片、便箋和敏感記錄。請妥善保管。",
                      )}
                </p>
              )}
            </>
          )}
          {page === "Shortcuts" && (
            <ShortcutList
              form={form}
              edit={edit}
              restore={() =>
                update({ shortcut: bindings.toggle[1], keybindings: {} })
              }
            />
          )}
        </div>
        <div className="prefs-foot">
          <span role="status">{error}</span>
          <div className="grow" />
          {confirm ||
          page !== "Shortcuts" ||
          form !== settings ||
          screenshotDraft !== undefined ? (
            <>
              <button
                className="subtle"
                disabled={busy}
                onClick={() => (confirm ? ask(null) : close())}
              >
                {t("Cancel", "取消", "取消")}
              </button>
              <button
                className="primary"
                disabled={busy}
                onClick={() => void submit()}
              >
                {busy
                  ? t("Working…", "处理中…", "處理中…")
                  : confirm === "clear"
                    ? t("Clear history", "清除历史记录", "清除歷史記錄")
                    : confirm === "export"
                      ? t("Export", "导出", "匯出")
                      : t("Save changes", "保存更改", "儲存變更")}
              </button>
            </>
          ) : (
            <button className="subtle" onClick={close}>
              {t("Done", "完成", "完成")}
            </button>
          )}
        </div>
      </Modal>
      {editing && (
        <ShortcutPicker
          form={form}
          action={editing}
          close={() => edit(undefined)}
          apply={(chord) => {
            update(assignShortcut(form, editing, chord));
            edit(undefined);
          }}
        />
      )}
    </LanguageContext.Provider>
  );
}

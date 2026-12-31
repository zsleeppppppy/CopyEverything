import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Delete, RotateCcw, X } from "lucide-react";
import { clipBridge } from "@/lib/bridge";
import { useI18n, type Translator } from "@/lib/i18n";
import {
  assigned,
  bindingError,
  bindings,
  chordFromEvent,
  encodeShortcut,
  isMac,
  isMainKey,
  keyName,
  modifiers,
  parseShortcut,
  type BindingError,
  type Chord,
  type Modifier,
} from "@/lib/shortcuts";
import { useClips } from "@/store/useClipStore";
import type { AppSettings, ShortcutAction } from "@/types/clip";
import { actionLabel, Keycaps } from "./ShortcutList";

const primary = "CommandOrControl";
const rows = [
  ["Escape", ...Array.from({ length: 12 }, (_, i) => "F" + (i + 1)), "Delete"],
  ["Backquote", ..."1234567890", "Minus", "Equal", "Backspace"],
  ["Tab", ..."QWERTYUIOP", "BracketLeft", "BracketRight", "Backslash"],
  [isMac ? "Control" : primary, ..."ASDFGHJKL", "Semicolon", "Quote", "Enter"],
  ["Shift", ..."ZXCVBNM", "Comma", "Period", "Slash", "Shift"],
  [
    isMac ? "Alt" : "Super",
    isMac ? primary : "Alt",
    "Space",
    isMac ? primary : "Alt",
    "ArrowLeft",
    "ArrowUp",
    "ArrowDown",
    "ArrowRight",
  ],
];

const names: Record<string, string> = {
  CommandOrControl: isMac ? "Command" : "Ctrl",
  Shift: "Shift",
  Alt: isMac ? "Option" : "Alt",
  Control: "Control",
  Super: "Win",
  Escape: "Esc",
  Enter: isMac ? "Return" : "Enter",
  Backspace: "Backspace",
  Delete: "Delete",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
};

function message(t: Translator, error: BindingError) {
  switch (error) {
    case "key":
      return t("Choose a main key.", "请选择一个主键。", "請選擇一個主鍵。");
    case "modifier":
      return isMac
        ? t(
            "Include Command, Control or Option.",
            "请加上 ⌘ Command、⌃ Control 或 ⌥ Option。",
            "請加上 ⌘ Command、⌃ Control 或 ⌥ Option。",
          )
        : t(
            "Include Ctrl, Alt or Win.",
            "请加上 Ctrl、Alt 或 Win。",
            "請加上 Ctrl、Alt 或 Win。",
          );
    case "systemPaste":
      return t(
        "Reserved for pasting into other apps.",
        "请保留系统粘贴键，以便粘贴回原窗口。",
        "請保留系統貼上鍵，以便貼回原視窗。",
      );
    case "typing":
      return t(
        "Add a modifier to keep typing available.",
        "请加上修饰键，避免影响正常输入。",
        "請加上輔助鍵，避免影響正常輸入。",
      );
    case "pan":
      return t(
        "Space is used to pan the canvas.",
        "空格键用于平移画布，请加上修饰键。",
        "空白鍵用於平移畫布，請加上輔助鍵。",
      );
    default: {
      const name = actionLabel(t, error);
      return t(
        "Already used by “" + name + "”.",
        "已用于「" + name + "」，请选择其他组合。",
        "已用於「" + name + "」，請選擇其他組合。",
      );
    }
  }
}

export function ShortcutPicker({
  form,
  action,
  close,
  apply,
}: {
  form: AppSettings;
  action: ShortcutAction;
  close: () => void;
  apply: (chord: Chord) => void;
}) {
  const { t, lang } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const [cursor, move] = useState([0, 0]);
  const [chord, set] = useState(() => parseShortcut(assigned(form, action)));
  const [unsupported, warn] = useState(false);
  const [mouseOnly, setMouseOnly] = useState(false);
  const error = bindingError(form, action, chord);
  const value = encodeShortcut(chord);
  const label = t("Customize shortcut", "自定义快捷键", "自訂快速鍵");
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.focus();
    // macOS and Windows can consume the currently registered key before it
    // reaches the web view. Use its live value, even with unsaved edits.
    const record = () => {
      dialog.focus();
      warn(false);
      set(parseShortcut(useClips.getState().settings.shortcut));
    };
    let active = true;
    window.addEventListener("shortcut-recorded", record);
    void clipBridge.setShortcutPickerOpen(true).catch(() => {
      if (active) setMouseOnly(true);
    });
    return () => {
      active = false;
      window.removeEventListener("shortcut-recorded", record);
      void clipBridge.setShortcutPickerOpen(false).catch(() => {});
      dialog.close();
    };
  }, []);

  function toggle(code: string) {
    warn(false);
    const m = modifiers.find((key) => key === code);
    if (m)
      set((prev) => ({
        ...prev,
        mods: prev.mods.includes(m)
          ? prev.mods.filter((k) => k !== m)
          : [...prev.mods, m],
      }));
    else set((prev) => ({ ...prev, key: prev.key === code ? "" : code }));
  }
  function record(e: KeyboardEvent<HTMLDialogElement>) {
    e.stopPropagation();
    if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
    const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
    if (plain && !e.shiftKey && e.key === "Enter" && e.target === ref.current) {
      e.preventDefault();
      if (!error && !unsupported && !e.repeat) apply(chord);
      return;
    }
    // Keep tab traversal and native button activation working in the dialog.
    if (
      plain &&
      (e.key === "Tab" ||
        e.key === "Escape" ||
        (!e.shiftKey && (e.key === "Enter" || e.key === " ")))
    )
      return;
    e.preventDefault();
    if (
      e.repeat ||
      ["Meta", "Alt", "Shift", "Control", "AltGraph"].includes(e.key)
    )
      return;
    const next = chordFromEvent(e);
    ref.current?.focus();
    if (!isMainKey(next.key)) {
      warn(true);
      return;
    }
    warn(false);
    set(next);
  }

  // One tab stop for the keyboard, with arrows for browsing individual caps.
  function browse(e: KeyboardEvent<HTMLDivElement>) {
    if (
      e.metaKey ||
      e.altKey ||
      e.ctrlKey ||
      e.shiftKey ||
      !e.key.startsWith("Arrow")
    )
      return;
    e.preventDefault();
    e.stopPropagation();
    const dy = Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp");
    const dx = Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft");
    const row = Math.max(0, Math.min(rows.length - 1, cursor[0] + dy));
    const column = Math.max(0, Math.min(rows[row].length - 1, cursor[1] + dx));
    const target = e.currentTarget.children[row].children[column];
    if (target instanceof HTMLButtonElement) target.focus();
  }

  return (
    <dialog
      className="shortcut-picker"
      aria-label={label}
      lang={lang}
      ref={ref}
      onCancel={close}
      onKeyDown={record}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="shortcut-sheet">
        <header>
          <div>
            <small>{label}</small>
            <h2>{actionLabel(t, action)}</h2>
          </div>
          <button
            className="icon"
            onClick={close}
            title={t("Close", "关闭", "關閉")}
          >
            <X />
          </button>
        </header>
        <div className="combo-preview">
          <div aria-live="polite">
            {chord.mods.length || chord.key ? (
              <Keycaps value={value} />
            ) : (
              <span>
                {t("No keys selected", "尚未选择按键", "尚未選擇按鍵")}
              </span>
            )}
          </div>
          <button
            className="icon"
            disabled={!chord.key && !chord.mods.length}
            onClick={() => {
              warn(false);
              set({ mods: [], key: "" });
            }}
            title={t("Clear keys", "清空按键", "清除按鍵")}
          >
            <Delete />
          </button>
        </div>
        <div
          className="virtual-keyboard"
          role="group"
          onKeyDown={browse}
          aria-label={t("Keyboard", "键盘", "鍵盤")}
        >
          {rows.map((row, i) => (
            <div className="keyboard-line" key={i}>
              {row.map((code, col) => {
                const modifier = modifiers.some((m) => m === code);
                const symbol = keyName(code);
                const name = names[code] ?? symbol;
                return (
                  <button
                    type="button"
                    key={col}
                    tabIndex={cursor[0] === i && cursor[1] === col ? 0 : -1}
                    onFocus={() => move([i, col])}
                    data-key={code}
                    aria-label={name}
                    className={modifier ? "modifier" : ""}
                    aria-pressed={
                      modifier
                        ? chord.mods.includes(code as Modifier)
                        : chord.key === code
                    }
                    onClick={() => toggle(code)}
                  >
                    {isMac &&
                      (modifier ||
                        code === "Enter" ||
                        code === "Backspace") && <span>{symbol}</span>}
                    {name}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <p role="status" className={error || unsupported ? "key-warning" : ""}>
          {unsupported
            ? t(
                "This key isn’t available. Choose a key above.",
                "暂不支持此按键，请在上方键盘选择。",
                "暫不支援此按鍵，請在上方鍵盤選擇。",
              )
            : error
              ? message(t, error)
              : mouseOnly
                ? t(
                    "Click the keys above to choose your shortcut.",
                    "请用鼠标在上方键盘选择按键。",
                    "請用滑鼠在上方鍵盤選擇按鍵。",
                  )
                : t(
                    "Click keys or press a combination. Click a selected key to remove it.",
                    "点击按键或直接按下组合键，再次点击可取消选中。",
                    "點按按鍵或直接按下組合鍵，再次點按可取消選取。",
                  )}
        </p>
        <footer>
          <button
            className="restore-shortcut"
            onClick={() => {
              warn(false);
              set(parseShortcut(bindings[action][1]));
            }}
          >
            <RotateCcw size={14} />
            {t("Restore default", "恢复默认", "還原預設")}
          </button>
          <div className="grow" />
          <button className="subtle" onClick={close}>
            {t("Cancel", "取消", "取消")}
          </button>
          <button
            className="primary"
            disabled={!!error || unsupported}
            onClick={() => apply(chord)}
          >
            {t("Use shortcut", "使用此快捷键", "使用此快速鍵")}
          </button>
        </footer>
      </div>
    </dialog>
  );
}

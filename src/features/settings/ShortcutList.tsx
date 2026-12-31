import { RotateCcw } from "lucide-react";
import { useState } from "react";
import { useI18n, type Translator } from "@/lib/i18n";
import {
  actions,
  assigned,
  bindings,
  keyName,
  parseShortcut,
  positions,
  shortcutLabel,
} from "@/lib/shortcuts";
import type { AppSettings, ShortcutAction } from "@/types/clip";
import { modKey } from "@/store/useClipStore";

export function actionLabel(t: Translator, action: ShortcutAction) {
  const number = positions.findIndex((a) => a === action) + 1;
  if (number)
    return t(
      "Paste clip " + number,
      "粘贴第 " + number + " 条记录",
      "貼上第 " + number + " 筆記錄",
    );
  const labels = {
    toggle: t(
      "Toggle CopyEverything",
      "显示或隐藏 CopyEverything",
      "顯示或隱藏 CopyEverything",
    ),
    switchMode: t(
      "Switch Quick Bar / Canvas",
      "切换快捷栏和画布",
      "切換快捷列與畫布",
    ),
    focusSearch: t(
      "Search clipboard history",
      "搜索剪贴板历史",
      "搜尋剪貼簿歷史",
    ),
    preferences: t("Open settings", "打开设置", "開啟設定"),
    help: t("Show shortcuts", "查看快捷键", "查看快速鍵"),
    previous: t("Previous clip", "上一条记录", "上一筆記錄"),
    next: t("Next clip", "下一条记录", "下一筆記錄"),
    paste: t("Paste selected clip", "粘贴选中的记录", "貼上選取的記錄"),
    plainPaste: t("Paste as plain text", "粘贴为纯文本", "貼上為純文字"),
    copy: t("Copy original", "复制原始内容", "複製原始內容"),
    pin: t("Pin or unpin", "置顶或取消置顶", "釘選或取消釘選"),
    delete: t("Delete clip", "删除记录", "刪除記錄"),
    undoDelete: t("Undo last deletion", "撤销上次删除", "復原上次刪除"),
    dismiss: t(
      "Clear filters / hide window",
      "清除筛选或隐藏窗口",
      "清除篩選或隱藏視窗",
    ),
    selectAll: t("Select all cards", "全选卡片", "全選卡片"),
    canvasUndo: t("Undo on canvas", "撤销画布操作", "復原畫布操作"),
    canvasRedo: t("Redo on canvas", "重做画布操作", "重做畫布操作"),
    canvasDelete: t(
      "Remove selected cards",
      "移除选中的卡片",
      "移除選取的卡片",
    ),
    canvasClear: t("Clear selection", "取消选择", "取消選取"),
  } satisfies Record<
    Exclude<ShortcutAction, (typeof positions)[number]>,
    string
  >;
  return labels[action as keyof typeof labels];
}

export function Keycaps({ value }: { value: string }) {
  const chord = parseShortcut(value);
  return (
    <span className="keycaps">
      {[...chord.mods, chord.key].filter(Boolean).map((k) => (
        <kbd key={k}>{keyName(k)}</kbd>
      ))}
    </span>
  );
}

export function ShortcutList({
  form,
  edit,
  restore,
}: {
  form: AppSettings;
  edit: (a: ShortcutAction) => void;
  restore: () => void;
}) {
  const { t } = useI18n();
  const [search, find] = useState("");
  const query = search.trim().toLowerCase();
  const gestures = [
    [
      t("Compare clips", "对比两条记录", "比對兩筆記錄"),
      t("Shift Click", "Shift 单击", "Shift 點按"),
    ],
    [
      t("Pan canvas", "平移画布", "平移畫布"),
      t("Space Drag", "空格 拖动", "空白鍵 拖曳"),
    ],
    [
      t("Zoom at pointer", "以光标为中心缩放", "以游標為中心縮放"),
      modKey + t(" Wheel", " 滚轮", " 滾輪"),
    ],
    [
      t("Select several cards", "选择多张卡片", "選取多張卡片"),
      t("Shift Click", "Shift 单击", "Shift 點按"),
    ],
    [
      t("Temporarily disable snap", "暂时关闭吸附", "暫時關閉吸附"),
      t("Shift Drag", "Shift 拖动", "Shift 拖曳"),
    ],
  ].filter((pair) => pair.join(" ").toLowerCase().includes(query));

  const sections = [
    [
      t("General", "通用", "一般"),
      actions.filter(
        (a) => bindings[a][0] === "global" || bindings[a][0] === "both",
      ),
    ],
    [
      t("Quick Bar", "快捷栏", "快捷列"),
      actions.filter(
        (a) => bindings[a][0] === "quick" && !a.match(/^paste\d$/),
      ),
    ],
    [
      t("Canvas", "画布", "畫布"),
      actions.filter((a) => bindings[a][0] === "canvas"),
    ],
    [t("Paste by position", "按序号粘贴", "依序號貼上"), positions],
  ] as const;
  const visible = sections
    .map(([name, items]) => ({
      name,
      items: items.filter((a) =>
        [actionLabel(t, a), assigned(form, a), shortcutLabel(form, a)]
          .join(" ")
          .toLowerCase()
          .includes(query),
      ),
    }))
    .filter((section) => section.items.length);
  return (
    <>
      <div className="shortcut-tools">
        <input
          type="search"
          placeholder={t("Find a shortcut…", "查找快捷键…", "搜尋快速鍵…")}
          value={search}
          onChange={(e) => find(e.target.value)}
        />
        <button
          className="subtle"
          onClick={restore}
          disabled={!actions.some((a) => assigned(form, a) !== bindings[a][1])}
        >
          <RotateCcw size={14} />
          {t("Reset all", "全部恢复默认", "全部還原預設")}
        </button>
      </div>
      <small className="pref-hint">
        {t(
          "Click an action to change its keys. Save changes to apply.",
          "点击操作即可改键，保存更改后生效。",
          "點按動作即可更改快速鍵，儲存變更後生效。",
        )}
      </small>
      {visible.map(({ name, items }) => (
        <section className="key-section" key={name}>
          <h3>{name}</h3>
          {items.map((a) => (
            <button
              key={a}
              aria-haspopup="dialog"
              className="key-row"
              data-action={a}
              aria-label={actionLabel(t, a)}
              aria-description={shortcutLabel(form, a)}
              onClick={() => edit(a)}
            >
              {actionLabel(t, a)}
              <Keycaps value={assigned(form, a)} />
            </button>
          ))}
        </section>
      ))}
      {!!gestures.length && (
        <section className="key-section">
          <h3>{t("Mouse gestures", "鼠标手势", "滑鼠手勢")}</h3>
          {gestures.map(([label, keys]) => (
            <div key={label} className="key-row">
              {label}
              <kbd>{keys}</kbd>
            </div>
          ))}
        </section>
      )}
      {!gestures.length && !visible.length && (
        <p className="pref-hint">
          {t(
            "No matching shortcuts.",
            "没有匹配的快捷键。",
            "找不到符合的快速鍵。",
          )}
        </p>
      )}
    </>
  );
}

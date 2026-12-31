import type { Translator } from "./i18n";

// IPC and browser bridge results share these messages. Keep native diagnostic
// details intact for unrecognized failures. Never translate a clip's contents.
const messages = new Map<string, readonly [string, string]>([
  [
    "Copied to clipboard · Auto-paste is available on desktop",
    ["已复制到剪贴板，桌面版可自动粘贴", "已複製到剪貼簿，桌面版可自動貼上"],
  ],
  [
    "Copied! Grant Accessibility permission for 1-click auto-paste.",
    [
      "已复制到剪贴板。请在系统设置中授予「辅助功能」权限，以便自动粘贴。",
      "已複製到剪貼簿。請在系統設定中允許「輔助使用」權限，以便自動貼上。",
    ],
  ],
  [
    "Copied. Open CopyEverything with the global shortcut to paste back.",
    [
      "已复制。使用全局快捷键打开 CopyEverything 即可粘贴回原窗口。",
      "已複製。使用全域快速鍵開啟 CopyEverything 即可貼回原視窗。",
    ],
  ],
  [
    "Copied. Could not restore focus or send the paste shortcut.",
    [
      "已复制。无法返回原窗口或发送粘贴快捷键，请手动粘贴。",
      "已複製。無法返回原視窗或送出貼上快速鍵，請手動貼上。",
    ],
  ],
  [
    "Cannot read the macOS screenshot destination.",
    ["无法读取 macOS 截图保存位置。", "無法讀取 macOS 截圖儲存位置。"],
  ],
  [
    "Cannot change the macOS screenshot destination.",
    [
      "无法更改 macOS 截图保存位置。请按 ⌘⇧5，在「选项」中选择保存位置。",
      "無法變更 macOS 截圖儲存位置。請按 ⌘⇧5，在「選項」中選擇儲存位置。",
    ],
  ],
  ["Pasted", ["已粘贴", "已貼上"]],
  ["Clip deleted", ["记录已删除", "已刪除記錄"]],
  [
    "Added to browser history",
    ["已添加到浏览器本地历史记录", "已加入瀏覽器本機歷史記錄"],
  ],
  [
    "Browser storage full. Changes will only last this session.",
    [
      "浏览器存储已满，更改仅在本次会话中有效。",
      "瀏覽器儲存空間已滿，變更僅在本次工作階段有效。",
    ],
  ],
  [
    "Could not save the clipboard. Check free disk space.",
    [
      "无法保存剪贴内容，请检查磁盘剩余空间。",
      "無法儲存剪貼簿內容，請檢查磁碟剩餘空間。",
    ],
  ],
  [
    "Clipboard access unavailable. Use localhost or the desktop app.",
    [
      "无法访问剪贴板，请使用 localhost 或桌面版。",
      "無法存取剪貼簿，請使用 localhost 或桌面版。",
    ],
  ],
  [
    "Global shortcut unavailable. Choose another in Settings.",
    [
      "全局快捷键不可用，请在设置中重新选择。",
      "全域快速鍵無法使用，請在設定中重新選擇。",
    ],
  ],
  [
    "Check the history and expiry limits.",
    ["请检查历史记录上限和过期时间。", "請檢查歷史記錄上限和到期時間。"],
  ],
  ["Invalid global shortcut", ["全局快捷键无效", "全域快速鍵無效"]],
  [
    "Choose at least one modifier.",
    ["请选择至少一个修饰键。", "請選擇至少一個輔助鍵。"],
  ],
  [
    "Images have no plain text representation.",
    ["图片无法作为纯文本粘贴。", "圖片無法以純文字貼上。"],
  ],
  ["File path is not absolute", ["请使用绝对路径", "請使用絕對路徑"]],
  ["Window unavailable", ["窗口不可用", "視窗無法使用"]],
  ["Missing image", ["未找到图片", "找不到圖片"]],
  ["Image not available", ["图片不可用", "圖片無法使用"]],
  ["Image unavailable", ["图片不可用", "圖片無法使用"]],
  ["Invalid local image", ["本地图片无效", "本機圖片無效"]],
  ["Could not render image", ["无法渲染图片", "無法繪製圖片"]],
  ["Invalid PNG", ["PNG 图片无效", "PNG 圖片無效"]],
  ["Expected a PNG", ["请使用 PNG 图片", "請使用 PNG 圖片"]],
  [
    "Missing or unexpected image data",
    ["图片数据缺失或异常", "圖片資料遺失或異常"],
  ],
  [
    "Invalid image hash or PNG data",
    ["图片校验失败或 PNG 数据无效", "圖片驗證失敗或 PNG 資料無效"],
  ],
  ["Unsupported export", ["不支持该导出格式", "不支援此匯出格式"]],
  ["Keep at least one board", ["请至少保留一个画布", "請至少保留一個畫布"]],
  ["Invalid canvas node or board", ["卡片或画布无效", "卡片或畫布無效"]],
  ["Invalid edge board", ["连线所属画布无效", "連線所屬畫布無效"]],
  ["Clip expired", ["记录已过期", "記錄已過期"]],
  [
    "This clip was deleted or expired.",
    ["这条记录已删除或已过期。", "此筆記錄已刪除或已過期。"],
  ],
  [
    "Cannot encode the clipboard item",
    ["无法编码剪贴内容", "無法編碼剪貼簿內容"],
  ],
  ["Pasteboard busy", ["剪贴板正忙，请重试", "剪貼簿忙碌中，請再試一次"]],
]);
const conflict = "Shortcut unavailable. Try another combination.";
export function localizedMessage(value: unknown, t: Translator) {
  const message = (
    value instanceof Error ? value.message : String(value)
  ).replace(/^Error: /, "");
  if (message.startsWith(conflict))
    return (
      t(
        conflict,
        "快捷键不可用，请换一组按键。",
        "快速鍵無法使用，請換一組按鍵。",
      ) + message.slice(conflict.length)
    );
  const translation = messages.get(message);
  return translation ? t(message, ...translation) : message;
}

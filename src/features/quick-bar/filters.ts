import { categoryLabel, type Translator } from "@/lib/i18n";
import type { ClipItem, SearchFilter } from "@/types/clip";

export const tabs = [
  "All",
  "Pinned",
  "Text",
  "Images",
  "Code",
  "Colors",
  "Links",
] as const;
export const otherTabs = [
  "Files",
  "Rich text",
  "JSON",
  "Time",
  "Cron",
  "JWT",
  "Math",
  "Base64",
] as const;
export type Tab = (typeof tabs)[number] | (typeof otherTabs)[number];
export function tabLabel(key: Tab, t: Translator) {
  switch (key) {
    case "All":
      return t(key, "全部", "全部");
    case "Pinned":
      return t(key, "置顶", "釘選");
    case "Text":
      return categoryLabel("plain", t);
    case "Images":
      return t(key, "图片", "圖片");
    case "Code":
      return categoryLabel("code", t);
    case "Colors":
      return t(key, "颜色", "顏色");
    case "Links":
      return t(key, "链接", "連結");
    case "Files":
      return t(key, "文件", "檔案");
    case "Rich text":
      return t(key, "富文本", "格式化文字");
    case "Time":
      return categoryLabel("timestamp", t);
    case "Math":
      return categoryLabel("math", t);
    default:
      return key;
  }
}
function filters(tab: Tab): Partial<SearchFilter> {
  switch (tab) {
    case "Pinned":
      return { pinnedOnly: true };
    case "Text":
      return { group: "text" };
    case "Images":
      return { group: "images" };
    case "Files":
      return { kind: "file" };
    case "Rich text":
      return { kind: "html" };
    case "Colors":
      return { detectedType: "color" };
    case "Links":
      return { detectedType: "url" };
    case "Time":
      return { detectedType: "timestamp" };
    case "Code":
      return { group: "code" };
    case "All":
      return {};
    default:
      return { detectedType: tab.toLowerCase() as ClipItem["detectedType"] };
  }
}

// Match predicates are sent together so both runtimes rank and paginate the
// same set, including rich text and JSON in more than one category.
export function historyFilter(
  tab: Tab,
  query: string,
  source: string,
  page: number,
): SearchFilter {
  return { query, sourceApp: source || null, limit: page + 1, ...filters(tab) };
}

export function filterHint(tab: Tab, t: Translator): string {
  switch (tab) {
    case "All":
      return t(
        "All types matching the search and source",
        "所有符合搜索和来源条件的类型",
        "所有符合搜尋與來源條件的類型",
      );
    case "Pinned":
      return t(
        "Clips you pinned to history",
        "已置顶的剪贴记录",
        "已釘選的剪貼記錄",
      );
    case "Text":
      return t(
        "Plain and rich text, including links, code and JSON",
        "纯文本和富文本，包括链接、代码和 JSON",
        "純文字和格式化文字，包含連結、程式碼和 JSON",
      );
    case "Images":
      return t(
        "Screenshots, copied images and local image files",
        "截图、直接复制的图片和本地图片文件",
        "螢幕截圖、直接複製的圖片和本機圖片檔案",
      );
    case "Code":
      return t(
        "Code snippets and JSON objects or arrays",
        "代码片段、JSON 对象和数组",
        "程式碼片段、JSON 物件和陣列",
      );
    case "Colors":
      return t(
        "HEX, RGB, HSL and OKLCH colors",
        "HEX、RGB、HSL 和 OKLCH 色值",
        "HEX、RGB、HSL 和 OKLCH 色彩值",
      );
    case "Links":
      return t(
        "HTTP and HTTPS links",
        "HTTP 和 HTTPS 链接",
        "HTTP 和 HTTPS 連結",
      );
    case "Files":
      return t(
        "Files copied from a file manager, including images",
        "从文件管理器复制的文件，包括图片文件",
        "從檔案管理員複製的檔案，包含圖片檔案",
      );
    case "Rich text":
      return t(
        "Text copied with HTML formatting",
        "带 HTML 格式的文本",
        "含 HTML 格式的文字",
      );
    case "JSON":
      return t("JSON objects and arrays", "JSON 对象和数组", "JSON 物件和陣列");
    case "Time":
      return t(
        "Unix timestamps and ISO dates",
        "Unix 时间戳和 ISO 日期时间",
        "Unix 時間戳記和 ISO 日期時間",
      );
    case "Cron":
      return t(
        "Five-field Cron schedules",
        "五段式 Cron 表达式",
        "五欄式 Cron 運算式",
      );
    case "JWT":
      return t(
        "JSON Web Tokens",
        "JSON Web 令牌（JWT）",
        "JSON Web 權杖（JWT）",
      );
    case "Math":
      return t(
        "Arithmetic and unit conversions",
        "算术表达式和单位换算",
        "算術運算式和單位換算",
      );
    case "Base64":
      return t("Base64-encoded text", "Base64 编码的文本", "Base64 編碼的文字");
  }
}

export function emptyHistory(
  tab: Tab,
  query: string,
  source: string,
  paused: boolean,
  t: Translator,
) {
  const search = Boolean(query.trim());
  const filtered = search || !!source || tab !== "All";
  const none = t("No matching clips", "没有匹配的记录", "找不到符合的記錄");
  if (search || source) {
    const detail =
      search && source
        ? t(
            "Try another search or switch to All sources.",
            "请更换关键词，或将来源切换为“全部来源”。",
            "請更換關鍵字，或將來源切換為「所有來源」。",
          )
        : search
          ? t(
              "Try a different search term.",
              "请尝试其他关键词。",
              "請嘗試其他關鍵字。",
            )
          : t(
              "Switch to All sources to include other apps.",
              "切换到“全部来源”以查看其他应用的记录。",
              "切換為「所有來源」即可查看其他應用程式的記錄。",
            );
    return { filtered, heading: none, detail };
  }
  if (paused && tab !== "Pinned")
    return {
      filtered,
      heading: t("Recording paused", "已暂停记录", "已暫停記錄"),
      detail: t(
        "Resume recording to capture clips.",
        "恢复记录后，新的剪贴板内容会显示在这里。",
        "恢復記錄後，新的剪貼簿內容會顯示在這裡。",
      ),
    };
  switch (tab) {
    case "All":
      return {
        filtered,
        heading: t("Your history is empty", "暂无历史记录", "尚無歷史記錄"),
        detail: t(
          "Copy text, a file or an image to begin.",
          "复制文本、文件或图片即可开始。",
          "複製文字、檔案或圖片即可開始。",
        ),
      };
    case "Pinned":
      return {
        filtered,
        heading: t("No pinned clips yet", "暂无置顶记录", "尚無釘選記錄"),
        detail: t(
          "Pin a clip to keep it here.",
          "点击记录旁的图钉即可置顶。",
          "點按記錄旁的圖釘即可釘選。",
        ),
      };
    case "Text":
      return {
        filtered,
        heading: t("No text clips yet", "暂无文本记录", "尚無文字記錄"),
        detail: t(
          "Copy text from a document, browser or editor.",
          "试着从文档、浏览器或编辑器复制一段文本。",
          "試著從文件、瀏覽器或編輯器複製一段文字。",
        ),
      };
    case "Images":
      return {
        filtered,
        heading: t("No images yet", "暂无图片", "尚無圖片"),
        detail: t(
          "Copy a screenshot, an image or a local image file.",
          "复制截图、图片或本地图片文件后即可在此查看。",
          "複製螢幕截圖、圖片或本機圖片檔案後，即可在這裡查看。",
        ),
      };
    case "Code":
      return {
        filtered,
        heading: t(
          "No code or JSON yet",
          "暂无代码或 JSON",
          "尚無程式碼或 JSON",
        ),
        detail: t(
          "Copy a code snippet, a JSON object or an array.",
          "复制代码片段、JSON 对象或数组后即可在此查看。",
          "複製程式碼片段、JSON 物件或陣列後，即可在這裡查看。",
        ),
      };
    case "Colors":
      return {
        filtered,
        heading: t("No colors yet", "暂无颜色记录", "尚無顏色記錄"),
        detail: t(
          "Copy a color value such as #6366F1 or rgb(99, 102, 241).",
          "复制色值即可在此查看，例如 #6366F1 或 rgb(99, 102, 241)。",
          "複製色彩值即可在這裡查看，例如 #6366F1 或 rgb(99, 102, 241)。",
        ),
      };
    case "Links":
      return {
        filtered,
        heading: t("No links yet", "暂无链接", "尚無連結"),
        detail: t(
          "Copy a complete link starting with http:// or https://.",
          "复制以 http:// 或 https:// 开头的完整链接。",
          "複製以 http:// 或 https:// 開頭的完整連結。",
        ),
      };
    default:
      return { filtered, heading: none, detail: filterHint(tab, t) };
  }
}

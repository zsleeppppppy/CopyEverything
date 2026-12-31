import { translator, type Translator } from "@/lib/i18n";
import { cardLabel } from "./labels";
import type { CanvasNode, ClipItem } from "@/types/clip";
import { spatialOrder } from "./math";

export type ExportCard = {
  title: string;
  kind: ClipItem["detectedType"] | "file" | "image" | "group" | "note";
  text: string;
  color?: string;
  image?: string;
};

type ImageUrl = (item: ClipItem) => Promise<string>;

export async function collectCards(
  nodes: CanvasNode[],
  clips: Map<string, ClipItem>,
  imageUrl: ImageUrl,
  t: Translator = translator("en"),
): Promise<ExportCard[]> {
  const cards: ExportCard[] = [];
  for (const node of spatialOrder(nodes)) {
    if (node.nodeType !== "clip") {
      cards.push({
        title: node.title ?? cardLabel(node.nodeType, t),
        kind: node.nodeType,
        text: node.noteContent ?? "",
        color: node.color ?? undefined,
      });
      continue;
    }
    const item = node.clipId && clips.get(node.clipId);
    if (!item || (item.expiresAt !== null && item.expiresAt <= Date.now())) {
      throw new Error(
        t(
          "A selected clip is no longer available.",
          "选中的记录已失效。",
          "選取的記錄已失效。",
        ),
      );
    }
    if (item.isSensitive)
      throw new Error(
        t(
          "Deselect protected clips before exporting.",
          "请先取消选中受保护的记录再导出。",
          "匯出前請先取消選取受保護的記錄。",
        ),
      );
    const kind =
      item.kind === "image" || item.kind === "file"
        ? item.kind
        : item.detectedType;
    const card: ExportCard = {
      kind,
      title: item.sourceApp || t("Clipboard", "剪贴板", "剪貼簿"),
      text: item.textContent,
    };
    if (kind === "image") {
      card.image = await imageUrl(item);
      if (
        !/^data:image\/(?:png|webp|jpeg|svg\+xml);base64,[a-z\d+/=]+$/i.test(
          card.image,
        )
      ) {
        throw new Error(
          t(
            "The selected image could not be loaded locally.",
            "无法从本机读取所选图片。",
            "無法從本機讀取選取的圖片。",
          ),
        );
      }
    }
    if (kind === "color") card.color = item.textContent.trim();
    if (kind === "json" && item.textContent.length <= 512 * 1024) {
      try {
        card.text = JSON.stringify(JSON.parse(item.textContent), null, 2);
      } catch {
        /* Leave the original text intact for malformed JSON. */
      }
    }
    cards.push(card);
  }
  return cards;
}

function fenced(value: string, lang = "") {
  let length = 3;
  for (const match of value.matchAll(/`+/g))
    length = Math.max(length, match[0].length + 1);
  const fence = "`".repeat(length);
  return `${fence}${lang}\n${value}\n${fence}`;
}

export function markdown(
  cards: ExportCard[],
  t: Translator = translator("en"),
): string {
  return cards
    .map(({ kind, title, text, image }) => {
      switch (kind) {
        case "image":
          return `![${t("Clipboard image", "剪贴板图片", "剪貼簿圖片")}](${image})`;
        case "group":
          return `## ${title}`;
        case "note":
          return [
            `### ${title}`,
            text
              .split("\n")
              .map((line) => "> " + line)
              .join("\n"),
          ].join("\n\n");
        case "url":
          return (
            "<" +
            text.trim().replaceAll(">", "%3E").replaceAll("<", "%3C") +
            ">"
          );
        case "code":
        case "json":
        case "file":
          return fenced(text, kind === "json" ? "json" : "");
        case "color":
          return (
            "**" + t("Color", "颜色", "顏色") + "** · `" + text.trim() + "`"
          );
        default:
          return text;
      }
    })
    .join("\n\n");
}

const width = 720;
const margin = 28;
const cardWidth = width - 2 * margin;
const contentWidth = cardWidth - 48;
const lineHeight = 23;
const maxHeight = 16000;
type Context = CanvasRenderingContext2D;
const sans = '"Inter Variable", -apple-system, "Segoe UI", sans-serif';
const mono = "ui-monospace, Menlo, Consolas, monospace";

function wrappedLines(ctx: Context, text: string, t: Translator) {
  if (text.length > 90000)
    throw new Error(
      t(
        "This text is too long for PNG. Use Markdown instead.",
        "文本过长，无法生成 PNG。请改用 Markdown。",
        "文字過長，無法產生 PNG。請改用 Markdown。",
      ),
    );
  const lines: string[] = [];
  for (const paragraph of text.replace(/\r\n?/g, "\n").split("\n")) {
    let line = "";
    for (const word of paragraph.split(/(\s+)/u)) {
      if (ctx.measureText(line + word).width <= contentWidth) {
        line += word;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      // URLs, unbroken identifiers and CJK text may exceed one line on their own.
      for (const char of word) {
        if (ctx.measureText(line + char).width > contentWidth) {
          lines.push(line);
          line = "";
        }
        line += char;
      }
    }
    lines.push(line);
  }
  return lines;
}

function rounded(
  ctx: Context,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  fill: string,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
}

export function pngScale(height: number, t: Translator = translator("en")) {
  if (!Number.isFinite(height) || height < 1 || height > maxHeight) {
    throw new Error(
      t(
        "Select fewer cards for one PNG.",
        "图片过长，请减少所选卡片数量。",
        "圖片過長，請減少選取的卡片數量。",
      ),
    );
  }
  return Math.min(
    2,
    maxHeight / height,
    Math.sqrt(14_000_000 / (width * height)),
  );
}

export async function stitchedPng(
  cards: ExportCard[],
  dark: boolean,
  t: Translator = translator("en"),
) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx)
    throw new Error(
      t(
        "Canvas rendering unavailable.",
        "当前环境无法绘制图片。",
        "目前的環境無法繪製圖片。",
      ),
    );
  const colors = dark
    ? {
        bg: "#111116",
        card: "#202027",
        text: "#f3f3fa",
        sub: "#acaebd",
        accent: "#aaa8ff",
      }
    : {
        bg: "#f0f1f6",
        card: "#ffffff",
        text: "#21222a",
        sub: "#63677a",
        accent: "#5149bb",
      };
  const blocks = [];
  let height = margin;
  for (const card of cards) {
    const font =
      "16px " + (["json", "code", "file"].includes(card.kind) ? mono : sans);
    ctx.font = font;
    const lines = card.image ? [] : wrappedLines(ctx, card.text, t);
    let image: HTMLImageElement | undefined;
    let media = card.kind === "color" ? 128 : 0;
    if (card.image) {
      image = new Image();
      image.src = card.image;
      try {
        await image.decode();
      } catch {
        throw new Error(
          t(
            "The selected image could not be loaded locally.",
            "无法从本机读取所选图片。",
            "無法從本機讀取選取的圖片。",
          ),
        );
      }
      media =
        Math.round(image.height * Math.min(1, contentWidth / image.width)) + 14;
    }
    const boxHeight =
      58 + lines.length * lineHeight + media + (lines.length ? 20 : 6);
    blocks.push({ card, image, font, lines, media, y: height, boxHeight });
    height += boxHeight + 16;
    if (height > maxHeight)
      throw new Error(
        t(
          "Select fewer cards for one PNG.",
          "图片过长，请减少所选卡片数量。",
          "圖片過長，請減少選取的卡片數量。",
        ),
      );
  }
  height += margin - 16;
  const scale = pngScale(height, t);
  canvas.width = Math.floor(width * scale);
  canvas.height = Math.floor(height * scale);
  ctx.scale(scale, scale);
  ctx.fillStyle = colors.bg;
  ctx.fillRect(0, 0, width, height);
  const x = margin + 24;
  ctx.textBaseline = "top";
  for (const { card, image, font, lines, media, y, boxHeight } of blocks) {
    rounded(ctx, margin, y, cardWidth, boxHeight, 17, colors.card);
    rounded(
      ctx,
      x,
      y + 23,
      9,
      9,
      4,
      card.kind === "color" ? colors.accent : card.color || colors.accent,
    );
    ctx.font = "600 14px " + sans;
    ctx.fillStyle = colors.text;
    ctx.fillText(card.title, x + 18, y + 20, contentWidth - 140);
    ctx.font = "600 12px " + mono;
    ctx.textAlign = "right";
    ctx.fillStyle = colors.sub;
    ctx.fillText(cardLabel(card.kind, t).toUpperCase(), width - x, y + 21);
    ctx.textAlign = "left";
    if (image) {
      const w = Math.min(image.width, contentWidth);
      ctx.drawImage(image, x, y + 54, w, media - 14);
    } else if (card.kind === "color" && card.color) {
      rounded(ctx, x, y + 54, contentWidth, 108, 11, card.color);
    }
    ctx.font = font;
    ctx.fillStyle = colors.text;
    lines.forEach((line, index) =>
      ctx.fillText(line, x, y + 56 + media + index * lineHeight),
    );
  }
  const data = canvas.toDataURL("image/png");
  canvas.width = canvas.height = 0;
  if (!data.startsWith("data:image/png;base64,"))
    throw new Error(
      t(
        "Could not encode image. Try fewer cards.",
        "图片编码失败，请减少所选卡片数量。",
        "圖片編碼失敗，請減少選取的卡片數量。",
      ),
    );
  return data;
}

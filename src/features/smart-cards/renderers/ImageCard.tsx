import { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  File,
  FileImage,
  ImageOff,
  RotateCw,
  SquarePen,
} from "lucide-react";
import { clipBridge } from "@/lib/bridge";
import { useI18n } from "@/lib/i18n";
import { imageFiles } from "@/lib/imageFiles";
import type { CardProps } from "@/types/actions";
import { actionError } from "./labels";

type ImageProps = CardProps & {
  fileIndex?: number;
  filename?: string;
  retry?: () => void;
};

/** Normalize JPEG, GIF, WebP and other local sources for the PNG clipboard API. */
async function asPng(src: string) {
  if (!src.startsWith("data:image/")) throw Error("Invalid local image");
  const image = new Image();
  image.src = src;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Could not render image");
  ctx.drawImage(image, 0, 0);
  const png = canvas.toDataURL("image/png");
  if (!png.startsWith("data:image/png;base64,"))
    throw Error("Could not render image");
  return png;
}

export function ImageCard({
  item,
  compact,
  onEdit,
  notify,
  fileIndex,
  filename,
  retry,
}: ImageProps) {
  const { t } = useI18n();
  const [src, setSrc] = useState("");
  const [error, setError] = useState(false);
  const [dimensions, setDimensions] = useState("");
  const [copying, setCopying] = useState(false);
  const fromFile = fileIndex !== undefined;
  useEffect(() => {
    let active = true;
    clipBridge
      .imageUrl(item, Boolean(compact), fileIndex)
      .then((url) => {
        if (!active) return;
        if (url.startsWith("data:image/")) setSrc(url);
        else setError(true);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [item.id, compact, fileIndex]);
  async function copyImage() {
    try {
      setCopying(true);
      // A compact canvas card displays a thumbnail. Always copy the original pixels.
      const full = compact
        ? await clipBridge.imageUrl(item, false, fileIndex)
        : src;
      const png = full.startsWith("data:image/png;base64,")
        ? full
        : await asPng(full);
      await clipBridge.copyImage(png);
      notify(
        t(
          "Image copied to clipboard",
          "图片已复制到剪贴板",
          "圖片已複製到剪貼簿",
        ),
      );
    } catch (e) {
      notify(actionError(e, t));
    } finally {
      setCopying(false);
    }
  }
  const edit = () => (fromFile ? onEdit(item, fileIndex) : onEdit(item));
  if (error)
    return retry ? (
      <div className="sc-missing" role="status">
        <ImageOff size={22} />
        <strong>
          {t("Image file unavailable", "图片文件不可用", "圖片檔案無法使用")}
        </strong>
        <span>
          {t(
            "The file may have moved, or this image format cannot be read.",
            "文件可能已移动，或图片格式无法读取。",
            "檔案可能已移動，或圖片格式無法讀取。",
          )}
        </span>
        <button className="sc-button" onClick={retry}>
          <RotateCw size={13} />
          {t("Retry", "重试", "重試")}
        </button>
      </div>
    ) : (
      <p className="sc-warn">
        {t("Image file unavailable", "图片文件不可用", "圖片檔案無法使用")}
      </p>
    );
  return (
    <>
      {src ? (
        <button
          className={"sc-image" + (fromFile ? " sc-file-image" : "")}
          title={t("Open image editor", "打开图片编辑器", "開啟圖片編輯器")}
          onClick={edit}
        >
          <img
            draggable={false}
            src={src}
            alt={
              filename ??
              t("Clipboard preview", "剪贴板图片预览", "剪貼簿圖片預覽")
            }
            onError={() => setError(true)}
            onLoad={(e) =>
              setDimensions(
                e.currentTarget.naturalWidth +
                  " × " +
                  e.currentTarget.naturalHeight +
                  " px",
              )
            }
          />
        </button>
      ) : (
        <p className="sc-muted">
          {t("Reading image…", "正在读取图片…", "正在讀取圖片…")}
        </p>
      )}
      {(!compact || fromFile) && src && (
        <div className="sc-spread">
          {!compact && <span className="sc-muted">{dimensions}</span>}
          <div className="sc-actions">
            {fromFile && (
              <button
                className="sc-button"
                onClick={() => void copyImage()}
                disabled={copying || !dimensions}
              >
                <Copy size={14} />
                {t("Copy image", "复制图片", "複製圖片")}
              </button>
            )}
            <button className="sc-button" onClick={edit}>
              <SquarePen size={14} />
              {t("Edit image", "编辑图片", "編輯圖片")}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function FileCard(props: CardProps) {
  const { item } = props;
  const { t } = useI18n();
  const images = imageFiles(item);
  const [selected, setSelected] = useState(0);
  const [attempt, retry] = useState(0);
  const index = selected < images.length ? selected : 0;
  const path = images[index];
  const filename = path?.split(/[\\/]/).pop();
  const paths = Array.isArray(item.previewMeta.files)
    ? item.previewMeta.files.filter((p) => typeof p === "string").join("\n")
    : "";
  const prev = t("Previous image", "上一张图片", "上一張圖片");
  const next = t("Next image", "下一张图片", "下一張圖片");
  function change(offset: number) {
    setSelected((index + offset + images.length) % images.length);
  }
  return (
    <>
      {path ? (
        <>
          <div className="sc-file-heading">
            <FileImage size={16} />
            <strong title={path} aria-live="polite">
              {filename}
            </strong>
            {images.length > 1 && (
              <div className="sc-pager">
                <button
                  className="sc-button"
                  title={prev}
                  aria-label={prev}
                  onClick={() => change(-1)}
                >
                  <ChevronLeft size={14} />
                </button>
                <span>
                  {index + 1} / {images.length}
                </span>
                <button
                  className="sc-button"
                  title={next}
                  aria-label={next}
                  onClick={() => change(1)}
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            )}
          </div>
          <ImageCard
            {...props}
            key={item.lastUsedAt + ":" + index + ":" + path + ":" + attempt}
            filename={filename}
            fileIndex={index}
            retry={() => retry((n) => n + 1)}
          />
        </>
      ) : (
        <File size={24} />
      )}
      <pre
        className="sc-pre sc-file-paths"
        aria-label={t("File paths", "文件路径", "檔案路徑")}
      >
        {paths || item.textContent}
      </pre>
    </>
  );
}

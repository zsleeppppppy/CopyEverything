import { actionError } from "../renderers/labels";
import { useI18n } from "@/lib/i18n";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import {
  Brush,
  Copy,
  Crop,
  Grid2X2,
  MoveUpRight,
  Pipette,
  Plus,
  Redo2,
  Square,
  Undo2,
} from "lucide-react";
import type { ClipItem, Notify } from "@/types/clip";
import { clipBridge } from "@/lib/bridge";
import { Dialog } from "./Dialog";
import {
  applyEdit,
  bounds,
  toPixel,
  sample,
  stroke,
  type Edit,
  type Point,
  type Tool,
} from "./editor";

const tools = {
  Pick: Pipette,
  Mosaic: Grid2X2,
  Brush,
  Box: Square,
  Arrow: MoveUpRight,
  Crop,
};
type Drag = { start: Point; end: Point; w: number; h: number };
type Props = {
  item: ClipItem;
  notify: Notify;
  onClose: () => void;
  fileIndex?: number;
};
export function ImageEditorModal(props: Props) {
  // Never replay an earlier file's edits on another file from the same clipboard entry.
  return (
    <Editor key={props.item.id + ":" + (props.fileIndex ?? 0)} {...props} />
  );
}
function Editor({ item, notify, onClose, fileIndex = 0 }: Props) {
  const { t } = useI18n();
  const labels = {
    Pick: t("Pick", "取色", "取色"),
    Mosaic: t("Mosaic", "马赛克", "馬賽克"),
    Brush: t("Brush", "画笔", "筆刷"),
    Box: t("Box", "高亮框", "標示框"),
    Arrow: t("Arrow", "箭头", "箭頭"),
    Crop: t("Crop", "裁剪", "裁切"),
  };
  const hints = {
    Pick: t(
      "Hover to inspect a pixel. Click to copy HEX.",
      "悬停查看像素颜色，点击复制 HEX 色值。",
      "移動游標查看像素顏色，按一下即可複製 HEX 色碼。",
    ),
    Mosaic: t(
      "Drag over the area to pixelate. Mosaic can leave details visible.",
      "拖出矩形添加马赛克。部分细节仍可能可见。",
      "拖曳矩形加上馬賽克。部分細節仍可能看得見。",
    ),
    Brush: t(
      "Drag a pixel brush over details.",
      "拖动画笔涂抹马赛克。",
      "拖曳筆刷塗上馬賽克。",
    ),
    Box: t("Drag to outline an area.", "拖动绘制高亮框。", "拖曳繪製標示框。"),
    Arrow: t(
      "Drag from the tail toward the target.",
      "从起点向目标拖动，绘制箭头。",
      "從起點向目標拖曳，繪製箭頭。",
    ),
    Crop: t(
      "Drag to crop. Release to apply.",
      "拖动选取区域，松开即可裁剪。",
      "拖曳選取範圍，放開即可裁切。",
    ),
  };
  const canvas = useRef<HTMLCanvasElement>(null);
  const loupe = useRef<HTMLCanvasElement>(null);
  const source = useRef<HTMLImageElement | null>(null);
  const gesture = useRef<Edit | null>(null);
  const [tool, setTool] = useState<Tool>("Pick");
  const [block, setBlock] = useState(14);
  const [color, setColor] = useState("#ff4059");
  const [picked, setPicked] = useState("#000000");
  const [hover, setHover] = useState<Point | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [edits, setEdits] = useState<Edit[]>([]);
  const [step, setStep] = useState(0);
  const [size, setSize] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const ctx = () =>
    canvas.current!.getContext("2d", { willReadFrequently: true })!;
  function dimensions() {
    setSize(canvas.current!.width + " × " + canvas.current!.height);
  }
  function redraw(n: number) {
    const img = source.current!;
    const layer = canvas.current!;
    layer.width = img.naturalWidth;
    layer.height = img.naturalHeight;
    const context = ctx();
    context.drawImage(img, 0, 0);
    for (const edit of edits.slice(0, n)) applyEdit(context, edit);
    dimensions();
  }
  useEffect(() => {
    let active = true;
    async function load() {
      const image = new Image();
      image.src = await clipBridge.imageUrl(item, false, fileIndex);
      await image.decode();
      if (!active) return;
      source.current = image;
      redraw(0);
      ctx().getImageData(0, 0, 1, 1);
    }
    void load().catch(() => {
      if (active) {
        setError(true);
        setMessage(
          t(
            "Could not open this image",
            "无法打开这张图片",
            "無法開啟這張圖片",
          ),
        );
      }
    });
    return () => {
      active = false;
    };
  }, [item.id, fileIndex]);
  function go(n: number) {
    if (gesture.current || busy || !size || n < 0 || n > edits.length) return;
    setMessage("");
    redraw(n);
    setStep(n);
  }
  function point(e: PointerEvent<HTMLCanvasElement>) {
    const el = e.currentTarget;
    return toPixel(el.getBoundingClientRect(), el.width, el.height, {
      x: e.clientX,
      y: e.clientY,
    });
  }
  function inspect(e: PointerEvent<HTMLCanvasElement>, p: Point) {
    const { x, y } = p;
    const preview = loupe.current!.getContext("2d")!;
    preview.clearRect(0, 0, 99, 99);
    preview.imageSmoothingEnabled = false;
    preview.drawImage(canvas.current!, x - 4, y - 4, 9, 9, 0, 0, 99, 99);
    const area = e.currentTarget.parentElement!.getBoundingClientRect();
    const left = e.clientX - area.left,
      top = e.clientY - area.top;
    setHover({
      x: left + (left > area.width - 140 ? -130 : 16),
      y: Math.max(0, Math.min(top - 55, area.height - 143)),
    });
    const hex = sample(ctx(), p);
    setPicked(hex);
    return hex;
  }
  function down(e: PointerEvent<HTMLCanvasElement>) {
    if (e.button !== 0 || !e.isPrimary || busy || !size) return;
    setMessage("");
    const p = point(e);
    if (tool === "Pick") {
      const hex = inspect(e, p);
      void clipBridge
        .copyText(hex)
        .then(() =>
          setMessage(t(hex + " copied", "已复制 " + hex, "已複製 " + hex)),
        )
        .catch((e: unknown) => setMessage(actionError(e, t)));
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = { tool, points: [p], color, block };
    if (tool === "Brush") stroke(ctx(), p, p, block);
  }
  function move(e: PointerEvent<HTMLCanvasElement>) {
    if (!e.isPrimary || !size || busy) return;
    const p = point(e);
    if (tool === "Pick") {
      inspect(e, p);
      return;
    }
    const current = gesture.current;
    if (!current) return;
    if (current.tool === "Brush") {
      const prev = current.points.at(-1)!;
      if (
        Math.hypot(p.x - prev.x, p.y - prev.y) < Math.max(1, current.block / 3)
      )
        return;
      current.points.push(p);
      stroke(ctx(), prev, p, current.block);
    } else
      setDrag({
        start: current.points[0],
        end: p,
        w: e.currentTarget.width,
        h: e.currentTarget.height,
      });
  }
  function up(e: PointerEvent<HTMLCanvasElement>) {
    if (!e.isPrimary) return;
    const current = gesture.current;
    if (!current) return;
    gesture.current = null;
    setDrag(null);
    const p = point(e);
    const area = bounds(current.points[0], p);
    if (current.tool !== "Brush") {
      if (
        current.tool === "Arrow"
          ? Math.max(area.width, area.height) < 3
          : Math.min(area.width, area.height) < 2
      ) {
        setMessage(
          t(
            "Drag to select a larger area",
            "请拖动选取更大的区域",
            "請拖曳選取更大的範圍",
          ),
        );
        return;
      }
      current.points.push(p);
      applyEdit(ctx(), current);
    }
    setEdits([...edits.slice(0, step), current]);
    setStep(step + 1);
    dimensions();
  }
  async function exportImage(save: boolean) {
    try {
      setBusy(true);
      const url = canvas.current!.toDataURL("image/png");
      if (!url.startsWith("data:image/png")) {
        setMessage(
          t(
            "Image exceeds canvas limit",
            "图片超出画布尺寸限制",
            "圖片超出畫布尺寸限制",
          ),
        );
        return;
      }
      if (save) {
        await clipBridge.saveImage(url);
        notify(
          t(
            "Image saved to history",
            "图片已保存到历史记录",
            "圖片已儲存至歷史記錄",
          ),
        );
        onClose();
      } else {
        await clipBridge.copyImage(url);
        setMessage(
          t(
            "PNG copied to clipboard",
            "已将 PNG 复制到剪贴板",
            "已將 PNG 複製到剪貼簿",
          ),
        );
      }
    } catch (e) {
      setMessage(actionError(e, t));
    } finally {
      setBusy(false);
    }
  }
  const area = drag ? bounds(drag.start, drag.end) : null;
  return (
    <Dialog
      title={t("Edit image", "编辑图片", "編輯圖片")}
      onClose={onClose}
      keys={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
          e.preventDefault();
          go(step + (e.shiftKey ? 1 : -1));
        }
      }}
    >
      <div className="sc-tool-strip">
        {(Object.keys(tools) as Tool[]).map((name) => {
          const Icon = tools[name];
          return (
            <button
              key={labels[name]}
              className="sc-button"
              aria-pressed={tool === name}
              title={hints[name]}
              onClick={() => {
                setTool(name);
                setHover(null);
                setMessage("");
              }}
            >
              <Icon size={14} />
              {labels[name]}
            </button>
          );
        })}
        <div className="sc-history-buttons">
          <button
            className="sc-button"
            title={t("Undo", "撤销", "復原")}
            disabled={!step || busy}
            onClick={() => go(step - 1)}
          >
            <Undo2 size={14} />
          </button>
          <button
            className="sc-button"
            title={t("Redo", "重做", "重做")}
            disabled={step >= edits.length || busy}
            onClick={() => go(step + 1)}
          >
            <Redo2 size={14} />
          </button>
        </div>
      </div>
      <div className="sc-tool-options">
        <span>{hints[tool]}</span>
        {(tool === "Box" || tool === "Arrow") && (
          <label>
            {t("Color", "颜色", "顏色")}{" "}
            <input
              type="color"
              aria-label={t("Annotation color", "标注颜色", "標記顏色")}
              value={color}
              onChange={(e) => setColor(e.target.value)}
            />
          </label>
        )}
        {(tool === "Mosaic" || tool === "Brush") && (
          <label>
            {t("Block", "色块大小", "色塊大小")}{" "}
            <input
              type="range"
              min={4}
              max={48}
              value={block}
              onChange={(e) => setBlock(+e.target.value)}
            />{" "}
            {block} px
          </label>
        )}
      </div>
      <div className="sc-stage">
        {!size && !error && (
          <span>{t("Opening image…", "正在打开图片…", "正在開啟圖片…")}</span>
        )}
        {error && (
          <span>{t("Image unavailable", "图片不可用", "圖片無法使用")}</span>
        )}
        <canvas
          ref={canvas}
          className="sc-layer"
          aria-label={t("Image editing canvas", "图片编辑画布", "圖片編輯畫布")}
          hidden={!size || error}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerLeave={() => setHover(null)}
          onPointerCancel={() => {
            gesture.current = null;
            setDrag(null);
            redraw(step);
          }}
        />
        {drag && area && (
          <svg
            className="sc-guide"
            viewBox={"0 0 " + drag.w + " " + drag.h}
            style={{
              width: canvas.current!.clientWidth,
              height: canvas.current!.clientHeight,
            }}
          >
            {tool === "Arrow" ? (
              <line
                x1={drag.start.x}
                y1={drag.start.y}
                x2={drag.end.x}
                y2={drag.end.y}
                stroke={color}
                strokeWidth={3}
                vectorEffect="non-scaling-stroke"
              />
            ) : (
              <rect
                {...area}
                fill={tool === "Box" ? "none" : "#6666ee44"}
                stroke={tool === "Box" ? color : "white"}
                strokeDasharray={tool === "Box" ? undefined : "4 3"}
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>
        )}
        <div
          className="sc-loupe"
          hidden={!hover}
          style={{ left: hover?.x, top: hover?.y }}
        >
          <canvas
            aria-label={t("Pixel magnifier", "像素放大镜", "像素放大鏡")}
            ref={loupe}
            width={99}
            height={99}
          />
          <code>{picked}</code>
        </div>
      </div>
      <div className="sc-tool-footer">
        <span role="status" className="sc-status">
          {message || size}
        </span>
        <button
          className="sc-button"
          disabled={!size || busy || error}
          onClick={() => void exportImage(true)}
        >
          <Plus size={14} />
          {t("Save as new clip", "另存为新记录", "另存為新記錄")}
        </button>
        <button
          className="sc-button featured"
          disabled={!size || busy || error}
          onClick={() => void exportImage(false)}
        >
          <Copy size={14} />
          {t("Copy image", "复制图片", "複製圖片")}
        </button>
      </div>
    </Dialog>
  );
}

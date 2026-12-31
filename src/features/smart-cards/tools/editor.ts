export type Point = { x: number; y: number };
export type Box = Point & { width: number; height: number };
export type Tool = "Pick" | "Mosaic" | "Brush" | "Box" | "Arrow" | "Crop";
export type Edit = {
  tool: Exclude<Tool, "Pick">;
  points: Point[];
  color: string;
  block: number;
};
export function bounds(a: Point, b: Point): Box {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x) + 1,
    height: Math.abs(a.y - b.y) + 1,
  };
}
export function toPixel(
  rect: Box,
  width: number,
  height: number,
  point: Point,
) {
  const clamp = (v: number, max: number) =>
    Math.max(0, Math.min(max - 1, Math.floor(v)));
  return {
    x: clamp(((point.x - rect.x) * width) / rect.width, width),
    y: clamp(((point.y - rect.y) * height) / rect.height, height),
  };
}
export function sample(ctx: CanvasRenderingContext2D, { x, y }: Point) {
  const [r, g, b] = ctx.getImageData(x, y, 1, 1).data;
  return (
    "#" +
    [r, g, b]
      .map((n) => n.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}
// Copy pixels rather than compositing on top of the original, including the alpha channel.
export function pixelate(
  ctx: CanvasRenderingContext2D,
  area: Box,
  block: number,
) {
  const tile = document.createElement("canvas");
  tile.width = Math.max(1, Math.round(area.width / block));
  tile.height = Math.max(1, Math.round(area.height / block));
  const small = tile.getContext("2d")!;
  small.imageSmoothingQuality = "high";
  const { x, y, width, height } = area;
  small.drawImage(
    ctx.canvas,
    x,
    y,
    width,
    height,
    0,
    0,
    tile.width,
    tile.height,
  );
  ctx.save();
  ctx.clearRect(x, y, width, height);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(tile, x, y, width, height);
  ctx.restore();
}
export function stroke(
  ctx: CanvasRenderingContext2D,
  a: Point,
  b: Point,
  block: number,
) {
  const { width, height } = ctx.canvas;
  const steps = Math.max(
    1,
    Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / block),
  );
  for (let i = 1; i <= steps; i++) {
    const x = Math.round(a.x + ((b.x - a.x) * i) / steps),
      y = Math.round(a.y + ((b.y - a.y) * i) / steps);
    pixelate(
      ctx,
      bounds(
        { x: Math.max(0, x - block), y: Math.max(0, y - block) },
        {
          x: Math.min(width - 1, x + block),
          y: Math.min(height - 1, y + block),
        },
      ),
      block,
    );
  }
}
export function applyEdit(
  ctx: CanvasRenderingContext2D,
  { tool, points, color, block }: Edit,
) {
  const a = points[0],
    b = points[points.length - 1];
  const area = bounds(a, b);
  const { x, y, width, height } = area;
  if (tool === "Crop") {
    const pixels = ctx.getImageData(x, y, width, height);
    ctx.canvas.width = width;
    ctx.canvas.height = height;
    ctx.putImageData(pixels, 0, 0);
  } else if (tool === "Mosaic") pixelate(ctx, area, block);
  else if (tool === "Brush") {
    for (const [i, p] of points.entries())
      stroke(ctx, points[i - 1] ?? p, p, block);
  } else {
    ctx.save();
    const weight = Math.max(
      2,
      Math.round(Math.max(ctx.canvas.width, ctx.canvas.height) / 350),
    );
    ctx.lineWidth = weight;
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.lineJoin = "round";
    if (tool === "Box") ctx.strokeRect(x, y, width, height);
    else {
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      const head = Math.min(Math.hypot(b.x - a.x, b.y - a.y) * 0.6, weight * 5);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(
        b.x - head * 0.5 * Math.cos(angle),
        b.y - head * 0.5 * Math.sin(angle),
      );
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      for (const dir of [-1, 1])
        ctx.lineTo(
          b.x - head * Math.cos(angle + dir * 0.5),
          b.y - head * Math.sin(angle + dir * 0.5),
        );
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

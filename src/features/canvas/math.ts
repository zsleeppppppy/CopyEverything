import type { CanvasBoard, CanvasNode } from "@/types/clip";

export type Point = { x: number; y: number };
export type Size = { width: number; height: number };
export type Box = Point & Size;
export type Viewport = Pick<CanvasBoard, "viewportX" | "viewportY" | "zoom">;
export type Layout = "left" | "top" | "grid";
export const GRID = 20;
export const snap = (n: number, enabled = true) =>
  enabled ? Math.round(n / GRID) * GRID : n;
const clamp = (scale: number) => Math.min(2.5, Math.max(0.25, scale));

export function screenToWorld(p: Point, v: Viewport): Point {
  return { x: (p.x - v.viewportX) / v.zoom, y: (p.y - v.viewportY) / v.zoom };
}

export function worldToScreen(p: Point, v: Viewport): Point {
  return { x: p.x * v.zoom + v.viewportX, y: p.y * v.zoom + v.viewportY };
}

export function zoomAt(v: Viewport, cursor: Point, scale: number): Viewport {
  const anchor = screenToWorld(cursor, v);
  const zoom = clamp(scale);
  return {
    zoom,
    viewportX: cursor.x - anchor.x * zoom,
    viewportY: cursor.y - anchor.y * zoom,
  };
}

export function rectangle(a: Point, b: Point): Box {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}

export function intersects(a: Box, b: Box): boolean {
  return (
    a.x <= b.x + b.width &&
    b.x <= a.x + a.width &&
    a.y <= b.y + b.height &&
    b.y <= a.y + a.height
  );
}

export function center(b: Box): Point {
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

export function moveSet(nodes: CanvasNode[], selected: string[]): Set<string> {
  const ids = new Set(selected);
  const groups = nodes.filter((n) => n.nodeType === "group" && ids.has(n.id));
  for (const n of nodes) {
    // A partial overlap alone shouldn't make the card a member of the group.
    if (
      groups.some((g) => intersects(g, { ...center(n), width: 0, height: 0 }))
    )
      ids.add(n.id);
  }
  return ids;
}

export function bounds(items: Box[]): Box {
  if (!items.length) return { x: 0, y: 0, width: 0, height: 0 };
  const x = Math.min(...items.map((n) => n.x));
  const y = Math.min(...items.map((n) => n.y));
  return {
    x,
    y,
    width: Math.max(...items.map((n) => n.x + n.width)) - x,
    height: Math.max(...items.map((n) => n.y + n.height)) - y,
  };
}

export function fit(items: Box[], size: Size): Viewport {
  if (!items.length) return { viewportX: 0, viewportY: 0, zoom: 1 };
  const area = bounds(items);
  const mid = center(area);
  const zoom = clamp(
    Math.min(
      1.25,
      (size.width - 100) / area.width,
      (size.height - 140) / area.height,
    ),
  );
  return {
    viewportX: size.width / 2 - mid.x * zoom,
    viewportY: size.height / 2 - mid.y * zoom,
    zoom,
  };
}

// Partition by the top edge of each row first. A pairwise delta comparator
// could give cyclic results for three slightly misaligned cards.
export function spatialOrder<T extends Point>(items: T[]): T[] {
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const result: T[] = [];
  let i = 0;
  while (i < sorted.length) {
    let end = i + 1;
    while (end < sorted.length && sorted[end].y - sorted[i].y < GRID) end++;
    result.push(...sorted.slice(i, end).sort((a, b) => a.x - b.x || a.y - b.y));
    i = end;
  }
  return result;
}

export function arrange(
  nodes: CanvasNode[],
  selected: string[],
  layout: Layout,
) {
  const ids = new Set(selected);
  const items = spatialOrder(nodes.filter((n) => ids.has(n.id)));
  const { x, y } = bounds(items);
  const columns = Math.ceil(Math.sqrt(items.length));
  const positions = new Map<string, Point>();
  const stride = Math.max(...items.map((n) => n.width)) + GRID;
  let rowY = y;
  let rowHeight = 0;
  items.forEach((node, i) => {
    if (i && i % columns === 0) {
      rowY += rowHeight + GRID;
      rowHeight = 0;
    }
    rowHeight = Math.max(rowHeight, node.height);
    positions.set(
      node.id,
      layout === "grid"
        ? { x: x + (i % columns) * stride, y: rowY }
        : {
            x: layout === "left" ? x : node.x,
            y: layout === "top" ? y : node.y,
          },
    );
  });
  return nodes.map((n) =>
    positions.has(n.id) ? { ...n, ...positions.get(n.id) } : n,
  );
}

export function edgePath(start: Point, end: Point) {
  const bend = Math.max(56, Math.abs(end.x - start.x) * 0.48);
  return `M${start.x},${start.y} C${start.x + bend},${start.y} ${end.x - bend},${end.y} ${end.x},${end.y}`;
}

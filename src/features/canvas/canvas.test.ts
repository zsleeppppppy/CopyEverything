import { describe, expect, it } from "vitest";
import type { BoardState, CanvasNode, ClipItem } from "@/types/clip";
import {
  arrange,
  bounds,
  center,
  edgePath,
  fit,
  intersects,
  moveSet,
  rectangle,
  screenToWorld,
  snap,
  spatialOrder,
  worldToScreen,
  zoomAt,
} from "./math";
import { historyReducer, initialize, removeNodes } from "./history";
import { collectCards, markdown, pngScale } from "./exporters";

function node(
  id: string,
  x = 0,
  y = 0,
  fields: Partial<CanvasNode> = {},
): CanvasNode {
  return {
    id,
    x,
    y,
    width: 80,
    height: 50,
    nodeType: "note",
    boardId: "board",
    clipId: null,
    title: id,
    noteContent: "note " + id,
    color: null,
    zIndex: 1,
    ...fields,
  };
}
function clip(fields: Partial<ClipItem> = {}): ClipItem {
  return {
    id: "id",
    contentHash: "a",
    kind: "text",
    detectedType: "plain",
    textContent: "",
    previewMeta: {},
    blobPath: null,
    thumbnailPath: null,
    sourceApp: "Terminal",
    isPinned: false,
    isSensitive: false,
    expiresAt: null,
    createdAt: 0,
    lastUsedAt: 0,
    ...fields,
  };
}
const state: BoardState = {
  nodes: [node("a", 1, 1, { nodeType: "clip", clipId: "id" }), node("b")],
  edges: [
    {
      id: "edge",
      sourceNodeId: "a",
      targetNodeId: "b",
      boardId: "board",
      label: "same",
    },
  ],
};

describe("viewport", () => {
  const cursor = { x: 57.3, y: 118.2 };
  const viewport = { viewportX: -443, viewportY: 156, zoom: 1.2 };
  it.each([0.25, 0.66, 1, 1.78, 2.5])(
    "roundtrips screen and world at %sx",
    (zoom) => {
      const v = { ...viewport, zoom };
      const world = screenToWorld(cursor, v);
      expect(world.x).toBeCloseTo(500.3 / zoom);
      expect(world.y).toBeCloseTo(-37.8 / zoom);
      const screen = worldToScreen(world, v);
      expect(screen.x).toBeCloseTo(cursor.x);
      expect(screen.y).toBeCloseTo(cursor.y);
    },
  );
  it.each([
    [10, 2.5],
    [1.1, 1.1],
    [0, 0.25],
  ])("anchors zoom at cursor and clamps %s to %s", (target, expected) => {
    const next = zoomAt(viewport, cursor, target);
    expect(next.zoom).toBe(expected);
    const before = screenToWorld(cursor, viewport);
    const after = screenToWorld(cursor, next);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });
  it("fits bounds even when the board spans the origin", () => {
    const items = [node("x", -500, -140), node("y", 320, 380)];
    const size = { width: 800, height: 700 };
    const v = fit(items, size);
    const mid = worldToScreen(center(bounds(items)), v);
    expect(mid.x).toBeCloseTo(400);
    expect(mid.y).toBeCloseTo(350);
    expect(worldToScreen(items[0], v).x).toBeGreaterThanOrEqual(49);
    expect(fit([], size)).toEqual({ viewportX: 0, viewportY: 0, zoom: 1 });
  });
  it("snaps negative coordinates with an optional override", () => {
    expect(snap(-38)).toBe(-40);
    expect(snap(10)).toBe(20);
    expect(snap(31.7, false)).toBe(31.7);
  });
  it("uses a cubic path even if the target lies behind the source", () => {
    expect(edgePath({ x: 90, y: 0 }, { x: 10, y: 300 })).toBe(
      "M90,0 C146,0 -46,300 10,300",
    );
  });
});

describe("selection and grouping", () => {
  it("handles reverse marquee, touching, partial overlap and gaps", () => {
    const area = rectangle({ x: 85, y: 64 }, { x: -5, y: -4 });
    expect(area).toEqual({ x: -5, y: -4, width: 90, height: 68 });
    expect(intersects(area, node("a", 85, 64))).toBe(true);
    expect(intersects(area, node("b", -20, -30))).toBe(true);
    expect(intersects(area, node("c", -100, -100))).toBe(false);
    expect(intersects(area, node("d", 0, 65))).toBe(false);
  });
  it("includes group members by center without moving a selection twice", () => {
    const group = node("g", 0, 0, {
      nodeType: "group",
      width: 250,
      height: 170,
    });
    const a = node("a", 10, 20),
      b = node("b", 211, 20),
      c = node("c", 207, 20);
    expect(moveSet([group, a, b, c], ["g", "a"])).toEqual(
      new Set(["g", "a", "c"]),
    );
    expect(moveSet([group, a, b, c], ["c"])).toEqual(new Set(["c"]));
  });
  it("removes incident edges only", () => {
    expect(removeNodes(state, new Set(["a"]))).toEqual({
      nodes: [node("b")],
      edges: [],
    });
    expect(removeNodes(state, new Set(["unknown"]))).toEqual(state);
  });
  it("uses row anchors to avoid cyclic sort comparisons", () => {
    const cards = [
      node("a", 60, 0),
      node("b", 0, 15),
      node("c", -10, 20),
      node("d", 0, 25),
    ];
    const expected = ["b", "a", "c", "d"];
    expect(spatialOrder(cards).map((n) => n.id)).toEqual(expected);
    expect(spatialOrder([...cards].reverse()).map((n) => n.id)).toEqual(
      expected,
    );
  });
  it("tidies different sizes into non-overlapping rows and leaves unselected nodes unchanged", () => {
    const items = [
      node("a", 0, 20, { height: 200 }),
      node("b", 40, 20, { width: 250 }),
      node("c", -10, 120),
      node("d", 66, 3),
    ];
    const ids = ["a", "b", "c"];
    const tidy = arrange(items, ids, "grid");
    expect(tidy[0]).toMatchObject({ x: -10, y: 20 });
    expect(tidy[1]).toMatchObject({ x: 260, y: 20 });
    expect(tidy[2]).toMatchObject({ x: -10, y: 240 });
    expect(tidy[3]).toBe(items[3]);
    expect(
      arrange(items, ids, "left")
        .slice(0, 3)
        .map((n) => n.x),
    ).toEqual([-10, -10, -10]);
    expect(
      arrange(items, ids, "top")
        .slice(0, 3)
        .map((n) => n.y),
    ).toEqual([20, 20, 20]);
  });
});

describe("undo and redo", () => {
  const change = (x: number, batch?: string) => ({
    type: "edit" as const,
    batch,
    update: (s: BoardState) => ({ ...s, nodes: [node("x", x)] }),
  });
  it("batches pointer movements and restores the complete previous graph", () => {
    let h = initialize(state);
    for (let x = 0; x < 100; x++) h = historyReducer(h, change(x, "gesture"));
    expect(h.past).toHaveLength(1);
    h = historyReducer(h, { type: "undo" });
    expect(h.current).toEqual(state);
    h = historyReducer(h, { type: "redo" });
    expect(h.current.nodes[0].x).toBe(99);
    h = historyReducer(h, { type: "undo" });
    expect(historyReducer(h, change(3)).future).toHaveLength(0);
  });
  it("retains the last 50 steps", () => {
    let h = initialize(state);
    for (let i = 1; i <= 75; i++) h = historyReducer(h, change(i));
    expect(h.past).toHaveLength(50);
    for (let i = 0; i < 55; i++) h = historyReducer(h, { type: "undo" });
    expect(h.current.nodes[0].x).toBe(25);
  });
  it("does not revive expired references on undo or redo", () => {
    let h = historyReducer(initialize(state), change(3));
    h = historyReducer(h, { type: "invalidate", missing: new Set(["id"]) });
    expect(historyReducer(h, { type: "undo" }).current).toEqual({
      nodes: [node("b")],
      edges: [],
    });
    h = historyReducer(initialize(state), {
      type: "edit",
      update: (s) => ({ ...s }),
    });
    h = historyReducer(h, { type: "undo" });
    h = historyReducer(h, { type: "invalidate", missing: new Set(["id"]) });
    expect(historyReducer(h, { type: "redo" }).current.edges).toEqual([]);
  });
});

describe("batch export", () => {
  const local = async () => "data:image/png;base64,QUJD";
  it("orders the export spatially, formats JSON and notes, and embeds image bytes", async () => {
    const clips = new Map([
      ["image", clip({ kind: "image" })],
      ["id", clip({ detectedType: "json", textContent: '{"count":2}' })],
    ]);
    const cards = await collectCards(
      [
        node("photo", 0, 80, { clipId: "image", nodeType: "clip" }),
        node("Reminder", 50, 10, { noteContent: "one\ntwo" }),
        state.nodes[0],
      ],
      clips,
      local,
    );
    expect(markdown(cards)).toBe(
      '```json\n{\n  "count": 2\n}\n```\n\n### Reminder\n\n> one\n> two\n\n![Clipboard image](data:image/png;base64,QUJD)',
    );
  });
  it("keeps fenced code, colors, links, group names, and text", () => {
    const result = markdown([
      { kind: "group", title: "Colors", text: "" },
      { kind: "code", title: "", text: "a```b" },
      { kind: "color", title: "", text: "#aaaaaa" },
      { kind: "url", title: "", text: "https://example.test" },
      { kind: "plain", title: "", text: "x" },
    ]);
    expect(result).toBe(
      "## Colors\n\n````\na```b\n````\n\n**Color** · `#aaaaaa`\n\n<https://example.test>\n\nx",
    );
  });
  it("rejects sensitive, expired, missing or remote image clips before rendering", async () => {
    for (const item of [
      clip({ isSensitive: true }),
      clip({ expiresAt: 1 }),
      clip({ kind: "image" }),
    ]) {
      await expect(
        collectCards(
          state.nodes,
          new Map([["id", item]]),
          async () => "https://example.test",
        ),
      ).rejects.toThrow();
    }
    await expect(collectCards(state.nodes, new Map(), local)).rejects.toThrow(
      /available/,
    );
  });
  it("keeps canvas memory bounded and refuses oversized batches", () => {
    expect(pngScale(1800)).toBe(2);
    expect(pngScale(15000)).toBeGreaterThanOrEqual(1);
    expect(720 * 15000 * pngScale(15000) ** 2).toBeLessThan(14_000_001);
    expect(() => pngScale(16001)).toThrow(/fewer cards/);
  });
});

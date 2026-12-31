import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { BoardState, CanvasEdge, CanvasNode } from "@/types/clip";
import { modalActive, useClips } from "@/store/useClipStore";
import { canvasCommand } from "./canvasKeys";
import {
  type Box,
  type Point,
  type Viewport,
  center,
  intersects,
  moveSet,
  rectangle,
  screenToWorld,
  snap,
  zoomAt,
} from "./math";

type Gesture = {
  start: Point;
  token: string;
  pointerId: number;
  moved: boolean;
} & (
  | {
      kind: "move" | "resize";
      node: CanvasNode;
      original: CanvasNode[];
      ids: Set<string>;
      toggleOff: boolean;
    }
  | { kind: "link"; source: string }
  | { kind: "pan"; viewport: Viewport }
  | { kind: "select"; initial: string[] }
);
type Options = {
  current: BoardState;
  viewport: Viewport;
  setViewport: Dispatch<SetStateAction<Viewport>>;
  selected: string[];
  setSelected: Dispatch<SetStateAction<string[]>>;
  edit: (update: (state: BoardState) => BoardState, batch?: string) => void;
  snapping: boolean;
  undo: () => void;
  redo: () => void;
  remove: () => void;
  showDock: () => void;
};
const editable =
  'input,textarea,select,[contenteditable]:not([contenteditable="false"])';
const distance = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);

export function useGestures({
  current,
  viewport,
  setViewport,
  selected,
  setSelected,
  edit,
  snapping,
  undo,
  redo,
  remove,
  showDock,
}: Options) {
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<Gesture | null>(null);
  const [marquee, setMarquee] = useState<Box>();
  const [link, setLink] = useState<{ id: string; to: Point }>();
  const [space, setSpace] = useState(false);
  const [grabbing, setGrabbing] = useState(false);
  function local(e: { clientX: number; clientY: number }) {
    const rect = stage.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }
  const size = () => ({
    width: stage.current!.clientWidth,
    height: stage.current!.clientHeight,
  });
  const midpoint = () => center({ ...size(), x: 0, y: 0 });
  function pointerDown(e: PointerEvent) {
    if (drag.current || e.button > 1) return;
    const el = e.target as Element;
    const frame = el.closest<HTMLElement>("[data-node]");
    const id = frame?.dataset.node;
    const node = current.nodes.find((n) => n.id === id);
    const start = local(e);
    const base = {
      start,
      token: crypto.randomUUID(),
      pointerId: e.pointerId,
      moved: false,
    };
    if (e.button === 1 || space) {
      drag.current = { ...base, kind: "pan", viewport };
      setGrabbing(true);
    } else if (
      el.closest(".cv-links g") ||
      (el.closest("button") && !e.shiftKey)
    ) {
      return;
    } else if (node) {
      const handle = el.closest<HTMLElement>("[data-gesture]")?.dataset.gesture;
      const already = selected.includes(node.id);
      const ids = already
        ? selected
        : e.shiftKey
          ? [...selected, node.id]
          : [node.id];
      if (!already) setSelected(ids);
      if (handle === "link") {
        drag.current = { ...base, kind: "link", source: node.id };
        setLink({ id: node.id, to: screenToWorld(start, viewport) });
      } else if (handle === "resize" || handle === "move" || e.shiftKey) {
        drag.current = {
          ...base,
          kind: handle === "resize" ? "resize" : "move",
          node,
          original: current.nodes,
          ids: moveSet(current.nodes, ids),
          toggleOff: e.shiftKey && already,
        };
      } else {
        if (!e.shiftKey && already && ids.length > 1) setSelected([node.id]);
        return;
      }
    } else {
      drag.current = {
        ...base,
        kind: "select",
        initial: e.shiftKey ? selected : [],
      };
      if (!e.shiftKey) setSelected([]);
    }
    e.preventDefault();
    if (document.activeElement instanceof HTMLElement)
      document.activeElement.blur();
    stage.current!.setPointerCapture(e.pointerId);
  }

  function pointerMove(e: PointerEvent) {
    const g = drag.current;
    if (!g || g.pointerId !== e.pointerId) return;
    const p = local(e);
    if (!g.moved && distance(p, g.start) < 3) return;
    g.moved = true;
    const dx = p.x - g.start.x;
    const dy = p.y - g.start.y;
    const world = screenToWorld(p, viewport);
    if (g.kind === "pan") {
      setViewport({
        ...g.viewport,
        viewportX: g.viewport.viewportX + dx,
        viewportY: g.viewport.viewportY + dy,
      });
    } else if (g.kind === "link") {
      setLink({ id: g.source, to: world });
    } else if (g.kind === "select") {
      const box = rectangle(screenToWorld(g.start, viewport), world);
      setMarquee(rectangle(g.start, p));
      const ids = current.nodes
        .filter(
          (n) =>
            intersects(n, box) &&
            (n.nodeType !== "group" || intersects({ ...n, height: 36 }, box)),
        )
        .map((n) => n.id);
      setSelected([...new Set([...g.initial, ...ids])]);
    } else {
      const snapToGrid = snapping && !e.shiftKey;
      const { node } = g;
      const rawX = dx / viewport.zoom;
      const rawY = dy / viewport.zoom;
      const moveX = snap(node.x + rawX, snapToGrid) - node.x;
      const moveY = snap(node.y + rawY, snapToGrid) - node.y;
      const originals = new Map(g.original.map((n) => [n.id, n]));
      edit(
        (s) => ({
          ...s,
          nodes: s.nodes.map((n) => {
            if (g.kind === "resize") {
              return node.id === n.id
                ? {
                    ...n,
                    width: Math.max(220, snap(node.width + rawX, snapToGrid)),
                    height: Math.max(120, snap(node.height + rawY, snapToGrid)),
                  }
                : n;
            }
            const from = originals.get(n.id);
            return from && g.ids.has(n.id)
              ? { ...n, x: from.x + moveX, y: from.y + moveY }
              : n;
          }),
        }),
        g.token,
      );
    }
  }

  function finish(e: PointerEvent) {
    const g = drag.current;
    if (!g || g.pointerId !== e.pointerId) return;
    if (e.type === "pointerup") {
      if (g.kind === "link") {
        const target = document
          .elementFromPoint(e.clientX, e.clientY)
          ?.closest<HTMLElement>("[data-node]")?.dataset.node;
        const source = g.source;
        if (
          target &&
          target !== source &&
          !current.edges.some(
            (edge) =>
              edge.sourceNodeId === source && edge.targetNodeId === target,
          )
        ) {
          const node = current.nodes.find((n) => n.id === source);
          if (node) {
            const edge: CanvasEdge = {
              id: crypto.randomUUID(),
              boardId: node.boardId,
              sourceNodeId: source,
              targetNodeId: target,
              label: null,
            };
            edit((s) => ({ ...s, edges: [...s.edges, edge] }));
          }
        }
      }
      if (g.kind === "move" && !g.moved) {
        if (g.toggleOff)
          setSelected((ids) => ids.filter((id) => id !== g.node.id));
        else if (!e.shiftKey) setSelected([g.node.id]);
      }
    }
    drag.current = null;
    setMarquee(undefined);
    setLink(undefined);
    setGrabbing(false);
  }
  useEffect(() => {
    const root = stage.current!;
    function wheel(e: WheelEvent) {
      if (drag.current) {
        e.preventDefault();
        return;
      }
      const el = e.target as HTMLElement;
      const inner = el.closest<HTMLElement>(".cv-content,.cv-note-content");
      const modified = e.ctrlKey || e.metaKey;
      if (!modified && inner && inner.scrollHeight > inner.clientHeight) return;
      e.preventDefault();
      // Precision touchpads pan with native two-finger scroll and issue
      // ctrl-wheel for pinch. A mouse wheel zooms without needing a key.
      const mouse =
        e.deltaMode !== 0 ||
        (!e.deltaX &&
          Number.isInteger(e.deltaY) &&
          Math.abs(e.deltaY) >= 100 &&
          Math.abs(e.deltaY) % 10 === 0);
      const cursor = local(e);
      if (modified || mouse) {
        const factor = Math.exp(
          -e.deltaY * (e.deltaMode !== 0 ? 0.045 : modified ? 0.008 : 0.0018),
        );
        setViewport((v) => zoomAt(v, cursor, v.zoom * factor));
      } else {
        setViewport((v) => ({
          ...v,
          viewportX: v.viewportX - e.deltaX,
          viewportY: v.viewportY - e.deltaY,
        }));
      }
    }
    root.addEventListener("wheel", wheel, { passive: false });
    return () => root.removeEventListener("wheel", wheel);
  }, [setViewport]);

  useEffect(() => {
    function down(e: KeyboardEvent) {
      const { settings, mode, dialog } = useClips.getState();
      const target = e.target instanceof Element ? e.target : null;
      const command = canvasCommand(settings, e, {
        blocked:
          mode !== "canvas" ||
          !!dialog ||
          modalActive() ||
          !!drag.current ||
          !stage.current?.getClientRects().length ||
          !!stage.current.closest("[inert]"),
        editing: !!target?.closest(editable),
        buttonFocused:
          !!target?.closest("button") && !stage.current?.matches(":hover"),
      });
      if (!command) return;
      if (command === "blur") {
        if (target instanceof HTMLElement) target.blur();
        return;
      }
      e.preventDefault();
      switch (command) {
        case "pan":
          setSpace(true);
          break;
        case "focusSearch":
          showDock();
          requestAnimationFrame(() => {
            if (modalActive() || useClips.getState().dialog) return;
            const input = stage.current
              ?.closest(".cv-shell")
              ?.querySelector<HTMLInputElement>(".cv-dock input");
            input?.focus();
            input?.select();
          });
          break;
        case "selectAll":
          setSelected(current.nodes.map((n) => n.id));
          break;
        case "canvasUndo":
          undo();
          break;
        case "canvasRedo":
          redo();
          break;
        case "canvasClear":
          setSelected([]);
          break;
        case "canvasDelete":
          if (selected.length && !e.repeat) remove();
          break;
      }
    }
    function up(e: KeyboardEvent) {
      if (e.code === "Space") setSpace(false);
    }
    function blur() {
      setSpace(false);
    }
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  });

  return {
    stage,
    marquee,
    link,
    local,
    midpoint,
    size,
    cursor: grabbing ? "grabbing" : space ? "grab" : undefined,
    handlers: {
      onPointerDownCapture: pointerDown,
      onPointerMove: pointerMove,
      onPointerUp: finish,
      onPointerCancel: finish,
      onLostPointerCapture: finish,
    },
  };
}

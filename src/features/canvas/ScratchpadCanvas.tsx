import { useI18n } from "@/lib/i18n";
import { useClips } from "@/store/useClipStore";
import { canvasTitle } from "./canvasKeys";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  Plus,
  Undo2,
  Redo2,
  Minus,
  Maximize,
  PanelLeftOpen,
  StickyNote,
  Frame,
  Grid3x3,
  ChevronDown,
  Layers,
  PencilLine,
  Trash2,
  LayoutDashboard,
  SquareDashedMousePointer,
} from "lucide-react";
import type { CanvasProps } from "@/types/actions";
import type { CanvasEdge, CanvasNode, ClipItem } from "@/types/clip";
import {
  arrange,
  bounds,
  fit,
  GRID,
  screenToWorld,
  snap,
  zoomAt,
  type Point,
} from "./math";
import { removeNodes } from "./history";
import { canvasAddEvent, takeQueuedId } from "./queue";
import { useBoards, useCanvasStore, type Page } from "./useCanvasStore";
import { useGestures } from "./useGestures";
import { CanvasNodeCard, tints } from "./CanvasNodeCard";
import { CanvasEdgesLayer } from "./CanvasEdgesLayer";
import { BoardDialog, type DialogOptions } from "./BoardDialog";
import { SelectionBar } from "./SelectionBar";
import { HistoryDock, dragKind } from "./HistoryDock";
import { cardLabel } from "./labels";
import "./canvas.css";

export function ScratchpadCanvas(props: CanvasProps) {
  const { t } = useI18n();
  const store = useBoards(props.notify);
  const [dock, setDock] = useState(true);
  const [snapEnabled, setSnap] = useState(true);
  const hide = useCallback(() => setDock(false), []);
  if (store.error)
    return (
      <div className="cv-status">
        {t("Could not open the board. ", "无法打开画布。", "無法開啟畫布。")}
        {store.error}
        <button onClick={() => void store.load()}>
          {t("Retry", "重试", "重試")}
        </button>
      </div>
    );
  if (!store.page)
    return (
      <div className="cv-status">
        {t("Opening canvas…", "正在打开画布…", "正在開啟畫布…")}
      </div>
    );
  return (
    <Board
      key={store.page.board.id}
      {...props}
      {...store}
      page={store.page}
      dock={dock}
      onHide={hide}
      onShow={() => setDock(true)}
      snapping={snapEnabled}
      toggleSnap={() => setSnap((v) => !v)}
    />
  );
}

type BoardProps = CanvasProps &
  ReturnType<typeof useBoards> & {
    page: Page;
    dock: boolean;
    snapping: boolean;
    toggleSnap: () => void;
    onHide: () => void;
    onShow: () => void;
  };

function Board({
  page,
  boards,
  notify,
  busy,
  change,
  revision,
  onCompare,
  onEdit,
  dock,
  snapping,
  toggleSnap,
  onHide,
  onShow,
}: BoardProps) {
  const { lang, t } = useI18n();
  const settings = useClips((s) => s.settings);
  const { history, viewport, setViewport, dispatch, edit, flush, clips } =
    useCanvasStore(page, revision, notify);
  const [selection, setSelected] = useState<string[]>([]);
  const [dialog, setDialog] = useState<DialogOptions>();
  const { current } = history;
  const { nodes, edges } = current;
  const selectedIds = new Set(selection);
  const selected = nodes.filter((n) => selectedIds.has(n.id));
  const undo = () => {
    dispatch({ type: "undo" });
    setSelected([]);
  };
  const redo = () => {
    dispatch({ type: "redo" });
    setSelected([]);
  };
  const remove = useCallback(
    (id: string) => {
      edit((s) => removeNodes(s, new Set([id])));
      setSelected((prev) => prev.filter((key) => key !== id));
    },
    [edit],
  );
  const removeSelection = () => {
    edit((s) => removeNodes(s, new Set(selection)));
    setSelected([]);
  };
  const finish = useCallback(() => dispatch({ type: "break" }), [dispatch]);
  const update = useCallback(
    (id: string, changes: Partial<CanvasNode>, batch?: string) => {
      edit(
        (s) => ({
          ...s,
          nodes: s.nodes.map((n) => (n.id === id ? { ...n, ...changes } : n)),
        }),
        batch,
      );
    },
    [edit],
  );
  const rename = useCallback(
    (n: CanvasNode) =>
      setDialog({
        title: (t) =>
          n.nodeType === "group"
            ? t("Rename group", "重命名分组", "重新命名群組")
            : t("Rename note", "重命名便签", "重新命名便箋"),
        initial:
          n.title ?? cardLabel(n.nodeType === "group" ? "group" : "note", t),
        confirm: (t) => t("Rename", "重命名", "重新命名"),
        onSave: (title) => update(n.id, { title }),
      }),
    [update, t],
  );
  const editEdge = (edge: CanvasEdge) =>
    setDialog({
      title: (t) => t("Connection label", "连线标签", "連線標籤"),
      initial: edge.label || "",
      confirm: (t) => t("Save", "保存", "儲存"),
      allowEmpty: true,
      onSave: (label) =>
        edit((s) => ({
          ...s,
          edges: s.edges.map((e) => (e.id === edge.id ? { ...e, label } : e)),
        })),
      onRemove: () =>
        edit((s) => ({ ...s, edges: s.edges.filter((e) => e.id !== edge.id) })),
    });

  const { stage, midpoint, size, cursor, handlers, marquee, link, local } =
    useGestures({
      current,
      selected: selection,
      setSelected,
      viewport,
      setViewport,
      snapping,
      edit,
      undo,
      redo,
      remove: removeSelection,
      showDock: onShow,
    });
  const { board } = page;
  const { viewportX, viewportY, zoom } = viewport;
  const changeBoard = async (
    action: Parameters<typeof change>[1],
    value = "",
  ) => {
    try {
      await flush();
    } catch {
      return;
    }
    await change(
      { board: { ...board, ...viewport }, state: current },
      action,
      value,
    );
  };
  const newBoard = () =>
    setDialog({
      title: (t) => t("New board", "新建画布", "新增畫布"),
      initial: `${t("Board", "画布", "畫布")} ${(boards.length + 1).toLocaleString(lang)}`,
      confirm: (t) => t("Create", "创建", "建立"),
      onSave: (name) => void changeBoard("create", name),
    });
  const renameBoard = () =>
    setDialog({
      title: (t) => t("Rename board", "重命名画布", "重新命名畫布"),
      initial: board.title,
      confirm: (t) => t("Rename", "重命名", "重新命名"),
      onSave: (name) => void changeBoard("rename", name),
    });
  const deleteBoard = () =>
    setDialog({
      title: (t) => t("Delete board?", "删除画布？", "刪除畫布？"),
      detail: (t) =>
        t(
          `“${board.title}” and its notes will be deleted permanently. Clipboard history will remain available.`,
          `将永久删除“${board.title}”及其中的便签。剪贴板历史记录会保留。`,
          `將永久刪除「${board.title}」及其中的便箋。剪貼簿歷史記錄會保留。`,
        ),
      confirm: (t) => t("Delete board", "删除画布", "刪除畫布"),
      dangerous: true,
      onSave: () => void changeBoard("delete"),
    });

  function spawn(
    type: CanvasNode["nodeType"],
    clipId?: string,
    point?: Point,
    wrap = false,
  ) {
    const group = type === "group";
    const note = type === "note";
    const width = group ? 480 : note ? 260 : 320;
    const height = group ? 360 : note ? 180 : 260;
    const mid = screenToWorld(midpoint(), viewport);
    const wrapping = bounds(selected);
    const grid = snapping;
    let x = point?.x ?? snap(mid.x - width / 2, grid);
    let y = point?.y ?? snap(mid.y - height / 2, grid);
    if (!point) {
      // Stagger cards added at the same viewport center, leaving drag handles accessible.
      while (
        nodes.some((n) => Math.abs(n.x - x) < 18 && Math.abs(n.y - y) < 18)
      ) {
        x += 40;
        y += 40;
      }
    }
    const node: CanvasNode = {
      id: crypto.randomUUID(),
      boardId: board.id,
      nodeType: type,
      clipId: clipId ?? null,
      title: null,
      noteContent: note ? "" : null,
      color: note ? tints[1] : group ? tints[0] : null,
      x: wrap ? wrapping.x - 20 : x,
      y: wrap ? wrapping.y - 60 : y,
      width: wrap ? wrapping.width + 40 : width,
      height: wrap ? wrapping.height + 80 : height,
      zIndex: 1 + Math.max(0, ...nodes.map((n) => n.zIndex)),
    };
    edit((s) => ({ ...s, nodes: [...s.nodes, node] }));
    setSelected([node.id]);
  }
  const spawnRef = useRef(spawn);
  useLayoutEffect(() => {
    spawnRef.current = spawn;
  });
  useEffect(() => {
    function insert() {
      const id = takeQueuedId();
      if (id) spawnRef.current("clip", id);
    }
    insert();
    window.addEventListener(canvasAddEvent, insert);
    return () => window.removeEventListener(canvasAddEvent, insert);
  }, []);
  const addItem = useCallback(
    (item: ClipItem) => spawnRef.current("clip", item.id),
    [],
  );
  const zoomTo = (z: number) => setViewport(zoomAt(viewport, midpoint(), z));
  const pitch = GRID * zoom * (zoom < 0.55 ? 2 : 1);
  return (
    <div className="cv-shell" inert={busy}>
      {dock && (
        <HistoryDock
          revision={revision}
          notify={notify}
          onAdd={addItem}
          onHide={onHide}
        />
      )}
      <section className="cv-board">
        <header className="cv-toolbar">
          {!dock && (
            <button
              title={canvasTitle(
                settings,
                "focusSearch",
                t("Show history", "显示历史记录", "顯示歷史記錄"),
              )}
              onClick={onShow}
            >
              <PanelLeftOpen />
            </button>
          )}
          <label className="cv-switch" title={board.title}>
            <Layers />
            <select
              value={board.id}
              aria-label={t("Switch board", "切换画布", "切換畫布")}
              onChange={(e) => void changeBoard("switch", e.target.value)}
            >
              {boards.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title}
                </option>
              ))}
            </select>
            <ChevronDown />
          </label>
          <button
            title={t("New board", "新建画布", "新增畫布")}
            onClick={newBoard}
          >
            <Plus />
          </button>
          <button
            title={t("Rename board", "重命名画布", "重新命名畫布")}
            onClick={renameBoard}
          >
            <PencilLine />
          </button>
          <button
            title={
              boards.length === 1
                ? t(
                    "Keep at least one board",
                    "请至少保留一张画布",
                    "請至少保留一張畫布",
                  )
                : t("Delete board", "删除画布", "刪除畫布")
            }
            disabled={boards.length === 1}
            onClick={deleteBoard}
          >
            <Trash2 />
          </button>
          <span className="cv-divider" />
          <button
            title={t("New note", "新建便签", "新增便箋")}
            onClick={() => spawn("note")}
          >
            <StickyNote />
            <span>{cardLabel("note", t)}</span>
          </button>
          <button
            title={t("New group", "新建分组", "新增群組")}
            onClick={() =>
              spawn("group", undefined, undefined, !!selected.length)
            }
          >
            <Frame />
            <span>{cardLabel("group", t)}</span>
          </button>
          <span className="cv-fill" />
          <button
            title={t(
              "Snap to grid · Hold Shift to bypass",
              "网格吸附 · 按住 Shift 临时关闭",
              "貼齊格線 · 按住 Shift 暫時停用",
            )}
            aria-pressed={snapping}
            onClick={toggleSnap}
          >
            <Grid3x3 />
          </button>
          <button
            title={canvasTitle(
              settings,
              "canvasUndo",
              t("Undo", "撤销", "復原"),
            )}
            disabled={!history.past.length}
            onClick={undo}
          >
            <Undo2 />
          </button>
          <button
            title={canvasTitle(
              settings,
              "canvasRedo",
              t("Redo", "重做", "重做"),
            )}
            disabled={!history.future.length}
            onClick={redo}
          >
            <Redo2 />
          </button>
        </header>
        <div className="cv-space">
          <div
            className="cv-stage"
            ref={stage}
            style={{
              backgroundSize: `${pitch}px ${pitch}px`,
              backgroundPosition: `${viewportX - pitch / 2}px ${viewportY - pitch / 2}px`,
              cursor,
            }}
            {...handlers}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes(dragKind)) {
                e.preventDefault();
                e.dataTransfer.dropEffect = "copy";
              }
            }}
            onDrop={(e) => {
              const id = e.dataTransfer.getData(dragKind);
              if (!id) return;
              e.preventDefault();
              spawn("clip", id, screenToWorld(local(e), viewport));
            }}
            onDoubleClick={(e) => {
              if (e.target === stage.current)
                spawn("note", undefined, screenToWorld(local(e), viewport));
            }}
          >
            <div
              className="cv-world"
              style={{
                transform: `translate(${viewportX}px,${viewportY}px) scale(${zoom})`,
              }}
            >
              <CanvasEdgesLayer
                nodes={nodes}
                edges={edges}
                link={link}
                onEdit={editEdge}
              />
              {nodes.map((node) => (
                <CanvasNodeCard
                  key={node.id}
                  node={node}
                  item={node.clipId ? clips.get(node.clipId) : undefined}
                  selected={selectedIds.has(node.id)}
                  notify={notify}
                  onCompare={onCompare}
                  onEdit={onEdit}
                  rename={rename}
                  remove={remove}
                  update={update}
                  finish={finish}
                />
              ))}
            </div>
            {marquee && (
              <div
                className="cv-marquee"
                style={{
                  left: marquee.x,
                  top: marquee.y,
                  width: marquee.width,
                  height: marquee.height,
                }}
              />
            )}
            {!nodes.length && (
              <div className="cv-empty">
                <LayoutDashboard />
                <h2>{t("Your canvas is ready", "画布已就绪", "畫布已就緒")}</h2>
                <p>
                  {t(
                    "Drag a clip from history or double-click to add a note.",
                    "从历史记录拖入卡片，或双击空白处添加便签。",
                    "從歷史記錄拖入卡片，或按兩下空白處新增便箋。",
                  )}
                </p>
              </div>
            )}
          </div>
          <SelectionBar
            nodes={selected}
            clips={clips}
            notify={notify}
            onCompare={onCompare}
            remove={removeSelection}
            arrange={(layout) =>
              edit((s) => ({
                ...s,
                nodes: arrange(s.nodes, selection, layout),
              }))
            }
            wrap={() => spawn("group", undefined, undefined, true)}
          />
          {selected.length < 2 && (
            <div className="cv-hint">
              <SquareDashedMousePointer />
              {t(
                "Drag to select · Space to pan",
                "拖动框选 · 按住空格平移",
                "拖曳框選 · 按住空白鍵平移",
              )}
            </div>
          )}
          <div className="cv-zoom cv-float">
            <button
              title={t("Zoom out", "缩小", "縮小")}
              disabled={zoom <= 0.25}
              onClick={() => zoomTo(zoom / 1.2)}
            >
              <Minus />
            </button>
            <button
              title={t("Reset zoom", "重置缩放", "重設縮放比例")}
              onClick={() => zoomTo(1)}
            >
              {Math.round(zoom * 100).toLocaleString(lang)}%
            </button>
            <button
              title={t("Zoom in", "放大", "放大")}
              disabled={zoom >= 2.5}
              onClick={() => zoomTo(zoom * 1.2)}
            >
              <Plus />
            </button>
            <span className="cv-divider" />
            <button
              title={t(
                "Fit to content",
                "缩放至显示全部内容",
                "縮放至顯示所有內容",
              )}
              onClick={() => setViewport(fit(nodes, size()))}
            >
              <Maximize />
            </button>
          </div>
        </div>
        {dialog && (
          <BoardDialog options={dialog} close={() => setDialog(undefined)} />
        )}
      </section>
    </div>
  );
}

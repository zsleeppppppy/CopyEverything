import { localizedMessage } from "@/lib/messages";
import { useI18n } from "@/lib/i18n";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import type { BoardState, CanvasBoard, ClipItem, Notify } from "@/types/clip";
import { clipBridge } from "@/lib/bridge";
import { historyReducer, initialize } from "./history";

export type Page = { board: CanvasBoard; state: BoardState };
let writes = Promise.resolve();
let recent: string | undefined;

// Preserve write order across fast board switches, late IPC responses and
// unmounts (Tab). No edit is stored only in a transient render closure.
function enqueue(op: () => Promise<void>) {
  const pending = writes.then(op);
  writes = pending.catch(() => undefined);
  return pending;
}

export const newPage = (title: string): Page => ({
  board: {
    id: crypto.randomUUID(),
    title,
    viewportX: 0,
    viewportY: 0,
    zoom: 1,
    updatedAt: Date.now(),
  },
  state: { nodes: [], edges: [] },
});

// Keep data-loading and autosave callbacks independent of the display language.
// A locale change must never re-open a board or interrupt an edit in progress.
function useActiveTranslator() {
  const { t } = useI18n();
  const active = useRef(t);
  useLayoutEffect(() => {
    active.current = t;
  }, [t]);
  return active;
}

export function useBoards(notify: Notify) {
  const activeT = useActiveTranslator();
  const [boards, setBoards] = useState<CanvasBoard[]>([]);
  const [page, setPage] = useState<Page>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const attempt = useRef(0);
  const load = useCallback(async (id?: string) => {
    const job = ++attempt.current;
    setError("");
    setBusy(true);
    try {
      await writes;
      let all = await clipBridge.listBoards();
      if (job !== attempt.current) return;
      if (!all.length) {
        const initial = newPage(
          activeT.current("Scratchpad", "暂存画布", "暫存畫布"),
        );
        await enqueue(() => clipBridge.saveBoard(initial.board, initial.state));
        all = [initial.board];
      }
      const board = all.find((b) => b.id === (id ?? recent)) ?? all[0];
      const state = await clipBridge.getBoardState(board.id);
      if (job !== attempt.current) return;
      recent = board.id;
      setBoards(all);
      setPage({ board, state });
    } catch (e) {
      if (job === attempt.current)
        setError(localizedMessage(e, activeT.current));
    } finally {
      if (job === attempt.current) setBusy(false);
    }
  }, []);
  useEffect(() => {
    void load();
    return () => {
      attempt.current++;
    };
  }, [load]);

  async function change(
    active: Page,
    action: "create" | "delete" | "rename" | "switch",
    value: string,
  ) {
    if (busy) return;
    setBusy(true);
    try {
      if (action === "create") {
        const next = newPage(value);
        await enqueue(() => clipBridge.saveBoard(next.board, next.state));
        await load(next.board.id);
      } else if (action === "delete") {
        await enqueue(() => clipBridge.deleteBoard(active.board.id));
        await load(boards.find((b) => b.id !== active.board.id)?.id);
      } else if (action === "rename") {
        const board = { ...active.board, title: value, updatedAt: Date.now() };
        await enqueue(() => clipBridge.saveBoard(board, active.state));
        setPage({ ...active, board });
        setBoards((prev) => prev.map((b) => (b.id === board.id ? board : b)));
      } else await load(value);
    } catch (e) {
      notify(
        activeT.current(
          "Unable to update board. ",
          "无法更新画布。",
          "無法更新畫布。",
        ) + localizedMessage(e, activeT.current),
      );
    } finally {
      setBusy(false);
    }
  }

  return { page, boards, error, busy, load, change };
}

export function useCanvasStore(page: Page, revision: number, notify: Notify) {
  const activeT = useActiveTranslator();
  const [history, dispatch] = useReducer(
    historyReducer,
    page.state,
    initialize,
  );
  const [viewport, setViewport] = useState(() => ({
    viewportX: page.board.viewportX,
    viewportY: page.board.viewportY,
    zoom: page.board.zoom,
  }));
  const [clips, setClips] = useState<Map<string, ClipItem>>(new Map());
  const { current } = history;
  // Dragging and typing must not re-fetch every referenced clipboard item.
  const clipKeys = JSON.stringify(
    [
      ...new Set(current.nodes.flatMap((n) => (n.clipId ? [n.clipId] : []))),
    ].sort(),
  );
  useEffect(() => {
    let canceled = false;
    const ids: string[] = JSON.parse(clipKeys);
    async function refresh() {
      const next = new Map<string, ClipItem>();
      const missing = new Set<string>();
      for (let i = 0; i < ids.length; i += 20) {
        if (canceled) return;
        await Promise.all(
          ids.slice(i, i + 20).map(async (id) => {
            const item = await clipBridge.getClip(id);
            if (item) next.set(id, item);
            else missing.add(id);
          }),
        );
      }
      if (canceled) return;
      setClips(next);
      if (missing.size) dispatch({ type: "invalidate", missing });
    }
    void refresh().catch((e) => {
      if (!canceled)
        notify(
          activeT.current(
            "Clip lookup failed. ",
            "无法读取剪贴记录。",
            "無法讀取剪貼記錄。",
          ) + localizedMessage(e, activeT.current),
        );
    });
    return () => {
      canceled = true;
    };
  }, [clipKeys, revision, notify]);

  const pending = useRef<Page | null>(null);
  const flush = useCallback(() => {
    const next = pending.current;
    if (!next) return writes;
    pending.current = null;
    return enqueue(() => clipBridge.saveBoard(next.board, next.state)).catch(
      (e) => {
        notify(
          activeT.current(
            "Could not save board. ",
            "无法保存画布。",
            "無法儲存畫布。",
          ) + localizedMessage(e, activeT.current),
        );
        if (!pending.current) pending.current = next;
        throw e;
      },
    );
  }, [notify]);
  const last = useRef({ current, viewport });
  useLayoutEffect(() => {
    if (last.current.current === current && last.current.viewport === viewport)
      return;
    last.current = { current, viewport };
    pending.current = {
      board: { ...page.board, ...viewport, updatedAt: Date.now() },
      state: current,
    };
    const timer = setTimeout(() => {
      void flush().catch(() => {});
    }, 220);
    return () => clearTimeout(timer);
  }, [current, viewport, page.board, flush]);

  useLayoutEffect(() => {
    const finish = () => {
      void flush().catch(() => {});
    };
    window.addEventListener("pagehide", finish);
    window.addEventListener("blur", finish);
    return () => {
      window.removeEventListener("pagehide", finish);
      window.removeEventListener("blur", finish);
      finish();
    };
  }, [flush]);

  const edit = useCallback(
    (update: (s: BoardState) => BoardState, batch?: string) =>
      dispatch({ type: "edit", update, batch }),
    [],
  );
  return { history, viewport, setViewport, dispatch, edit, flush, clips };
}

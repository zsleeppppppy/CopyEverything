import type { BoardState } from "@/types/clip";

export type History = {
  past: BoardState[];
  current: BoardState;
  future: BoardState[];
  batch?: string;
};
export const initialize = (current: BoardState): History => ({
  past: [],
  current,
  future: [],
});

export function removeNodes(state: BoardState, ids: Set<string>): BoardState {
  if (!ids.size) return state;
  return {
    nodes: state.nodes.filter((n) => !ids.has(n.id)),
    edges: state.edges.filter(
      (e) => !ids.has(e.sourceNodeId) && !ids.has(e.targetNodeId),
    ),
  };
}

export type Action =
  | { type: "undo" | "redo" | "break" }
  | { type: "invalidate"; missing: Set<string> }
  | { type: "edit"; update: (s: BoardState) => BoardState; batch?: string };

export function historyReducer(s: History, action: Action): History {
  switch (action.type) {
    case "undo": {
      const current = s.past.at(-1);
      return current
        ? {
            current,
            past: s.past.slice(0, -1),
            future: [s.current, ...s.future],
          }
        : s;
    }
    case "redo": {
      const current = s.future[0];
      return current
        ? { current, past: [...s.past, s.current], future: s.future.slice(1) }
        : s;
    }
    case "break":
      return { ...s, batch: undefined };
    case "invalidate": {
      const filter = (page: BoardState) =>
        removeNodes(
          page,
          new Set(
            page.nodes
              .filter((n) => n.clipId && action.missing.has(n.clipId))
              .map((n) => n.id),
          ),
        );
      return {
        current: filter(s.current),
        past: s.past.map(filter),
        future: s.future.map(filter),
      };
    }
    case "edit": {
      const current = action.update(s.current);
      if (current === s.current) return s;
      if (action.batch && action.batch === s.batch) return { ...s, current };
      return {
        past: [...s.past.slice(-49), s.current],
        current,
        future: [],
        batch: action.batch,
      };
    }
  }
}

import type { ClipItem } from "@/types/clip";

export const canvasAddEvent = "copyeverything-canvas-add";

// Keep just the id during the view transition. In particular, never put
// copied secrets in a drag payload or a second persistent canvas store.
let queued: string | null = null;
export function queueCanvasClip(item: ClipItem) {
  queued = item.id;
  window.dispatchEvent(new Event(canvasAddEvent));
}

export function takeQueuedId() {
  const next = queued;
  queued = null;
  return next;
}

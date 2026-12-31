import { resolveAction, shortcutLabel } from "@/lib/shortcuts";
import type { AppSettings } from "@/types/clip";

type CanvasAction =
  | "focusSearch"
  | "selectAll"
  | "canvasUndo"
  | "canvasRedo"
  | "canvasClear"
  | "canvasDelete";

/** Text editing and pointer gestures take priority over board commands. */
export function canvasCommand(
  settings: AppSettings,
  event: KeyboardEvent,
  context: { blocked: boolean; editing: boolean; buttonFocused: boolean },
): CanvasAction | "pan" | "blur" | undefined {
  if (context.blocked || event.defaultPrevented || event.isComposing) return;
  const plain = !(
    event.metaKey ||
    event.ctrlKey ||
    event.altKey ||
    event.shiftKey
  );
  const action = resolveAction(settings, event, "canvas");
  if (context.editing) {
    if (plain && event.key === "Escape") return "blur";
    // Retain Cmd/Ctrl+K while keeping ordinary typing and native editor
    // shortcuts such as select-all, undo and deletion in the field.
    if (action === "focusSearch" && (event.metaKey || event.ctrlKey))
      return action;
    return;
  }
  switch (action) {
    case "focusSearch":
    case "selectAll":
    case "canvasUndo":
    case "canvasRedo":
    case "canvasClear":
    case "canvasDelete":
      return action;
    case undefined:
      if (plain && event.code === "Space" && !context.buttonFocused)
        return "pan";
  }
}

export function canvasTitle(
  settings: AppSettings,
  action: CanvasAction,
  title: string,
) {
  return settings.keybindings?.[action]
    ? `${title} · ${shortcutLabel(settings, action)}`
    : title;
}

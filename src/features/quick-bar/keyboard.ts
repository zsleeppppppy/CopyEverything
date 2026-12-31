import { resolveAction } from "@/lib/shortcuts";
import { modalActive, useClips } from "@/store/useClipStore";

/** Shell and Quick Bar share the same native editing and focus safeguards. */
export function viewAction(event: KeyboardEvent) {
  const { dialog, settings, mode } = useClips.getState();
  // Some WebKit IMEs report 229 on the final key even after compositionend.
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.keyCode === 229 ||
    dialog ||
    modalActive()
  )
    return;
  const action = resolveAction(settings, event, mode);
  const target = event.target;
  const input = target instanceof HTMLInputElement ? target : undefined;
  const search = input?.id === "clip-query";
  if (!action) {
    // A native search field clears on Escape even after dismiss is rebound.
    if (search && event.key === "Escape" && settings.keybindings.dismiss)
      event.preventDefault();
    return;
  }
  const modified = event.ctrlKey || event.metaKey || event.altKey;
  if (
    target instanceof HTMLElement &&
    target.closest("button,summary,[role=button]") &&
    (event.key === "Enter" || event.key === " ") &&
    !modified
  )
    return;
  if (
    (event.ctrlKey || event.metaKey) &&
    !event.shiftKey &&
    !event.altKey &&
    (event.code === "KeyC" || event.key.toLowerCase() === "c") &&
    (window.getSelection()?.toString() ||
      (input && input.selectionStart !== input.selectionEnd))
  )
    return;

  const editor =
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLElement && target.isContentEditable);
  if (!modified) {
    if (
      (event.key === "Backspace" || event.key === "Delete") &&
      (editor || input?.value)
    )
      return;
    if (
      (event.code === "Slash" || event.key === "?" || event.key === "/") &&
      (editor || input?.value)
    )
      return;
  }
  if (action === "switchMode" || action === "preferences" || action === "help")
    return action;
  if (mode !== "quick" || editor || (input && !search)) return;
  if (target instanceof HTMLSelectElement && action !== "focusSearch") return;
  return action;
}

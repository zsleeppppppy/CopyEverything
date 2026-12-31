import { describe, expect, it } from "vitest";
import { defaults } from "@/lib/mock";
import { isMac, shortcutLabel } from "@/lib/shortcuts";
import { canvasCommand, canvasTitle } from "./canvasKeys";

const board = { blocked: false, editing: false, buttonFocused: false };
const editor = { ...board, editing: true };
const mod = isMac ? { metaKey: true } : { ctrlKey: true };
const custom = {
  ...defaults,
  keybindings: {
    focusSearch: "CommandOrControl+F",
    selectAll: "Alt+Space",
    canvasUndo: "F6",
    canvasRedo: "F7",
    canvasDelete: "CommandOrControl+Backspace",
    canvasClear: "Shift+Escape",
  },
};
function press(code: string, flags: Partial<KeyboardEvent> = {}) {
  return {
    code,
    key:
      code === "Space"
        ? " "
        : code.startsWith("Key")
          ? code.slice(3).toLowerCase()
          : code,
    ...flags,
  } as KeyboardEvent;
}

describe("canvas keyboard commands", () => {
  it.each([
    ["focusSearch", press("KeyK", mod), press("KeyF", mod)],
    ["selectAll", press("KeyA", mod), press("Space", { altKey: true })],
    ["canvasUndo", press("KeyZ", mod), press("F6")],
    ["canvasRedo", press("KeyZ", { ...mod, shiftKey: true }), press("F7")],
    ["canvasDelete", press("Delete"), press("Backspace", mod)],
    ["canvasDelete", press("Backspace"), press("Backspace", mod)],
    ["canvasClear", press("Escape"), press("Escape", { shiftKey: true })],
  ] as const)(
    "switches %s without retaining the old chord",
    (action, original, replacement) => {
      expect(canvasCommand(defaults, original, board)).toBe(action);
      expect(canvasCommand(custom, original, board)).toBeUndefined();
      expect(canvasCommand(custom, replacement, board)).toBe(action);
      expect(canvasCommand(defaults, original, board)).toBe(action);
      expect(canvasTitle(defaults, action, "标题")).toBe("标题");
      expect(canvasTitle(custom, action, "标题")).toBe(
        "标题 · " + shortcutLabel(custom, action),
      );
    },
  );
  it("leaves text edits, including custom destructive keybindings, to the editor", () => {
    for (const key of [
      press("KeyA", mod),
      press("KeyZ", mod),
      press("KeyZ", { ...mod, shiftKey: true }),
      press("Space"),
      press("Delete"),
      press("Backspace"),
      press("Backspace", mod),
      press("F6"),
      press("Escape", { shiftKey: true }),
    ]) {
      expect(canvasCommand(defaults, key, editor)).toBeUndefined();
      expect(canvasCommand(custom, key, editor)).toBeUndefined();
    }
    expect(canvasCommand(defaults, press("KeyK", mod), editor)).toBe(
      "focusSearch",
    );
    expect(canvasCommand(custom, press("Escape"), editor)).toBe("blur");
  });
  it("does not intercept shell bindings or pan with a modified Space", () => {
    expect(canvasCommand(defaults, press("Space"), board)).toBe("pan");
    expect(
      canvasCommand(defaults, press("Space"), {
        ...board,
        buttonFocused: true,
      }),
    ).toBeUndefined();
    for (const key of [
      press("Space", mod),
      press("Space", { shiftKey: true }),
      press("Space", { altKey: true }),
      press("Tab"),
      press("Comma", mod),
      press("Slash", { shiftKey: true }),
    ])
      expect(canvasCommand(defaults, key, board)).toBeUndefined();
  });
  it("ignores composition, cancelled events, open dialogs and ongoing drags", () => {
    for (const key of [press("Delete"), press("KeyK", mod), press("Space")]) {
      expect(
        canvasCommand(defaults, key, { ...board, blocked: true }),
      ).toBeUndefined();
      expect(
        canvasCommand(
          defaults,
          press(key.code, { ...key, isComposing: true }),
          board,
        ),
      ).toBeUndefined();
      expect(
        canvasCommand(
          defaults,
          press(key.code, { ...key, defaultPrevented: true }),
          board,
        ),
      ).toBeUndefined();
    }
  });
});

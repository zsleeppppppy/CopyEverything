import { describe, expect, it } from "vitest";
import { defaults } from "./mock";
import {
  actions,
  assigned,
  assignShortcut,
  bindingError,
  bindings,
  chordFromEvent,
  encodeShortcut,
  isMac,
  parseShortcut,
  pasteAction,
  resolveAction,
  shortcutLabel,
} from "./shortcuts";

const stroke = (code: string, changes: Partial<KeyboardEvent> = {}) =>
  ({
    code,
    key: code,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    ...changes,
  }) as KeyboardEvent;
const mod = isMac ? { metaKey: true } : { ctrlKey: true };

describe("shortcut assignment", () => {
  it.each([true, false])(
    "keeps every factory shortcut usable without collisions (mac=%s)",
    (mac) => {
      for (const a of actions) {
        const key = assigned(defaults, a);
        const decoded = parseShortcut(key, mac);
        expect(encodeShortcut(decoded), a).toBe(bindings[a][1]);
        expect(bindingError(defaults, a, decoded, mac), a).toBeUndefined();
      }
    },
  );
  it("canonicalizes old Ctrl preferences without confusing Mac modifiers", () => {
    expect(encodeShortcut(parseShortcut("Control+Shift+KeyU", false))).toBe(
      "CommandOrControl+Shift+U",
    );
    expect(encodeShortcut(parseShortcut("Control+Shift+KeyU", true))).toBe(
      "Control+Shift+U",
    );
    expect(encodeShortcut(parseShortcut("Option+Cmd+Digit9", true))).toBe(
      "CommandOrControl+Alt+9",
    );
    expect(encodeShortcut(parseShortcut("Win+Ctrl+Digit3", false))).toBe(
      "CommandOrControl+Super+3",
    );
    expect(shortcutLabel(defaults, "toggle", true)).toBe("⌘ ⇧ V");
    expect(shortcutLabel(defaults, "toggle", false)).toBe("Ctrl+Shift+V");
    expect(shortcutLabel(defaults, "help")).toBe("?");
  });
  it("uses physical key codes regardless of printed character and modifier order", () => {
    const key = stroke("KeyV", {
      metaKey: true,
      ctrlKey: true,
      altKey: true,
      key: "√",
    });
    expect(encodeShortcut(chordFromEvent(key, true))).toBe(
      "CommandOrControl+Control+Alt+V",
    );
    expect(encodeShortcut(chordFromEvent(key, false))).toBe(
      "CommandOrControl+Super+Alt+V",
    );
    expect(chordFromEvent(stroke("NumpadEnter")).key).toBe("Enter");
    expect(encodeShortcut(chordFromEvent(stroke("", { key: "?" })))).toBe(
      "Shift+Slash",
    );
  });
  it("permits sharing between disjoint views, checks shared and global bindings in both", () => {
    const s = assignShortcut(
      defaults,
      "next",
      parseShortcut("CommandOrControl+Alt+Y"),
    );
    const c = parseShortcut("Alt+CommandOrControl+Y");
    expect(bindingError(s, "toggle", c)).toBe("next");
    expect(bindingError(s, "next", c)).toBeUndefined();
    expect(bindingError(s, "canvasDelete", c)).toBeUndefined();
    expect(bindingError(s, "switchMode", c)).toBe("next");
    expect(
      bindingError(s, "canvasUndo", parseShortcut(defaults.shortcut)),
    ).toBe("toggle");
    expect(bindingError(s, "pin", parseShortcut("CommandOrControl+1"))).toBe(
      "paste1",
    );
    expect(
      bindingError(s, "toggle", parseShortcut("CommandOrControl+Shift+Z")),
    ).toBe("canvasRedo");
  });
  it("protects typing, global paste, canvas pan and modifier-only input", () => {
    expect(bindingError(defaults, "help", parseShortcut("K"))).toBe("typing");
    expect(bindingError(defaults, "copy", parseShortcut("Shift+5"))).toBe(
      "typing",
    );
    expect(bindingError(defaults, "canvasUndo", parseShortcut("Space"))).toBe(
      "pan",
    );
    expect(bindingError(defaults, "toggle", parseShortcut("Shift+V"))).toBe(
      "modifier",
    );
    expect(
      bindingError(defaults, "toggle", parseShortcut("CommandOrControl+V")),
    ).toBe("systemPaste");
    expect(bindingError(defaults, "toggle", parseShortcut("Alt+"))).toBe("key");
  });
  it("preserves the legacy global field and removes redundant local overrides", () => {
    const updated = assignShortcut(
      defaults,
      "toggle",
      parseShortcut("Alt+ArrowUp"),
    );
    const local = assignShortcut(updated, "plainPaste", parseShortcut("F8"));
    expect(local.shortcut).toBe("Alt+ArrowUp");
    expect(local.keybindings).toEqual({ plainPaste: "F8" });
    expect(
      assignShortcut(local, "plainPaste", parseShortcut("Shift+Enter")),
    ).toEqual(updated);
    expect(defaults.keybindings).toEqual({});
  });
});

describe("shortcut dispatch", () => {
  it("uses exact modifiers and the active view", () => {
    expect(resolveAction(defaults, stroke("KeyZ", mod), "quick")).toBe(
      "undoDelete",
    );
    expect(resolveAction(defaults, stroke("KeyZ", mod), "canvas")).toBe(
      "canvasUndo",
    );
    expect(
      resolveAction(
        defaults,
        stroke("KeyZ", { ...mod, shiftKey: true }),
        "canvas",
      ),
    ).toBe("canvasRedo");
    expect(
      resolveAction(
        defaults,
        stroke("KeyZ", { ...mod, shiftKey: true }),
        "quick",
      ),
    ).toBeUndefined();
    expect(
      resolveAction(
        defaults,
        stroke("KeyV", { ...mod, shiftKey: true }),
        "quick",
      ),
    ).toBeUndefined();
    expect(
      resolveAction(
        defaults,
        stroke("ArrowUp", { isComposing: true }),
        "quick",
      ),
    ).toBeUndefined();
    expect(
      resolveAction(
        defaults,
        stroke("ArrowUp", { defaultPrevented: true }),
        "quick",
      ),
    ).toBeUndefined();
    for (let i = 1; i <= 9; i++)
      expect(resolveAction(defaults, stroke("Digit" + i, mod), "quick")).toBe(
        pasteAction(i),
      );
  });
  it("updates immediately and retires aliases of a rebound action", () => {
    const s = assignShortcut(defaults, "delete", parseShortcut("Alt+D"));
    expect(resolveAction(defaults, stroke("Delete"), "quick")).toBe("delete");
    expect(resolveAction(s, stroke("Backspace", mod), "quick")).toBeUndefined();
    expect(resolveAction(s, stroke("Delete"), "quick")).toBeUndefined();
    expect(resolveAction(s, stroke("KeyD", { altKey: true }), "quick")).toBe(
      "delete",
    );
    expect(resolveAction(s, stroke("Delete"), "canvas")).toBe("canvasDelete");
    const mapped = assignShortcut(defaults, "next", parseShortcut("Delete"));
    expect(resolveAction(mapped, stroke("Delete"), "quick")).toBe("next");
    expect(resolveAction(mapped, stroke("ArrowDown"), "quick")).toBeUndefined();
  });
});

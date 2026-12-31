import type { AppSettings, ShortcutAction } from "@/types/clip";

export type Mode = "quick" | "canvas";
type Scope = Mode | "both" | "global";
export type { ShortcutAction };
export const isMac =
  typeof navigator !== "undefined" && /Mac/.test(navigator.platform);
const mod = "CommandOrControl";
export const positions = [
  "paste1",
  "paste2",
  "paste3",
  "paste4",
  "paste5",
  "paste6",
  "paste7",
  "paste8",
  "paste9",
] as const;
export function pasteAction(position: number) {
  return positions[position - 1];
}

// Store only overrides. The globally registered shortcut retains the same
// string field as older versions, independent of the active application view.
export const bindings = {
  toggle: ["global", mod + "+Shift+V"],
  switchMode: ["both", "Tab"],
  focusSearch: ["both", mod + "+K"],
  preferences: ["both", mod + "+Comma"],
  help: ["both", "Shift+Slash"],
  previous: ["quick", "ArrowUp"],
  next: ["quick", "ArrowDown"],
  paste: ["quick", "Enter"],
  plainPaste: ["quick", "Shift+Enter"],
  copy: ["quick", mod + "+C"],
  pin: ["quick", mod + "+P"],
  delete: ["quick", mod + "+Backspace"],
  undoDelete: ["quick", mod + "+Z"],
  dismiss: ["quick", "Escape"],
  selectAll: ["canvas", mod + "+A"],
  canvasUndo: ["canvas", mod + "+Z"],
  canvasRedo: ["canvas", mod + "+Shift+Z"],
  canvasDelete: ["canvas", "Delete"],
  canvasClear: ["canvas", "Escape"],
  paste1: ["quick", mod + "+1"],
  paste2: ["quick", mod + "+2"],
  paste3: ["quick", mod + "+3"],
  paste4: ["quick", mod + "+4"],
  paste5: ["quick", mod + "+5"],
  paste6: ["quick", mod + "+6"],
  paste7: ["quick", mod + "+7"],
  paste8: ["quick", mod + "+8"],
  paste9: ["quick", mod + "+9"],
} as const satisfies Record<ShortcutAction, readonly [Scope, string]>;
export const actions = Object.keys(bindings) as ShortcutAction[];

export const modifiers = [
  "CommandOrControl",
  "Control",
  "Super",
  "Shift",
  "Alt",
] as const;
export type Modifier = (typeof modifiers)[number];
export type Chord = { mods: Modifier[]; key: string };
export const mainKeyNames: Record<string, string> = {
  Escape: "Esc",
  Tab: "Tab",
  Backspace: "⌫",
  Delete: "Del",
  Enter: "↵",
  Space: "Space",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  Backquote: "`",
  Minus: "-",
  Equal: "=",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Semicolon: ";",
  Quote: "'",
  Comma: ",",
  Period: ".",
  Slash: "/",
};
export function isMainKey(key: string) {
  return (
    Object.hasOwn(mainKeyNames, key) ||
    /^(?:[A-Z0-9]|F(?:[1-9]|1[0-9]|2[0-4]))$/.test(key)
  );
}
function keyCode(key: string) {
  return key.replace(/^Key(?=[A-Z]$)|^Digit(?=\d$)/, "");
}

export function parseShortcut(text: string, mac = isMac): Chord {
  const parts = text.split("+");
  const key = keyCode(parts.pop() ?? "");
  const list = parts.map((m) => {
    if (m === "Control" || m === "Ctrl") return mac ? "Control" : mod;
    if (["Super", "Command", "Cmd", "Win"].includes(m))
      return mac ? mod : "Super";
    if (m === "Option") return "Alt";
    return m;
  });
  return { mods: modifiers.filter((m) => list.includes(m)), key };
}
export function encodeShortcut({ mods, key }: Chord) {
  return [...modifiers.filter((m) => mods.includes(m)), key].join("+");
}
export function assigned(settings: AppSettings, action: ShortcutAction) {
  return action === "toggle"
    ? settings.shortcut
    : (settings.keybindings?.[action] ?? bindings[action][1]);
}
export function assignShortcut(
  settings: AppSettings,
  action: ShortcutAction,
  chord: Chord,
) {
  const value = encodeShortcut(chord);
  if (action === "toggle") return { ...settings, shortcut: value };
  const keybindings = { ...settings.keybindings };
  if (value === bindings[action][1]) delete keybindings[action];
  else keybindings[action] = value;
  return { ...settings, keybindings };
}
export function keyName(key: string, mac = isMac) {
  if (key === mod) return mac ? "⌘" : "Ctrl";
  if (key === "Control") return mac ? "⌃" : "Ctrl";
  if (key === "Shift") return mac ? "⇧" : "Shift";
  if (key === "Alt") return mac ? "⌥" : "Alt";
  if (key === "Super") return "Win";
  if (key === "Backspace" && !mac) return "Backspace";
  if (key === "Enter" && !mac) return "Enter";
  return mainKeyNames[key] ?? key;
}
export function shortcutLabel(
  settings: AppSettings,
  action: ShortcutAction,
  mac = isMac,
) {
  const chord = parseShortcut(assigned(settings, action), mac);
  if (encodeShortcut(chord) === "Shift+Slash") return "?";
  return [...chord.mods, chord.key]
    .map((k) => keyName(k, mac))
    .join(mac ? " " : "+");
}

type Press = Pick<
  KeyboardEvent,
  "metaKey" | "ctrlKey" | "altKey" | "shiftKey" | "key" | "code"
>;
export function chordFromEvent(e: Press, mac = isMac): Chord {
  const mods: Modifier[] = [];
  if (mac ? e.metaKey : e.ctrlKey) mods.push(mod);
  if (mac ? e.ctrlKey : e.metaKey) mods.push(mac ? "Control" : "Super");
  if (e.shiftKey || (e.key === "?" && (!e.code || e.code === "Slash")))
    mods.push("Shift");
  if (e.altKey) mods.push("Alt");
  const raw = e.code || (e.key.length === 1 ? e.key.toUpperCase() : e.key);
  const key =
    raw === "NumpadEnter"
      ? "Enter"
      : raw === "?"
        ? "Slash"
        : raw === ","
          ? "Comma"
          : keyCode(raw);
  return { mods, key };
}
function overlapping(a: Scope, b: Scope) {
  return (
    a === b || a === "global" || b === "global" || a === "both" || b === "both"
  );
}
export type BindingError =
  "key" | "modifier" | "typing" | "systemPaste" | "pan" | ShortcutAction;
export function bindingError(
  settings: AppSettings,
  action: ShortcutAction,
  chord: Chord,
  mac = isMac,
): BindingError | undefined {
  if (!isMainKey(chord.key)) return "key";
  const value = encodeShortcut(chord);
  const strong = chord.mods.some((m) => m !== "Shift");
  if (action === "toggle" && !strong) return "modifier";
  if (chord.key === "Space" && !strong && bindings[action][0] !== "quick")
    return "pan";
  if (
    !strong &&
    !/^(?:F\d+|Arrow\w+|Tab|Enter|Backspace|Delete|Escape)$/.test(chord.key) &&
    !(action === "help" && value === "Shift+Slash")
  )
    return "typing";
  // CopyEverything itself invokes the OS paste command after restoring focus.
  if (action === "toggle" && value === mod + "+V") return "systemPaste";
  return actions.find(
    (a) =>
      a !== action &&
      overlapping(bindings[a][0], bindings[action][0]) &&
      encodeShortcut(parseShortcut(assigned(settings, a), mac)) === value,
  );
}

const maps = new WeakMap<
  AppSettings,
  Record<Mode, Map<string, ShortcutAction>>
>();
function lookup(settings: AppSettings, mode: Mode) {
  let both = maps.get(settings);
  if (!both) {
    both = { quick: new Map(), canvas: new Map() };
    for (const action of actions) {
      const scope = bindings[action][0];
      if (scope === "global") continue;
      const value = encodeShortcut(parseShortcut(assigned(settings, action)));
      if (scope !== "canvas") both.quick.set(value, action);
      if (scope !== "quick") both.canvas.set(value, action);
    }
    maps.set(settings, both);
  }
  return both[mode];
}

// Exact user assignments take precedence over legacy alternate keys. Leave
// native text selection, IME and focus checks to the view handling the action.
export function resolveAction(
  settings: AppSettings,
  e: KeyboardEvent,
  mode: Mode,
): ShortcutAction | undefined {
  if (e.isComposing || e.defaultPrevented) return;
  const chord = chordFromEvent(e);
  if (!isMainKey(chord.key)) return;
  const table = lookup(settings, mode);
  const combo = encodeShortcut(chord);
  const exact = table.get(combo);
  if (exact) return exact;
  // Older versions accepted Ctrl as well as Command for default local commands.
  if (isMac && e.ctrlKey && !e.metaKey) {
    const fallback = table.get(combo.replace(/^Control\+/, mod + "+"));
    if (fallback && fallback !== "toggle" && !settings.keybindings?.[fallback])
      return fallback;
  }
  const overrides = settings.keybindings ?? {};
  if (combo === "Shift+Tab" && !overrides.switchMode) return "switchMode";
  if (mode === "quick") {
    if (combo === "Slash" && !overrides.focusSearch) return "focusSearch";
    if (
      chord.key === "N" &&
      e.ctrlKey &&
      !e.shiftKey &&
      !e.altKey &&
      !e.metaKey &&
      !overrides.next
    )
      return "next";
    if (
      (combo === "Backspace" ||
        combo === "Delete" ||
        combo === mod + "+Delete" ||
        combo === "Control+Delete") &&
      !overrides.delete
    )
      return "delete";
  } else if (combo === "Backspace" && !overrides.canvasDelete)
    return "canvasDelete";
}

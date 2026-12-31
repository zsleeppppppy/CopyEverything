import { localizedMessage } from "@/lib/messages";
import { translator } from "@/lib/i18n";
import { create } from "zustand";
import { clipBridge } from "@/lib/bridge";
import { defaults } from "@/lib/mock";
import type { AppSettings, ClipItem, StorageStats } from "@/types/clip";

type Options = "General" | "Privacy" | "Storage" | "Shortcuts";
export type Dialog =
  | { type: "settings"; page: Options; clear?: boolean }
  | { type: "edit"; item: ClipItem; fileIndex?: number }
  | { type: "compare"; item: ClipItem; second?: ClipItem };
interface State {
  mode: "quick" | "canvas";
  revision: number;
  query: string;
  activeId: string;
  pending: string[];
  dialog?: Dialog;
  toast?: { message: string; undo?: () => void };
  stats: StorageStats;
  settings: AppSettings;
  ready: boolean;
  notify: (message: string, undo?: () => void) => void;
  refresh: () => void;
  save: (
    settings: AppSettings,
    screenshotsToClipboard?: boolean,
  ) => Promise<void>;
  remove: (item: ClipItem) => void;
}
let timer: ReturnType<typeof setTimeout>;
export const useClips = create<State>((set, get) => ({
  mode: "quick",
  revision: 0,
  query: "",
  activeId: "",
  pending: [],
  stats: { bytes: 0, count: 0, pinned: 0, sources: [] },
  settings: defaults,
  ready: false,
  notify(message, undo) {
    clearTimeout(timer);
    const t = translator(get().settings.language);
    set({ toast: { message: localizedMessage(message, t), undo } });
    timer = setTimeout(() => set({ toast: undefined }), undo ? 4400 : 3000);
  },
  refresh() {
    set((s) => ({ revision: s.revision + 1 }));
    void clipBridge
      .stats(get().dialog?.type === "settings")
      .then((stats) => set({ stats }))
      .catch((e) => get().notify(String(e)));
  },
  async save(settings, screenshotsToClipboard) {
    await clipBridge.saveSettings(settings, screenshotsToClipboard);
    set({ settings });
    get().refresh();
  },
  remove(item) {
    if (get().pending.includes(item.id)) return;
    set((s) => ({ pending: [...s.pending, item.id] }));
    function finish() {
      set((s) => ({ pending: s.pending.filter((id) => id !== item.id) }));
    }
    const deletion = setTimeout(async () => {
      try {
        await clipBridge.deleteClip(item.id);
        get().refresh();
      } catch (e) {
        get().notify(String(e));
      } finally {
        finish();
      }
    }, 4500);
    get().notify("Clip deleted", () => {
      clearTimeout(deletion);
      finish();
      set({ activeId: item.id, toast: undefined });
    });
  },
}));
export const change = useClips.setState;
export const notify = useClips.getState().notify;
export const refresh = useClips.getState().refresh;
export const onEdit = (item: ClipItem, fileIndex?: number) =>
  change({ dialog: { type: "edit", item, fileIndex } });
export const onCompare = (item: ClipItem, second?: ClipItem) =>
  change({ dialog: { type: "compare", item, second } });
export const modKey =
  typeof navigator !== "undefined" && /Mac/.test(navigator.platform)
    ? "⌘"
    : "Ctrl";
export const modalActive = () =>
  !!document.querySelector('dialog[open],[role="dialog"]');
export function focusSearch() {
  const input = document.querySelector<HTMLInputElement>("#clip-query");
  input?.focus();
  input?.select();
}
export function navigate(current: number, length: number, delta: number) {
  return Math.max(0, Math.min(length - 1, current + delta));
}

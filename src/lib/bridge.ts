import type {
  AppSettings,
  BoardState,
  CanvasBoard,
  ClipItem,
  PasteResult,
  SearchFilter,
  StorageStats,
} from "@/types/clip";
import type { ToolBridge } from "@/types/actions";
import { filterClips } from "./search";
import { mock, commit, prune, insert } from "./mock";
export { createMockClip } from "./mock";
declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}
export function isTauriRuntime() {
  return typeof window !== "undefined" && Boolean(window.__TAURI_INTERNALS__);
}
async function tauriInvoke<T>(
  cmd: string,
  args?: Record<string, unknown>,
): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}
export function blobUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
async function pngBlob(url: string) {
  if (!url.startsWith("data:image/")) throw Error("Invalid local image");
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  canvas.getContext("2d")!.drawImage(image, 0, 0);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(Error("Could not render image"))),
      "image/png",
    ),
  );
}

const tools: ToolBridge = {
  async getClip(id) {
    if (isTauriRuntime())
      return tauriInvoke<ClipItem | null>("get_clip", { id });
    return (
      mock().items.find(
        (i) => i.id === id && (!i.expiresAt || i.expiresAt > Date.now()),
      ) ?? null
    );
  },
  async copyText(text) {
    if (isTauriRuntime()) return tauriInvoke<void>("copy_text", { text });
    if (!navigator.clipboard?.writeText)
      throw Error(
        "Clipboard access unavailable. Use localhost or the desktop app.",
      );
    await navigator.clipboard.writeText(text);
  },
  async copyImage(dataUrl) {
    if (isTauriRuntime()) return tauriInvoke<void>("copy_image", { dataUrl });
    await navigator.clipboard.write([
      new ClipboardItem({ "image/png": pngBlob(dataUrl) }),
    ]);
  },
  async saveImage(dataUrl) {
    if (isTauriRuntime())
      return tauriInvoke<ClipItem>("save_image", { dataUrl });
    return insert("Edited image", dataUrl, "CopyEverything");
  },
  async imageUrl(item, thumb = false, fileIndex = 0) {
    if (isTauriRuntime())
      return tauriInvoke<string>("image_url", {
        id: item.id,
        thumb,
        fileIndex,
      });
    if (item.kind === "file" && Array.isArray(item.previewMeta.mockImages)) {
      const image: unknown = item.previewMeta.mockImages[fileIndex];
      if (typeof image === "string" && image.startsWith("data:image/"))
        return image;
      throw Error("Image unavailable");
    }
    if (!item.blobPath?.startsWith("data:image/"))
      throw Error("Image unavailable");
    return item.blobPath;
  },
  async download(name, dataUrl) {
    if (isTauriRuntime()) {
      await tauriInvoke("download", { name, dataUrl });
      return;
    }
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = name;
    a.click();
  },
  async saveBoard(board, data) {
    if (isTauriRuntime())
      return tauriInvoke<void>("save_board", { board, data });
    const m = mock();
    m.boards = [{ ...board }, ...m.boards.filter((b) => b.id !== board.id)];
    m.data[board.id] = structuredClone(data);
    commit(m);
  },
  async deleteBoard(boardId) {
    if (isTauriRuntime()) return tauriInvoke<void>("delete_board", { boardId });
    const m = mock();
    if (m.boards.length <= 1) throw Error("Keep at least one board");
    m.boards = m.boards.filter((b) => b.id !== boardId);
    delete m.data[boardId];
    commit(m);
  },
};

export const clipBridge = {
  ...tools,
  async frontendReady() {
    if (isTauriRuntime()) await tauriInvoke<void>("frontend_ready");
  },
  async listClips(filter: SearchFilter): Promise<ClipItem[]> {
    if (isTauriRuntime()) return tauriInvoke("list_clips", { filter });
    const m = mock();
    return filterClips(m.items, filter, m.settings.enablePinyinSearch);
  },
  async copyClip(id: string) {
    if (isTauriRuntime()) return tauriInvoke<void>("copy_clip", { id });
    const item = await tools.getClip(id);
    if (!item) throw Error("Clip expired");
    if (item.kind === "image")
      return tools.copyImage(await tools.imageUrl(item));
    return tools.copyText(item.textContent);
  },
  async pasteClip(id: string, plainTextOnly = false): Promise<PasteResult> {
    if (isTauriRuntime())
      return tauriInvoke("paste_clip", { id, plainTextOnly });
    await this.copyClip(id);
    return {
      pasted: false,
      message: "Copied to clipboard · Auto-paste is available on desktop",
    };
  },
  async togglePin(id: string): Promise<ClipItem | null> {
    if (isTauriRuntime()) return tauriInvoke("toggle_pin_clip", { id });
    const m = mock(),
      item = await tools.getClip(id);
    if (!item) return null;
    item.isPinned = !item.isPinned;
    const ttl = m.settings.sensitiveAutoExpireMinutes;
    item.expiresAt =
      !item.isPinned && item.isSensitive && ttl
        ? Date.now() + ttl * 60000
        : null;
    commit(m);
    return item;
  },
  async deleteClip(id: string) {
    if (isTauriRuntime()) return tauriInvoke<void>("delete_clip", { id });
    prune(mock(), false, id);
  },
  async listBoards(): Promise<CanvasBoard[]> {
    return isTauriRuntime()
      ? tauriInvoke("list_canvas_boards")
      : structuredClone(mock().boards);
  },
  async getBoardState(boardId: string): Promise<BoardState> {
    if (isTauriRuntime())
      return tauriInvoke("get_canvas_board_state", { boardId });
    const m = mock();
    prune(m);
    return structuredClone(m.data[boardId] ?? { nodes: [], edges: [] });
  },
  async getSettings(): Promise<AppSettings> {
    return isTauriRuntime()
      ? tauriInvoke("get_settings")
      : { ...mock().settings };
  },
  async setShortcutPickerOpen(open: boolean) {
    if (isTauriRuntime())
      await tauriInvoke<void>("set_shortcut_picker_open", { open });
  },
  async screenshotTarget(): Promise<boolean | null> {
    return isTauriRuntime() ? tauriInvoke("screenshot_target") : null;
  },
  async saveSettings(settings: AppSettings, screenshotsToClipboard?: boolean) {
    if (isTauriRuntime())
      return tauriInvoke<void>("save_settings", {
        settings,
        screenshotsToClipboard,
      });
    const m = mock();
    m.settings = { ...settings };
    prune(m);
    commit(m);
  },
  async stats(includeSize = true): Promise<StorageStats> {
    if (isTauriRuntime()) return tauriInvoke("stats", { includeSize });
    const m = mock();
    prune(m);
    return {
      count: m.items.length,
      pinned: m.items.filter((i) => i.isPinned).length,
      bytes: includeSize ? new Blob([JSON.stringify(m)]).size : 0,
      sources: [
        ...new Set(m.items.flatMap((i) => (i.sourceApp ? [i.sourceApp] : []))),
      ].sort(),
    };
  },
  async clearUnpinned() {
    if (isTauriRuntime()) return tauriInvoke<void>("clear_unpinned");
    prune(mock(), true);
  },
  async backup() {
    if (isTauriRuntime()) return tauriInvoke<void>("export_backup");
    const settings = await this.getSettings();
    const boards = [];
    for (const board of await this.listBoards())
      boards.push({ ...board, ...(await this.getBoardState(board.id)) });
    const clips = await this.listClips({ query: "", limit: 1000000 });
    for (let i = 0; i < clips.length; i++) {
      if (clips[i].kind === "image")
        clips[i] = {
          ...clips[i],
          blobPath: await tools.imageUrl(clips[i]),
          thumbnailPath: null,
        };
    }
    // Keep the original backup schema identifier for existing readers.
    const backup = {
      format: "clipbench-1",
      exportedAt: new Date().toISOString(),
      settings,
      boards,
      clips,
    };
    await tools.download(
      "CopyEverything-backup.json",
      await blobUrl(
        new Blob([JSON.stringify(backup)], { type: "application/json" }),
      ),
    );
  },
  async ingest(text: string, file?: File) {
    if (isTauriRuntime() || mock().settings.paused) return;
    if (file)
      return insert(
        "Pasted image",
        await blobUrl(await pngBlob(await blobUrl(file))),
      );
    if (text.trim()) return insert(text);
  },
  async hide() {
    if (isTauriRuntime()) await tauriInvoke("hide_window");
  },
  async shortcutReady() {
    return isTauriRuntime() ? tauriInvoke<boolean>("shortcut_status") : true;
  },
  async subscribe(
    onChange: () => void,
    onSettings: () => void,
    reveal: () => void,
    preferences: (page: string) => void,
    warning: (message: string) => void,
  ) {
    if (isTauriRuntime()) {
      const { listen } = await import("@tauri-apps/api/event");
      const off = await Promise.all([
        listen("copyeverything://clip-added", onChange),
        listen("copyeverything://settings", onSettings),
        listen("copyeverything://reveal", reveal),
        listen("copyeverything://shortcut-recorded", () => {
          window.dispatchEvent(new Event("shortcut-recorded"));
        }),
        listen<string>("copyeverything://preferences", (e) =>
          preferences(e.payload),
        ),
        listen<string>("copyeverything://warning", (e) => warning(e.payload)),
      ]);
      return () => off.forEach((fn) => fn());
    }
    const warn = (e: Event) => warning((e as CustomEvent<string>).detail);
    const changed = () => onChange();
    window.addEventListener("mock-added", changed);
    window.addEventListener("mock-warning", warn);
    const interval = setInterval(() => {
      if (prune(mock())) onChange();
    }, 30000);
    return () => {
      window.removeEventListener("mock-added", changed);
      window.removeEventListener("mock-warning", warn);
      clearInterval(interval);
    };
  },
};

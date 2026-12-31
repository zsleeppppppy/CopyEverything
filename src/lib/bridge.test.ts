import { describe, expect, it, vi } from "vitest";
import { filterClips, fuzzy, indexClip, searchTokens } from "./search";
import { clipBridge, createMockClip } from "./bridge";
import { insert, mock, prune } from "./mock";
import { isSecret } from "@/features/privacy/secretDetector";
import { navigate, useClips } from "@/store/useClipStore";
import type { ClipItem } from "@/types/clip";

describe("cached search", () => {
  it("searches mixed CJK by spelling, initials and subsequences", () => {
    const rows = [
      createMockClip("剪贴板灵感 / 中文内容", "Notes"),
      createMockClip("Clipboard history", "Code"),
    ];
    expect(searchTokens("剪贴板")).toBe("jiantieban jtb");
    for (const query of ["JTB", "jiantieban", "剪贴板", "zwnr"])
      expect(filterClips(rows, { query }, true)).toEqual([rows[0]]);
    expect(filterClips(rows, { query: "jtb" }, false)).toEqual([]);
    expect(filterClips(rows, { query: "cpbrd" }, true)).toEqual([rows[1]]);
    expect(fuzzy("foo", "f.o")).toBe(false);
    expect(filterClips(rows, { query: "", offset: 1, limit: 1 }, true)).toEqual(
      [rows[1]],
    );
    expect(filterClips(rows, { query: "", sourceApp: "Notes" }, true)).toEqual([
      rows[0],
    ]);
  });
  it("keeps a pre-indexed ten thousand clip history searchable", () => {
    const base = createMockClip("Browser");
    const items: ClipItem[] = Array.from({ length: 10000 }, (_, n) => ({
      ...base,
      id: String(n),
      textContent: "Visual Clipboard · " + n,
    }));
    items.forEach(indexClip);
    expect(
      filterClips(items, { query: "9999" }, true).map((i) => i.id),
    ).toEqual(["9999"]);
    expect(
      filterClips(items, { query: "vsclpb", limit: 10000 }, true),
    ).toHaveLength(10000);
    expect(filterClips(items, { query: "nomatch" }, true)).toHaveLength(0);
  });
});

describe("local fallback", () => {
  it("masks and expires secrets, supports a JWT opt-out", () => {
    expect(isSecret("sk-abc")).toBe(false);
    expect(isSecret("eyJ0eXAi.abc.def", false)).toBe(false);
    for (const raw of [
      "sk-" + "a".repeat(20),
      "github_pat_" + "b".repeat(30),
      "AKIA1234567890123456",
      "-----BEGIN OPENSSH PRIVATE KEY-----",
      "eyJ0eXAi.abc.def",
    ]) {
      const clip = createMockClip(raw);
      expect(clip.isSensitive).toBe(true);
      expect(clip.expiresAt).toBe(clip.lastUsedAt + 300000);
      expect(
        filterClips([{ ...clip, expiresAt: Date.now() }], { query: "" }, true),
      ).toHaveLength(0);
    }
  });
  it("deduplicates normalized payloads, updates source, preserves pin and stores settings", async () => {
    const i = insert("example\r\n42", undefined, "Notes");
    await clipBridge.togglePin(i.id);
    const again = insert("example\n42", undefined, "Xcode");
    expect(again.id).toBe(i.id);
    expect(again.isPinned).toBe(true);
    expect(
      await clipBridge.listClips({ query: "example\n42", sourceApp: "Xcode" }),
    ).toHaveLength(1);
    const settings = await clipBridge.getSettings();
    await clipBridge.saveSettings({ ...settings, paused: true });
    expect(await clipBridge.ingest("do not store")).toBeUndefined();
    await clipBridge.saveSettings(settings);
  });
  it("preserves board references until expiration, cleans their edges", async () => {
    const m = mock(),
      clip = insert("protected by board");
    const board = m.boards[0];
    const node = {
      id: "n1",
      boardId: board.id,
      nodeType: "clip" as const,
      clipId: clip.id,
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      title: null,
      noteContent: null,
      color: null,
      zIndex: 1,
    };
    await clipBridge.saveBoard(board, {
      nodes: [node],
      edges: [
        {
          id: "e",
          boardId: board.id,
          sourceNodeId: "n1",
          targetNodeId: "n1",
          label: null,
        },
      ],
    });
    prune(m, true);
    expect(await clipBridge.getClip(clip.id)).toBeTruthy();
    clip.expiresAt = Date.now() - 1;
    expect(await clipBridge.getBoardState(board.id)).toEqual({
      nodes: [],
      edges: [],
    });
    expect(await clipBridge.getClip(clip.id)).toBeNull();
  });
  it("bounds selection and gives a real undo window", async () => {
    expect(navigate(0, 10, -1)).toBe(0);
    expect(navigate(9, 10, 1)).toBe(9);
    vi.useFakeTimers();
    try {
      const item = insert("undo");
      useClips.getState().remove(item);
      expect(useClips.getState().pending).toContain(item.id);
      useClips.getState().toast?.undo?.();
      await vi.advanceTimersByTimeAsync(6000);
      expect(await clipBridge.getClip(item.id)).toBeTruthy();
      useClips.getState().remove(item);
      await vi.advanceTimersByTimeAsync(6000);
      expect(await clipBridge.getClip(item.id)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

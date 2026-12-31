import type { ClipItem } from "@/types/clip";

// Metadata from a native file copy, never inferred from arbitrary text.
// fileIndex is the position among images, independent of non-image siblings.
export function imageFiles(item: ClipItem): string[] {
  const files = item.previewMeta.files;
  if (item.kind !== "file" || !Array.isArray(files)) return [];
  return files.filter(
    (path): path is string =>
      typeof path === "string" &&
      !path.startsWith("//") &&
      /^(?:\/|[a-z]:[\\/])/i.test(path) &&
      /\.(?:png|jpe?g|jfif|webp|gif|bmp|tiff?|heic|heif|avif)$/i.test(path),
  );
}
export function hasImage(item: ClipItem) {
  return (
    item.kind === "image" ||
    (item.kind === "file" && imageFiles(item).length > 0)
  );
}

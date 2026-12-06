import { MemoryItem } from "./firebase";

export function toFastCloudinaryUrl(rawUrl: string | undefined | null, width = 420, quality = 55): string {
  if (!rawUrl) return "";
  if (rawUrl.includes("res.cloudinary.com") && rawUrl.includes("/upload/")) {
    return rawUrl.replace(/\/upload\/([^/]+\/)?/, `/upload/w_${width},q_${quality},f_auto/`);
  }
  return rawUrl;
}

export function getGridPreviewUrl(item: MemoryItem): string {
  const src = item.photo_url || item.original_photo_url || "";
  return toFastCloudinaryUrl(src, 420, 55);
}

export function getModalPreviewUrl(item: MemoryItem): string {
  const src = item.photo_url || item.original_photo_url || "";
  return toFastCloudinaryUrl(src, 900, 75);
}

export function getHdDownloadUrl(item: MemoryItem): string {
  return item.original_photo_url || item.photo_url || "";
}

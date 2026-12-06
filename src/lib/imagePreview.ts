import { MemoryItem } from "./firebase";

export function toFastCloudinaryUrl(
  rawUrl: string | undefined | null,
  width = 280,
  quality = 40
): string {
  if (!rawUrl) return "";
  if (rawUrl.includes("res.cloudinary.com") && rawUrl.includes("/upload/")) {
    return rawUrl.replace(
      /\/upload\/([^/]+\/)?/,
      `/upload/w_${width},q_${quality},f_auto,c_limit/`
    );
  }
  return rawUrl;
}

export function getGridPreviewUrl(item: MemoryItem): string {
  const src = item.photo_url || item.original_photo_url || "";
  return toFastCloudinaryUrl(src, 280, 40);
}

export function getModalPreviewUrl(item: MemoryItem): string {
  const src = item.photo_url || item.original_photo_url || "";
  return toFastCloudinaryUrl(src, 820, 70);
}

export function getHdDownloadUrl(item: MemoryItem): string {
  return item.original_photo_url || item.photo_url || "";
}

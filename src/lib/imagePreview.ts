import { MemoryItem } from "./firebase";

export function toFastPreviewUrl(
  rawUrl: string | undefined | null,
  width = 260,
  quality = 40
): string {
  if (!rawUrl) return "";
  if (rawUrl.includes("res.cloudinary.com") && rawUrl.includes("/upload/")) {
    return rawUrl.replace(
      /\/upload\/([^/]+\/)?/,
      `/upload/w_${width},q_${quality},f_auto,c_limit/`
    );
  }
  if (rawUrl.startsWith("https://")) {
    const nextWidth = width <= 384 ? 384 : 828;
    return `/_next/image?url=${encodeURIComponent(rawUrl)}&w=${nextWidth}&q=${quality}`;
  }
  return rawUrl;
}

export function getGridPreviewUrl(item: MemoryItem): string {
  const src = item.photo_url || item.original_photo_url || "";
  return toFastPreviewUrl(src, 260, 40);
}

export function getModalPreviewUrl(item: MemoryItem): string {
  const src = item.photo_url || item.original_photo_url || "";
  return toFastPreviewUrl(src, 820, 70);
}

export function getHdDownloadUrl(item: MemoryItem): string {
  const raw = item.original_photo_url || item.photo_url || "";
  // Jika URL Cloudinary mengandung transformasi tambahan sebelum /v123..., bersihkan agar 100% file asli kamera
  if (raw.includes("res.cloudinary.com") && raw.includes("/upload/")) {
    return raw.replace(/\/upload\/(?:[^/]+\/)?(v\d+\/)/, "/upload/$1");
  }
  return raw;
}

export interface FrameSlot {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FrameOption {
  id: string;
  name: string;
  shotCount: number;
  layout: "strip3" | "grid4" | "single" | "custom";
  canvasWidth: number;
  canvasHeight: number;
  overlayUrl?: string;
  layerMode?: "above" | "below";
  slots?: FrameSlot[];
}

export const BUILTIN_FRAMES: FrameOption[] = [
  {
    id: "builtin-strip3",
    name: "Classic Strip",
    shotCount: 3,
    layout: "strip3",
    canvasWidth: 600,
    canvasHeight: 1500,
  },
  {
    id: "builtin-grid4",
    name: "Editorial Grid",
    shotCount: 4,
    layout: "grid4",
    canvasWidth: 900,
    canvasHeight: 1200,
  },
  {
    id: "builtin-single",
    name: "Portrait Keepsake",
    shotCount: 1,
    layout: "single",
    canvasWidth: 900,
    canvasHeight: 1200,
  },
];

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dWidth: number,
  dHeight: number
) {
  const imgRatio = img.width / img.height;
  const targetRatio = dWidth / dHeight;

  let sx = 0;
  let sy = 0;
  let sWidth = img.width;
  let sHeight = img.height;

  if (imgRatio > targetRatio) {
    sWidth = img.height * targetRatio;
    sx = (img.width - sWidth) / 2;
  } else {
    sHeight = img.width / targetRatio;
    sy = (img.height - sHeight) / 2;
  }

  ctx.drawImage( img, sx, sy, sWidth, sHeight, dx, dy, dWidth, dHeight);
}

export async function composePhotoboothResult(
  frame: FrameOption,
  shots: HTMLImageElement[],
  meta: { coupleName: string; eventDate: string; venue: string }
): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = frame.canvasWidth || 900;
  canvas.height = frame.canvasHeight || 1200;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  ctx.fillStyle = "#FAF8F4";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (frame.layout === "custom") {
    const slots = frame.slots || [];
    let overlayImg: HTMLImageElement | null = null;
    if (frame.overlayUrl) {
      try {
        overlayImg = await loadImage(frame.overlayUrl);
      } catch {
        overlayImg = null;
      }
    }

    // Jika layer_mode === "below", gambar kanvas dulu di bawah foto
    if (overlayImg && frame.layerMode === "below") {
      ctx.drawImage(overlayImg, 0, 0, canvas.width, canvas.height);
    }

    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      const shot = shots[i];
      if (shot && slot) {
        drawImageCover(ctx, shot, slot.x, slot.y, slot.w, slot.h);
      }
    }

    // Default ("above"): gambar bingkai PNG transparan di atas foto
    if (overlayImg && frame.layerMode !== "below") {
      ctx.drawImage(overlayImg, 0, 0, canvas.width, canvas.height);
    }

    return canvas.toDataURL("image/jpeg", 0.92);
  }

  ctx.strokeStyle = "#C6B18E";
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);

  if (frame.layout === "strip3") {
    const slotW = 460;
    const slotH = 350;
    const startX = (canvas.width - slotW) / 2;
    const startY = 70;
    const gap = 36;

    for (let i = 0; i < 3; i++) {
      const y = startY + i * (slotH + gap);
      if (shots[i]) {
        drawImageCover(ctx, shots[i], startX, y, slotW, slotH);
      }
    }

    ctx.fillStyle = "#1C1917";
    ctx.textAlign = "center";
    ctx.font = "600 32px serif";
    ctx.fillText(meta.coupleName, canvas.width / 2, 1300);

    ctx.fillStyle = "#786D5F";
    ctx.font = "400 18px sans-serif";
    ctx.fillText(`${meta.eventDate} • ${meta.venue}`, canvas.width / 2, 1345);
  } else if (frame.layout === "grid4") {
    const slotW = 375;
    const slotH = 440;
    const positions = [
      { x: 60, y: 65 },
      { x: 465, y: 65 },
      { x: 60, y: 530 },
      { x: 465, y: 530 },
    ];

    for (let i = 0; i < 4; i++) {
      const pos = positions[i];
      if (shots[i] && pos) {
        drawImageCover(ctx, shots[i], pos.x, pos.y, slotW, slotH);
      }
    }

    ctx.fillStyle = "#1C1917";
    ctx.textAlign = "center";
    ctx.font = "600 34px serif";
    ctx.fillText(meta.coupleName, canvas.width / 2, 1055);

    ctx.fillStyle = "#786D5F";
    ctx.font = "400 19px sans-serif";
    ctx.fillText(`${meta.eventDate} — ${meta.venue}`, canvas.width / 2, 1098);
  } else {
    const slotW = 760;
    const slotH = 920;
    const startX = (canvas.width - slotW) / 2;
    const startY = 65;

    if (shots[0]) {
      drawImageCover(ctx, shots[0], startX, startY, slotW, slotH);
    }

    ctx.fillStyle = "#1C1917";
    ctx.textAlign = "center";
    ctx.font = "600 36px serif";
    ctx.fillText(meta.coupleName, canvas.width / 2, 1060);

    ctx.fillStyle = "#786D5F";
    ctx.font = "400 20px sans-serif";
    ctx.fillText(`${meta.eventDate} — ${meta.venue}`, canvas.width / 2, 1105);
  }

  return canvas.toDataURL("image/jpeg", 0.92);
}

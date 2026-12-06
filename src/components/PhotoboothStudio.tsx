"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  BUILTIN_FRAMES,
  FrameOption,
  composePhotoboothResult,
  loadImage,
} from "@/lib/photoboothCanvas";
import { FrameTemplate } from "@/lib/firebase";
import {
  IconCamera,
  IconFlipCamera,
  IconTimer,
  IconArrowLeft,
} from "./LuxuryIcons";

interface PhotoboothStudioProps {
  coupleName: string;
  eventDate: string;
  venue: string;
  customFrames?: FrameTemplate[];
  onComplete: (finalDataUrl: string) => void;
  onCancel: () => void;
}

type FilterType = "none" | "warm" | "bw" | "vintage";

const FILTERS: { id: FilterType; label: string; css: string }[] = [
  { id: "none", label: "Natural", css: "none" },
  { id: "warm", label: "Champagne", css: "sepia(0.18) contrast(1.05) brightness(1.03)" },
  { id: "bw", label: "Mono", css: "grayscale(1) contrast(1.18)" },
  { id: "vintage", label: "Silk", css: "contrast(0.96) brightness(1.04) saturate(0.88)" },
];

export default function PhotoboothStudio({
  coupleName,
  eventDate,
  venue,
  customFrames = [],
  onComplete,
  onCancel,
}: PhotoboothStudioProps) {
  const allFrames: FrameOption[] = React.useMemo(
    () => [
      ...customFrames.map((cf) => {
        const raw = cf as FrameTemplate & { shots?: number; layer_mode?: "above" | "below" };
        return {
          id: cf.id,
          name: cf.name,
          shotCount: cf.slots?.length || raw.shots || 1,
          layout: "custom" as const,
          canvasWidth: cf.canvas_width || 900,
          canvasHeight: cf.canvas_height || 1200,
          overlayUrl: cf.overlay_url || undefined,
          layerMode: (raw.layer_mode === "below" ? "below" : "above") as "above" | "below",
          slots: cf.slots || [],
        };
      }),
      ...BUILTIN_FRAMES,
    ],
    [customFrames]
  );

  const [step, setStep] = useState<"select-frame" | "camera">("select-frame");
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const selectedFrame = allFrames[Math.min(selectedIndex, Math.max(0, allFrames.length - 1))] || allFrames[0];
  const [frameThumbnails, setFrameThumbnails] = useState<Record<string, string>>({});

  const carouselRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);

  const [filter, setFilter] = useState<FilterType>("none");
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [timerSec, setTimerSec] = useState<number>(3);
  const [shots, setShots] = useState<(string | null)[]>([]);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [isFlashing, setIsFlashing] = useState(false);
  const [cameraError, setCameraError] = useState<string>("");
  const [isComposing, setIsComposing] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const thumbs: Record<string, string> = {};
      await Promise.all(
        allFrames.map(async (frame) => {
          try {
            const placeholders: HTMLImageElement[] = await Promise.all(
              Array.from({ length: frame.shotCount }, () => {
                const c = document.createElement("canvas");
                c.width = 200;
                c.height = 200;
                const ctx = c.getContext("2d");
                if (ctx) {
                  ctx.fillStyle = "#1E1D1B";
                  ctx.fillRect(0, 0, 200, 200);
                }
                return loadImage(c.toDataURL("image/jpeg", 0.7));
              })
            );
            thumbs[frame.id] = await composePhotoboothResult(frame, placeholders, {
              coupleName,
              eventDate,
              venue,
            });
          } catch {}
        })
      );
      if (!cancelled) setFrameThumbnails(thumbs);
    })();
    return () => {
      cancelled = true;
    };
  }, [allFrames, coupleName, eventDate, venue]);

  const scrollToFrame = (idx: number) => {
    setSelectedIndex(idx);
    const el = cardRefs.current[idx];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    }
  };

  const handleCarouselScroll = () => {
    const container = carouselRef.current;
    if (!container) return;
    const center = container.scrollLeft + container.clientWidth / 2;
    let closestIdx = 0;
    let closestDist = Infinity;
    cardRefs.current.forEach((card, idx) => {
      if (!card) return;
      const cardCenter = card.offsetLeft + card.offsetWidth / 2;
      const dist = Math.abs(center - cardCenter);
      if (dist < closestDist) {
        closestDist = dist;
        closestIdx = idx;
      }
    });
    if (closestIdx !== selectedIndex) {
      setSelectedIndex(closestIdx);
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const startCamera = async (mode: "user" | "environment" = facingMode) => {
    stopCamera();
    setCameraError("");
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }
      streamRef.current = stream;

      const track = stream.getVideoTracks()[0];
      if (track && typeof track.getCapabilities === "function") {
        const caps = track.getCapabilities() as MediaTrackCapabilities & {
          zoom?: { min: number; max: number };
        };
        if (caps.zoom) {
          try {
            await track.applyConstraints({
              advanced: [{ zoom: caps.zoom.min } as MediaTrackConstraintSet],
            });
          } catch {}
        }
      }

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch (err: unknown) {
      setCameraError(
        err instanceof Error
          ? err.message
          : "Kamera tidak dapat diakses. Pastikan izin kamera aktif."
      );
    }
  };

  useEffect(() => {
    if (step === "camera") {
      startCamera(facingMode);
    } else {
      stopCamera();
    }
    return () => stopCamera();
  }, [step, facingMode]);

  const activeSlotIndex = React.useMemo(() => {
    const emptyIdx = shots.findIndex((s) => !s);
    if (emptyIdx !== -1) return emptyIdx;
    return Math.min(shots.length, selectedFrame.shotCount - 1);
  }, [shots, selectedFrame.shotCount]);

  const activeSlotRatio = React.useMemo(() => {
    if (selectedFrame.layout === "custom" && selectedFrame.slots?.[activeSlotIndex]) {
      const s = selectedFrame.slots[activeSlotIndex];
      if (s.w > 0 && s.h > 0) return s.w / s.h;
    }
    if (selectedFrame.layout === "strip3") return 460 / 350;
    if (selectedFrame.layout === "grid4") return 375 / 440;
    if (selectedFrame.layout === "single") return 760 / 920;
    return 1;
  }, [selectedFrame, activeSlotIndex]);

  const captureSlotFrame = (): string | null => {
    const video = videoRef.current;
    if (!video) return null;

    const vw = video.videoWidth || 1280;
    const vh = video.videoHeight || 720;
    const targetRatio = activeSlotRatio;
    const videoRatio = vw / vh;

    let sWidth = vw;
    let sHeight = vh;
    if (videoRatio > targetRatio) {
      sWidth = vh * targetRatio;
    } else {
      sHeight = vw / targetRatio;
    }
    const sx = (vw - sWidth) / 2;
    const sy = (vh - sHeight) / 2;

    const outW = targetRatio >= 1 ? 1200 : Math.max(1, Math.round(1200 * targetRatio));
    const outH = targetRatio >= 1 ? Math.max(1, Math.round(1200 / targetRatio)) : 1200;

    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    const activeFilter = FILTERS.find((f) => f.id === filter)?.css || "none";
    ctx.filter = activeFilter;

    if (facingMode === "user") {
      ctx.translate(outW, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, sx, sy, sWidth, sHeight, 0, 0, outW, outH);

    setIsFlashing(true);
    setTimeout(() => setIsFlashing(false), 160);

    return canvas.toDataURL("image/jpeg", 0.96);
  };

  const finalizeAllShots = async (filledShots: string[]) => {
    setIsComposing(true);
    try {
      const imgElements = await Promise.all(filledShots.map(loadImage));
      const finalDataUrl = await composePhotoboothResult(
        selectedFrame,
        imgElements,
        { coupleName, eventDate, venue }
      );
      stopCamera();
      onComplete(finalDataUrl);
    } catch (err: unknown) {
      alert("Gagal menyusun bingkai: " + (err instanceof Error ? err.message : ""));
    } finally {
      setIsComposing(false);
    }
  };

  const handleTriggerShutter = () => {
    if (countdown !== null || isComposing) return;

    const executeSnap = () => {
      const shot = captureSlotFrame();
      if (!shot) return;

      const nextShots = [...shots];
      if (nextShots.length < selectedFrame.shotCount) {
        while (nextShots.length < selectedFrame.shotCount) nextShots.push(null);
      }
      nextShots[activeSlotIndex] = shot;
      setShots(nextShots);

      const allFilled =
        nextShots.length >= selectedFrame.shotCount &&
        nextShots.slice(0, selectedFrame.shotCount).every(Boolean);

      if (allFilled) {
        finalizeAllShots(nextShots.slice(0, selectedFrame.shotCount) as string[]);
      }
    };

    if (timerSec <= 0) {
      executeSnap();
      return;
    }

    let counter = timerSec;
    setCountdown(counter);
    const interval = setInterval(() => {
      counter -= 1;
      if (counter > 0) {
        setCountdown(counter);
      } else {
        clearInterval(interval);
        setCountdown(null);
        executeSnap();
      }
    }, 1000);
  };

  const handleRemoveSlot = (idx: number) => {
    if (countdown !== null || isComposing) return;
    setShots((prev) => {
      const copy = [...prev];
      copy[idx] = null;
      return copy;
    });
  };

  const isBusy = countdown !== null || isComposing;

  /* =========================================================================
     TAHAP 2: CAROUSEL PILIH FRAME (GESER KIRI-KANAN + TOMBOL PILIH FRAME)
     ========================================================================= */
  if (step === "select-frame") {
    return (
      <div className="flex flex-col justify-between min-h-[74dvh] w-full max-w-md mx-auto py-2 animate-enter select-none">
        <div className="flex items-center justify-between px-2">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-black/45 backdrop-blur-md text-white text-xs border border-white/25 cursor-pointer"
          >
            <IconArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali</span>
          </button>
          <span className="text-[10px] uppercase tracking-[0.24em] opacity-80">
            Pilih Frame ({selectedIndex + 1}/{allFrames.length})
          </span>
        </div>

        {/* Carousel Horizontal dengan Intipan Kiri & Kanan */}
        <div className="my-auto py-4 space-y-5">
          <div
            ref={carouselRef}
            onScroll={handleCarouselScroll}
            className="flex items-center gap-5 overflow-x-auto snap-x snap-mandatory px-[18%] py-2 no-scrollbar"
            style={{ scrollbarWidth: "none" }}
          >
            {allFrames.map((frame, idx) => {
              const isSelected = idx === selectedIndex;
              const thumb = frameThumbnails[frame.id];

              return (
                <div
                  key={frame.id}
                  ref={(el) => {
                    cardRefs.current[idx] = el;
                  }}
                  onClick={() => scrollToFrame(idx)}
                  className={`snap-center shrink-0 w-[64vw] max-w-[240px] flex flex-col items-center transition-all duration-300 cursor-pointer ${
                    isSelected ? "scale-100 opacity-100" : "scale-[0.86] opacity-55"
                  }`}
                >
                  <div className="h-[36vh] min-h-[230px] max-h-[320px] w-full flex items-center justify-center">
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={frame.name}
                        className="max-h-full max-w-full w-auto object-contain rounded-none shadow-[0_22px_50px_rgba(0,0,0,0.45)] block"
                      />
                    ) : (
                      <div className="w-40 h-56 bg-black/30 animate-pulse flex items-center justify-center text-[11px] text-white/75">
                        Memuat...
                      </div>
                    )}
                  </div>
                  <p className="mt-3 text-xs font-medium tracking-wide opacity-90 truncate max-w-full">
                    {frame.name} • {frame.shotCount} Foto
                  </p>
                </div>
              );
            })}
          </div>

          {/* Indikator Titik Pagination */}
          {allFrames.length > 1 && (
            <div className="flex items-center justify-center gap-2">
              {allFrames.map((f, idx) => (
                <button
                  key={f.id}
                  type="button"
                  aria-label={`Frame ${idx + 1}`}
                  onClick={() => scrollToFrame(idx)}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    idx === selectedIndex ? "w-5 bg-current" : "w-1.5 bg-current opacity-35"
                  }`}
                />
              ))}
            </div>
          )}
        </div>

        {/* Tombol Utama: PILIH FRAME */}
        <div className="px-3 pb-2">
          <button
            type="button"
            onClick={() => {
              setShots(Array(selectedFrame.shotCount).fill(null));
              setStep("camera");
            }}
            className="w-full py-4 px-6 bg-white/95 text-[#1C1917] text-xs font-semibold uppercase tracking-[0.22em] rounded-none shadow-xl hover:bg-white active:scale-[0.99] transition cursor-pointer"
          >
            PILIH FRAME
          </button>
        </div>
      </div>
    );
  }

  /* =========================================================================
     TAHAP 3: KAMERA HITAM PEKAT DENGAN KOTAK PREVIEW FULL-WIDTH RASIO SLOT
     ========================================================================= */
  return (
    <div className="fixed inset-0 z-50 bg-black text-white flex flex-col justify-between pt-4 pb-6 px-3 sm:px-6 select-none overflow-hidden">
      {/* Header Atas Minimalis */}
      <div className="flex items-center justify-between gap-2 max-w-md w-full mx-auto shrink-0">
        <button
          type="button"
          disabled={isBusy}
          onClick={() => setStep("select-frame")}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/10 text-white text-[11px] border border-white/20 disabled:opacity-40 cursor-pointer"
        >
          <IconArrowLeft className="w-3.5 h-3.5" />
          <span>Frame</span>
        </button>

        <div className="text-center min-w-0">
          <p className="text-[9px] uppercase tracking-[0.24em] text-white/65 truncate">
            {coupleName}
          </p>
          <p className="text-xs font-semibold truncate">
            Pose {activeSlotIndex + 1} dari {selectedFrame.shotCount}
          </p>
        </div>

        <button
          type="button"
          disabled={isBusy}
          onClick={() => setTimerSec((t) => (t === 3 ? 5 : t === 5 ? 0 : 3))}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/10 text-white text-[11px] border border-white/20 disabled:opacity-40 cursor-pointer"
        >
          <IconTimer className="w-3.5 h-3.5" />
          <span>{timerSec === 0 ? "0d" : `${timerSec}d`}</span>
        </button>
      </div>

      {/* Kotak Preview Kamera: Lebar Hampir Penuh Kiri-Kanan HP, Tinggi Otomatis Mengikuti Rasio Slot Frame */}
      <div className="flex-1 flex flex-col items-center justify-center w-full max-w-md mx-auto my-2 min-h-0">
        <div
          style={{ aspectRatio: `${activeSlotRatio}` }}
          className="relative w-full max-h-[54vh] bg-[#0B0B0B] overflow-hidden border border-white/20 shadow-2xl"
        >
          {cameraError ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center space-y-3">
              <p className="text-xs text-white/85">{cameraError}</p>
              <button
                type="button"
                onClick={() => startCamera(facingMode)}
                className="px-4 py-2 bg-white text-black rounded-full text-xs font-semibold cursor-pointer"
              >
                Aktifkan Kamera
              </button>
            </div>
          ) : (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              style={{
                filter: FILTERS.find((f) => f.id === filter)?.css || "none",
                transform: facingMode === "user" ? "scaleX(-1)" : "none",
              }}
              className="w-full h-full object-cover block"
            />
          )}

          {countdown !== null && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/40">
              <span className="text-7xl font-light text-white tracking-widest drop-shadow-lg">
                {countdown}
              </span>
            </div>
          )}

          {isComposing && (
            <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/75 gap-2">
              <span className="text-xs uppercase tracking-[0.22em] text-white/90 animate-pulse">
                Menyusun Bingkai...
              </span>
            </div>
          )}

          {isFlashing && <div className="absolute inset-0 z-40 bg-white" />}
        </div>

        {/* Bar Filter Halus */}
        <div className="flex items-center gap-1.5 mt-3 overflow-x-auto max-w-full py-1">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              disabled={isBusy}
              onClick={() => setFilter(f.id)}
              className={`px-3 py-1 rounded-full text-[10px] tracking-wide transition cursor-pointer shrink-0 ${
                filter === f.id
                  ? "bg-white text-black font-semibold"
                  : "bg-white/10 text-white/80 hover:bg-white/20"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Bagian Bawah: Deretan Kotak Slot Thumbnail + Tombol Flip & Shutter */}
      <div className="max-w-md w-full mx-auto space-y-4 shrink-0">
        {/* Kotak Slot Foto Bernomor (1, 2, 3...) dengan tombol Hapus/Ulangi Slot */}
        <div className="flex items-center justify-center gap-2.5">
          {Array.from({ length: selectedFrame.shotCount }).map((_, idx) => {
            const shotUrl = shots[idx];
            const isCurrent = idx === activeSlotIndex && !shotUrl;

            return (
              <div
                key={idx}
                className={`relative w-12 h-12 sm:w-14 sm:h-14 border flex items-center justify-center bg-white/5 overflow-visible transition ${
                  isCurrent ? "border-white ring-1 ring-white" : "border-white/30"
                }`}
              >
                {shotUrl ? (
                  <>
                    <img
                      src={shotUrl}
                      alt={`Pose ${idx + 1}`}
                      className="w-full h-full object-cover block"
                    />
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleRemoveSlot(idx)}
                      aria-label={`Ulangi pose ${idx + 1}`}
                      className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-white text-black text-xs font-bold flex items-center justify-center shadow cursor-pointer"
                    >
                      ×
                    </button>
                  </>
                ) : (
                  <span className="text-xs font-medium text-white/65">{idx + 1}</span>
                )}
              </div>
            );
          })}
        </div>

        {/* Baris Kontrol Kamera: [Flip] --- [Shutter Bulat Besar] --- [Spacer] */}
        <div className="flex items-center justify-between px-6">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => setFacingMode((m) => (m === "user" ? "environment" : "user"))}
            aria-label="Balik Kamera"
            className="w-11 h-11 rounded-full bg-white/15 border border-white/25 flex items-center justify-center text-white active:scale-90 transition disabled:opacity-40 cursor-pointer"
          >
            <IconFlipCamera className="w-5 h-5" />
          </button>

          <button
            type="button"
            disabled={isBusy || Boolean(cameraError)}
            onClick={handleTriggerShutter}
            aria-label="Ambil Foto"
            className="w-18 h-18 w-[72px] h-[72px] rounded-full border-[3px] border-white p-1 flex items-center justify-center active:scale-90 transition disabled:opacity-40 cursor-pointer"
          >
            <span className="w-full h-full rounded-full bg-white block" />
          </button>

          <div className="w-11 h-11" />
        </div>
      </div>
    </div>
  );
}

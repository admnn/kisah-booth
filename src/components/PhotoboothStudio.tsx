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
  IconArrowRight,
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

  // Tahap: select-frame -> camera -> confirm-shot -> preview
  const [step, setStep] = useState<"select-frame" | "camera" | "confirm-shot" | "preview">("select-frame");
  const [selectedFrame, setSelectedFrame] = useState<FrameOption>(allFrames[0]);
  const [frameThumbnails, setFrameThumbnails] = useState<Record<string, string>>({});

  useEffect(() => {
    if (customFrames.length > 0 && selectedFrame.layout !== "custom") {
      setSelectedFrame(allFrames[0]);
    }
  }, [customFrames.length, allFrames, selectedFrame.layout]);

  const [filter, setFilter] = useState<FilterType>("none");
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [timerSec, setTimerSec] = useState<number>(3);
  const [shots, setShots] = useState<string[]>([]);
  const [pendingShot, setPendingShot] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [isFlashing, setIsFlashing] = useState(false);
  const [cameraError, setCameraError] = useState<string>("");
  const [isComposing, setIsComposing] = useState(false);
  const [composedResultUrl, setComposedResultUrl] = useState<string>("");

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const thumbs: Record<string, string> = {};
      for (const frame of allFrames) {
        try {
          const placeholders: HTMLImageElement[] = [];
          for (let i = 0; i < frame.shotCount; i++) {
            const c = document.createElement("canvas");
            c.width = 360;
            c.height = 360;
            const ctx = c.getContext("2d");
            if (ctx) {
              ctx.fillStyle = "#E8E1D5";
              ctx.fillRect(0, 0, 360, 360);
              ctx.strokeStyle = "#C6B18E";
              ctx.lineWidth = 4;
              ctx.strokeRect(12, 12, 336, 336);
              ctx.fillStyle = "#786D5F";
              ctx.font = "600 28px sans-serif";
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.fillText(`Pose ${i + 1}`, 180, 180);
            }
            placeholders.push(await loadImage(c.toDataURL("image/png")));
          }
          thumbs[frame.id] = await composePhotoboothResult(frame, placeholders, {
            coupleName,
            eventDate,
            venue,
          });
        } catch {
          // lewati jika gagal render salah satu
        }
      }
      if (!cancelled) setFrameThumbnails(thumbs);
    })();
    return () => {
      cancelled = true;
    };
  }, [allFrames, coupleName, eventDate, venue]);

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
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: mode,
          width: { ideal: 1280 },
          height: { ideal: 960 },
        },
        audio: false,
      });
      streamRef.current = stream;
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

  const activeSlotIndex = Math.min(shots.length, selectedFrame.shotCount - 1);
  const activeSlotRatio = React.useMemo(() => {
    if (selectedFrame.layout === "custom" && selectedFrame.slots?.[activeSlotIndex]) {
      const s = selectedFrame.slots[activeSlotIndex];
      if (s.w > 0 && s.h > 0) return s.w / s.h;
    }
    if (selectedFrame.layout === "strip3") return 460 / 350;
    if (selectedFrame.layout === "grid4") return 375 / 440;
    if (selectedFrame.layout === "single") return 760 / 920;
    return 4 / 3;
  }, [selectedFrame, activeSlotIndex]);

  const captureSingleFrame = (): string | null => {
    const video = videoRef.current;
    if (!video) return null;

    const vw = video.videoWidth || 1024;
    const vh = video.videoHeight || 768;
    const videoRatio = vw / vh;

    let sx = 0;
    let sy = 0;
    let sWidth = vw;
    let sHeight = vh;

    if (videoRatio > activeSlotRatio) {
      sWidth = vh * activeSlotRatio;
      sx = (vw - sWidth) / 2;
    } else {
      sHeight = vw / activeSlotRatio;
      sy = (vh - sHeight) / 2;
    }

    const outW = 1000;
    const outH = Math.round(outW / activeSlotRatio);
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
    setTimeout(() => setIsFlashing(false), 180);

    return canvas.toDataURL("image/jpeg", 0.92);
  };

  // Jepret SATU pose lalu masuk ke tahap konfirmasi per-pose
  const handleSingleShotShutter = () => {
    if (countdown !== null) return;

    const executeSnap = () => {
      const shot = captureSingleFrame();
      if (shot) {
        setPendingShot(shot);
        stopCamera();
        setStep("confirm-shot");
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

  // Konfirmasi pose saat ini: simpan ke daftar, lalu lanjut pose berikutnya atau susun hasil akhir
  const handleConfirmCurrentShot = async () => {
    if (!pendingShot) return;
    const updatedShots = [...shots, pendingShot];
    setShots(updatedShots);
    setPendingShot(null);

    if (updatedShots.length < selectedFrame.shotCount) {
      setStep("camera");
      return;
    }

    // Semua pose selesai -> susun ke dalam frame
    setIsComposing(true);
    try {
      const imgElements = await Promise.all(updatedShots.map(loadImage));
      const finalDataUrl = await composePhotoboothResult(
        selectedFrame,
        imgElements,
        { coupleName, eventDate, venue }
      );
      setComposedResultUrl(finalDataUrl);
      setStep("preview");
    } catch (err: unknown) {
      alert("Gagal menyusun bingkai: " + (err instanceof Error ? err.message : ""));
    } finally {
      setIsComposing(false);
    }
  };

  const handleRetakeCurrentShot = () => {
    setPendingShot(null);
    setStep("camera");
  };

  const isBusy = countdown !== null || isComposing;

  /* =========================================================================
     TAHAP 1: PILIH BINGKAI VISUAL (POP-UP TRANSPARAN OUTLINE ROUNDED)
     ========================================================================= */
  if (step === "select-frame") {
    return (
      <div className="space-y-4 bg-black/45 backdrop-blur-xl p-5 sm:p-6 rounded-[32px] border border-white/40 shadow-2xl animate-enter text-white max-w-xl w-full mx-auto overflow-hidden">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-[#1C1917] text-xs font-medium shadow hover:opacity-90 transition cursor-pointer"
          >
            <IconArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali</span>
          </button>
          <div className="text-right">
            <p className="text-[9px] uppercase tracking-[0.24em] text-white/75">
              Langkah 1 / 3
            </p>
            <h2 className="text-base sm:text-lg font-semibold">Pilih Bingkai Foto</h2>
          </div>
        </div>

        <p className="text-xs text-center text-white/80">
          Geser ke samping untuk melihat desain bingkai, lalu ketuk untuk memilih
        </p>

        <div className="flex gap-4 overflow-x-auto snap-x snap-mandatory py-3 px-2 items-center">
          {allFrames.map((frame) => {
            const isSelected = selectedFrame.id === frame.id;
            const thumb = frameThumbnails[frame.id];

            return (
              <div
                key={frame.id}
                onClick={() => setSelectedFrame(frame)}
                className={`snap-center shrink-0 w-44 sm:w-48 p-3 rounded-[24px] border transition-all duration-300 cursor-pointer flex flex-col items-center gap-2.5 ${
                  isSelected
                    ? "bg-white/25 border-white ring-2 ring-white/50 scale-[1.03] shadow-xl"
                    : "bg-white/10 border-white/25 opacity-80 hover:opacity-100"
                }`}
              >
                <div className="h-52 w-full flex items-center justify-center">
                  {thumb ? (
                    <img
                      src={thumb}
                      alt={frame.name}
                      className="max-h-52 w-auto object-contain rounded-none shadow-md block"
                    />
                  ) : (
                    <div className="w-32 h-44 bg-white/15 animate-pulse flex items-center justify-center text-[10px] text-white/75">
                      Memuat...
                    </div>
                  )}
                </div>

                <div className="text-center w-full">
                  <p className="text-xs font-semibold text-white truncate">
                    {frame.name}
                  </p>
                  <p className="text-[10px] text-white/75">
                    {frame.shotCount} Pose Foto
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => {
            setShots([]);
            setPendingShot(null);
            setStep("camera");
          }}
          className="w-full py-3.5 bg-[#1C1917] text-[#FAF8F4] border border-white/25 text-xs font-semibold rounded-full shadow-lg inline-flex items-center justify-center gap-2 hover:opacity-90 transition cursor-pointer"
        >
          <IconCamera className="w-4 h-4" />
          <span>Gunakan Bingkai Ini &amp; Buka Kamera</span>
          <IconArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  /* =========================================================================
     TAHAP 2A: KAMERA PER-JEPRET (SHUTTER, FILTER, TIMER DI DALAM LAYAR KAMERA)
     ========================================================================= */
  if (step === "camera") {
    return (
      <div className="animate-enter max-w-md mx-auto">
        <div
          style={{ aspectRatio: `${activeSlotRatio}` }}
          className="relative w-full max-h-[78vh] min-h-[440px] mx-auto overflow-hidden rounded-[32px] bg-[#121110] border border-white/45 shadow-2xl"
        >
          {cameraError ? (
            <div className="h-full flex flex-col items-center justify-center p-6 text-center text-white space-y-3">
              <p className="text-xs leading-relaxed">{cameraError}</p>
              <button
                type="button"
                onClick={() => startCamera(facingMode)}
                className="px-5 py-2.5 bg-white text-black rounded-full text-xs font-medium"
              >
                Aktifkan Kamera
              </button>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                style={{
                  filter: FILTERS.find((f) => f.id === filter)?.css || "none",
                  transform: facingMode === "user" ? "scaleX(-1)" : "none",
                }}
                className="w-full h-full object-cover"
              />

              {/* PATOKAN GUIDE SESUAI RASIO SLOT FRAME TERPILIH */}
              <div className="absolute inset-x-4 top-14 bottom-28 border-2 border-dashed border-white/70 rounded-2xl pointer-events-none flex flex-col justify-between p-2.5">
                <div className="flex justify-between">
                  <span className="w-4 h-4 border-t-2 border-l-2 border-[#C6B18E]" />
                  <span className="w-4 h-4 border-t-2 border-r-2 border-[#C6B18E]" />
                </div>
                <span className="self-center px-3 py-0.5 rounded-full bg-black/45 backdrop-blur-xs text-white text-[9px] tracking-widest uppercase">
                  Pose {shots.length + 1} dari {selectedFrame.shotCount}
                </span>
                <div className="flex justify-between">
                  <span className="w-4 h-4 border-b-2 border-l-2 border-[#C6B18E]" />
                  <span className="w-4 h-4 border-b-2 border-r-2 border-[#C6B18E]" />
                </div>
              </div>
            </>
          )}

          {/* BARIS ATAS DI DALAM KAMERA */}
          <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => setStep("select-frame")}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-black/60 backdrop-blur-md text-white text-[10px] tracking-wider uppercase border border-white/25 active:scale-95 transition disabled:opacity-40"
            >
              <IconArrowLeft className="w-3 h-3" />
              <span>Bingkai</span>
            </button>

            <span className="px-3 py-1 rounded-full bg-black/60 backdrop-blur-md text-white text-[10px] tracking-widest uppercase font-medium border border-white/20 truncate max-w-[46%]">
              {selectedFrame.name} ({shots.length + 1}/{selectedFrame.shotCount})
            </span>

            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                setFacingMode((m) => (m === "user" ? "environment" : "user"))
              }
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-black/60 backdrop-blur-md text-white text-[10px] tracking-wider uppercase border border-white/25 active:scale-95 transition disabled:opacity-40"
            >
              <IconFlipCamera className="w-3 h-3" />
              <span>Balik</span>
            </button>
          </div>

          {/* KONTROL BAWAH DI DALAM KAMERA */}
          <div className="absolute bottom-3 left-3 right-3 z-20 flex flex-col items-center gap-2.5">
            <div className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-black/50 backdrop-blur-md border border-white/20">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  disabled={isBusy}
                  onClick={() => setFilter(f.id)}
                  className={`px-2.5 py-1 rounded-full text-[10px] transition ${
                    filter === f.id
                      ? "bg-white text-[#1C1917] font-semibold shadow"
                      : "text-white/85 hover:text-white"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="w-full flex items-center justify-between px-4">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setTimerSec((t) => (t === 3 ? 5 : t === 5 ? 0 : 3))}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-full bg-black/60 backdrop-blur-md text-white text-[10px] border border-white/25 active:scale-95 transition"
              >
                <IconTimer className="w-3.5 h-3.5" />
                <span>{timerSec === 0 ? "0d" : `${timerSec}d`}</span>
              </button>

              <button
                type="button"
                disabled={isBusy || Boolean(cameraError)}
                onClick={handleSingleShotShutter}
                aria-label="Jepret Pose Ini"
                className="group relative w-16 h-16 rounded-full bg-white/95 p-1 shadow-[0_0_25px_rgba(0,0,0,0.5)] active:scale-90 transition disabled:opacity-40 cursor-pointer"
              >
                <span className="w-full h-full rounded-full border-2 border-[#1C1917] flex items-center justify-center bg-white group-hover:bg-[#FAF8F4]">
                  <IconCamera className="w-6 h-6 text-[#1C1917]" />
                </span>
              </button>

              <div className="px-3 py-2 rounded-full bg-black/60 backdrop-blur-md text-white text-[10px] border border-white/25">
                {shots.length}/{selectedFrame.shotCount}
              </div>
            </div>
          </div>

          {countdown !== null && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/45 backdrop-blur-[2px]">
              <span className="text-7xl font-light text-white tracking-widest">
                {countdown}
              </span>
            </div>
          )}

          {isFlashing && <div className="absolute inset-0 z-40 bg-white" />}
        </div>
      </div>
    );
  }

  /* =========================================================================
     TAHAP 2B: KONFIRMASI PER-JEPRET SEBELUM LANJUT POSE BERIKUTNYA
     ========================================================================= */
  if (step === "confirm-shot" && pendingShot) {
    const currentPoseNum = shots.length + 1;
    const isLastPose = currentPoseNum >= selectedFrame.shotCount;

    return (
      <div className="space-y-4 bg-black/45 backdrop-blur-xl p-5 sm:p-6 rounded-[32px] border border-white/40 shadow-2xl animate-enter text-white max-w-md w-full mx-auto text-center overflow-hidden">
        <div className="space-y-0.5">
          <p className="text-[10px] uppercase tracking-[0.25em] text-white/75">
            Konfirmasi Pose {currentPoseNum} dari {selectedFrame.shotCount}
          </p>
          <h2 className="text-lg font-semibold">Sudah Sesuai Dengan Pose Ini?</h2>
        </div>

        <div className="py-1 flex items-center justify-center">
          <img
            src={pendingShot}
            alt={`Pose ${currentPoseNum}`}
            className="max-h-[50vh] w-auto object-contain rounded-none shadow-[0_18px_45px_rgba(0,0,0,0.45)] block"
          />
        </div>

        <div className="flex gap-2.5 pt-1">
          <button
            type="button"
            disabled={isComposing}
            onClick={handleRetakeCurrentShot}
            className="w-2/5 py-3.5 bg-white text-[#1C1917] text-xs font-semibold rounded-full shadow hover:opacity-90 transition cursor-pointer disabled:opacity-40"
          >
            Ulangi Pose
          </button>
          <button
            type="button"
            disabled={isComposing}
            onClick={handleConfirmCurrentShot}
            className="w-3/5 py-3.5 bg-[#1C1917] text-[#FAF8F4] border border-white/25 text-xs font-semibold rounded-full shadow-lg inline-flex items-center justify-center gap-1.5 hover:opacity-90 transition cursor-pointer disabled:opacity-40"
          >
            <span>
              {isComposing
                ? "Menyusun Bingkai..."
                : isLastPose
                ? "Lihat Hasil Bingkai"
                : `Lanjut Pose ${currentPoseNum + 1}`}
            </span>
            <IconArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  /* =========================================================================
     TAHAP 3: PREVIEW HASIL SUSUNAN LENGKAP (POP-UP TRANSPARAN OUTLINE ROUNDED)
     ========================================================================= */
  return (
    <div className="space-y-4 bg-black/45 backdrop-blur-xl p-5 sm:p-6 rounded-[32px] border border-white/40 shadow-2xl animate-enter text-white max-w-md w-full mx-auto text-center overflow-hidden">
      <div className="space-y-0.5">
        <p className="text-[10px] uppercase tracking-[0.25em] text-white/75">
          Langkah 3 / 3 • Preview Susunan
        </p>
        <h2 className="text-xl font-semibold">Hasil Photobooth Anda</h2>
      </div>

      <div className="py-2 flex items-center justify-center">
        {composedResultUrl && (
          <img
            src={composedResultUrl}
            alt="Hasil Photobooth"
            className="max-h-[54vh] w-auto object-contain rounded-none shadow-[0_18px_45px_rgba(0,0,0,0.45)] block"
          />
        )}
      </div>

      <div className="flex gap-2.5 pt-1">
        <button
          type="button"
          onClick={() => {
            setShots([]);
            setPendingShot(null);
            setComposedResultUrl("");
            setStep("camera");
          }}
          className="w-2/5 py-3.5 bg-white text-[#1C1917] text-xs font-semibold rounded-full shadow hover:opacity-90 transition cursor-pointer"
        >
          Ulangi Semua
        </button>
        <button
          type="button"
          onClick={() => composedResultUrl && onComplete(composedResultUrl)}
          className="w-3/5 py-3.5 bg-[#1C1917] text-[#FAF8F4] border border-white/25 text-xs font-semibold rounded-full shadow-lg inline-flex items-center justify-center gap-1.5 hover:opacity-90 transition cursor-pointer"
        >
          <span>Tempel ke Dinding</span>
          <IconArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

"use client";

import React, { useEffect, useRef, useState } from "react";
import { IconCamera, IconFlipCamera, IconTimer, IconArrowLeft, IconArrowRight } from "./LuxuryIcons";

interface MomentCameraProps {
  maxAllowed: number;
  onComplete: (dataUrls: string[]) => void;
  onCancel: () => void;
}

type FilterType = "none" | "warm" | "bw" | "vintage";

const FILTERS: { id: FilterType; label: string; css: string }[] = [
  { id: "none", label: "Natural", css: "none" },
  { id: "warm", label: "Champagne", css: "sepia(0.18) contrast(1.05) brightness(1.03)" },
  { id: "bw", label: "Mono", css: "grayscale(1) contrast(1.18)" },
  { id: "vintage", label: "Silk", css: "contrast(0.96) brightness(1.04) saturate(0.88)" },
];

export default function MomentCamera({
  maxAllowed,
  onComplete,
  onCancel,
}: MomentCameraProps) {
  const [filter, setFilter] = useState<FilterType>("none");
  const [facingMode, setFacingMode] = useState<"user" | "environment">("environment");
  const [timerSec, setTimerSec] = useState<number>(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [isFlashing, setIsFlashing] = useState(false);
  const [cameraError, setCameraError] = useState<string>("");
  const [capturedList, setCapturedList] = useState<string[]>([]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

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
          width: { ideal: 1080 },
          height: { ideal: 1440 },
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
    startCamera(facingMode);
    return () => stopCamera();
  }, [facingMode]);

  const takePhotoNow = () => {
    if (capturedList.length >= maxAllowed) return;
    const video = videoRef.current;
    if (!video) return;

    const targetW = 900;
    const targetH = 1200; // Portrait vertikal 3:4
    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const vw = video.videoWidth || 900;
    const vh = video.videoHeight || 1200;
    const targetRatio = targetW / targetH;
    const videoRatio = vw / vh;

    let sx = 0;
    let sy = 0;
    let sWidth = vw;
    let sHeight = vh;

    if (videoRatio > targetRatio) {
      sWidth = vh * targetRatio;
      sx = (vw - sWidth) / 2;
    } else {
      sHeight = vw / targetRatio;
      sy = (vh - sHeight) / 2;
    }

    const activeFilter = FILTERS.find((f) => f.id === filter)?.css || "none";
    ctx.filter = activeFilter;

    if (facingMode === "user") {
      ctx.translate(targetW, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, sx, sy, sWidth, sHeight, 0, 0, targetW, targetH);

    setIsFlashing(true);
    setTimeout(() => setIsFlashing(false), 180);

    const shot = canvas.toDataURL("image/jpeg", 0.84);
    setCapturedList((prev) => [...prev, shot]);
  };

  const handleShutterClick = () => {
    if (capturedList.length >= maxAllowed) return;
    if (timerSec === 0) {
      takePhotoNow();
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
        takePhotoNow();
      }
    }, 1000);
  };

  const removeCaptured = (idx: number) => {
    setCapturedList((prev) => prev.filter((_, i) => i !== idx));
  };

  const canSnapMore = capturedList.length < maxAllowed;

  return (
    <div className="space-y-3 animate-enter max-w-md mx-auto">
      {/* Viewfinder Portrait 3:4 dengan Seluruh Kontrol di Dalam Kamera */}
      <div className="relative overflow-hidden rounded-[28px] bg-[#121110] aspect-[3/4] max-h-[74vh] mx-auto border border-[#C6B18E]/50 shadow-2xl">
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

            {/* Patokan Area Aman Portrait */}
            <div className="absolute inset-x-4 top-14 bottom-28 border border-dashed border-white/50 rounded-2xl pointer-events-none flex flex-col justify-between p-2">
              <div className="flex justify-between">
                <span className="w-3.5 h-3.5 border-t-2 border-l-2 border-white/85" />
                <span className="w-3.5 h-3.5 border-t-2 border-r-2 border-white/85" />
              </div>
              <span className="self-center px-2.5 py-0.5 rounded-full bg-black/40 text-white/85 text-[9px] tracking-widest uppercase">
                Portrait 3:4 • {capturedList.length}/{maxAllowed}
              </span>
              <div className="flex justify-between">
                <span className="w-3.5 h-3.5 border-b-2 border-l-2 border-white/85" />
                <span className="w-3.5 h-3.5 border-b-2 border-r-2 border-white/85" />
              </div>
            </div>
          </>
        )}

        {/* Baris Atas di Dalam Kamera */}
        <div className="absolute top-3 left-3 right-3 z-20 flex justify-between items-center">
          <button
            type="button"
            disabled={countdown !== null}
            onClick={() => {
              stopCamera();
              onCancel();
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-black/60 backdrop-blur-md text-white text-[10px] tracking-wider uppercase active:scale-95 transition"
          >
            <IconArrowLeft className="w-3 h-3" />
            <span>Batal</span>
          </button>

          <button
            type="button"
            disabled={countdown !== null}
            onClick={() =>
              setFacingMode((m) => (m === "user" ? "environment" : "user"))
            }
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-black/60 backdrop-blur-md text-white text-[10px] tracking-wider uppercase active:scale-95 transition"
          >
            <IconFlipCamera className="w-3 h-3" />
            <span>Balik</span>
          </button>
        </div>

        {/* Kontrol Bawah di Dalam Kamera: Filter + Shutter + Timer */}
        <div className="absolute bottom-3 left-3 right-3 z-20 flex flex-col items-center gap-2">
          <div className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-black/50 backdrop-blur-md">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                disabled={countdown !== null}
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
              disabled={countdown !== null}
              onClick={() => setTimerSec((t) => (t === 0 ? 3 : 0))}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-full bg-black/60 backdrop-blur-md text-white text-[10px] border border-white/20"
            >
              <IconTimer className="w-3.5 h-3.5" />
              <span>{timerSec === 0 ? "0d" : "3d"}</span>
            </button>

            <button
              type="button"
              onClick={handleShutterClick}
              disabled={!canSnapMore || countdown !== null || Boolean(cameraError)}
              aria-label="Jepret Momen"
              className="group relative w-16 h-16 rounded-full bg-white/95 p-1 shadow-[0_0_25px_rgba(0,0,0,0.5)] active:scale-90 transition disabled:opacity-40 cursor-pointer"
            >
              <span className="w-full h-full rounded-full border-2 border-[#1C1917] flex items-center justify-center bg-white">
                <IconCamera className="w-6 h-6 text-[#1C1917]" />
              </span>
            </button>

            {capturedList.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  stopCamera();
                  onComplete(capturedList);
                }}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-full bg-[#C6B18E] text-[#1C1917] font-semibold text-[10px] shadow"
              >
                <span>Lanjut</span>
                <IconArrowRight className="w-3 h-3" />
              </button>
            ) : (
              <span className="px-3 py-2 rounded-full bg-black/60 text-white text-[10px] border border-white/20">
                0/{maxAllowed}
              </span>
            )}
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

      {/* Strip Thumbnail Ringkas Jika Sudah Ada Jepretan */}
      {capturedList.length > 0 && (
        <div className="flex items-center justify-between gap-2 bg-[#FAF8F4]/95 backdrop-blur-md px-3 py-2 rounded-2xl border border-[#C6B18E]/50 shadow-lg">
          <div className="flex gap-2 overflow-x-auto py-0.5">
            {capturedList.map((url, idx) => (
              <div key={idx} className="relative shrink-0 w-10 aspect-[3/4]">
                <img
                  src={url}
                  alt={`Momen ${idx + 1}`}
                  className="w-full h-full object-cover rounded-none block"
                />
                <button
                  type="button"
                  onClick={() => removeCaptured(idx)}
                  className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#1C1917] text-white text-[9px] flex items-center justify-center"
                >
                  ×
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              stopCamera();
              onComplete(capturedList);
            }}
            className="shrink-0 px-4 py-2 bg-[#1C1917] text-[#FAF8F4] text-xs font-medium rounded-full inline-flex items-center gap-1.5"
          >
            <span>Simpan ({capturedList.length})</span>
            <IconArrowRight className="w-3 h-3" />
          </button>
        </div>
      )}
    </div>
  );
}

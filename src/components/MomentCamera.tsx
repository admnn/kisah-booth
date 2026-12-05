"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  IconCamera,
  IconFlipCamera,
  IconArrowLeft,
  IconArrowRight,
} from "./LuxuryIcons";

interface MomentCameraProps {
  maxAllowed: number;
  onComplete: (photos: string[]) => void;
  onCancel: () => void;
}

export default function MomentCamera({
  maxAllowed,
  onComplete,
  onCancel,
}: MomentCameraProps) {
  const [facingMode, setFacingMode] = useState<"user" | "environment">("environment");
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [photos, setPhotos] = useState<string[]>([]);
  const [isFlashing, setIsFlashing] = useState(false);
  const [cameraError, setCameraError] = useState<string>("");

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const hwZoomSupportedRef = useRef<boolean>(false);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    hwZoomSupportedRef.current = false;
  };

  const applyZoom = async (targetZoom: number) => {
    const clamped = Math.min(2.5, Math.max(1, Number(targetZoom.toFixed(1))));
    setZoomLevel(clamped);

    const track = streamRef.current?.getVideoTracks()[0];
    if (track && hwZoomSupportedRef.current) {
      try {
        const caps = track.getCapabilities() as MediaTrackCapabilities & {
          zoom?: { min: number; max: number };
        };
        if (caps.zoom) {
          const hwVal = Math.min(caps.zoom.max, Math.max(caps.zoom.min, clamped));
          await track.applyConstraints({
            advanced: [{ zoom: hwVal } as MediaTrackConstraintSet],
          });
        }
      } catch {
        // fallback ke digital zoom
      }
    }
  };

  const startCamera = async (mode: "user" | "environment" = facingMode) => {
    stopCamera();
    setCameraError("");
    setZoomLevel(1);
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
        hwZoomSupportedRef.current = Boolean(caps.zoom);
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
    startCamera(facingMode);
    return () => stopCamera();
  }, [facingMode]);

  const handleCapture = () => {
    if (photos.length >= maxAllowed) return;
    const video = videoRef.current;
    if (!video) return;

    const vw = video.videoWidth || 1280;
    const vh = video.videoHeight || 720;

    const effectiveDigitalZoom = hwZoomSupportedRef.current ? 1 : zoomLevel;
    const sWidth = vw / effectiveDigitalZoom;
    const sHeight = vh / effectiveDigitalZoom;
    const sx = (vw - sWidth) / 2;
    const sy = (vh - sHeight) / 2;

    const maxDim = 1280;
    const scale = Math.max(sWidth, sHeight) > maxDim ? maxDim / Math.max(sWidth, sHeight) : 1;
    const outW = Math.round(sWidth * scale);
    const outH = Math.round(sHeight * scale);

    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (facingMode === "user") {
      ctx.translate(outW, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, sx, sy, sWidth, sHeight, 0, 0, outW, outH);

    setIsFlashing(true);
    setTimeout(() => setIsFlashing(false), 160);

    const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
    setPhotos((prev) => [...prev, dataUrl]);
  };

  const removePhoto = (index: number) => {
    setPhotos((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleFinish = () => {
    if (photos.length === 0) return;
    stopCamera();
    onComplete(photos);
  };

  const isFull = photos.length >= maxAllowed;
  const visualScale = hwZoomSupportedRef.current ? 1 : zoomLevel;

  return (
    <div className="space-y-3 animate-enter max-w-md w-full mx-auto">
      <div className="relative w-full h-[76vh] min-h-[480px] max-h-[700px] overflow-hidden rounded-[32px] bg-[#121110] border border-white/45 shadow-2xl">
        {/* KAMERA LIVE FULL MENGISI SELURUH ROUNDED */}
        {cameraError ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-white space-y-3 z-10">
            <p className="text-xs leading-relaxed break-words">{cameraError}</p>
            <button
              type="button"
              onClick={() => startCamera(facingMode)}
              className="px-5 py-2.5 bg-white text-black rounded-full text-xs font-medium cursor-pointer"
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
              transform: `${facingMode === "user" ? "scaleX(-1) " : ""}scale(${visualScale})`,
            }}
            className="absolute inset-0 w-full h-full object-cover transition-transform duration-200"
          />
        )}

        {/* BARIS ATAS MENGAMBANG CLEAN DI ATAS KAMERA LIVE */}
        <div className="absolute top-3.5 left-3.5 right-3.5 z-20 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onCancel();
            }}
            className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-black/35 backdrop-blur-md text-white text-[10px] tracking-wider uppercase border border-white/30 active:scale-95 transition shrink-0 cursor-pointer"
          >
            <IconArrowLeft className="w-3 h-3" />
            <span>Kembali</span>
          </button>

          <span className="px-3.5 py-1.5 rounded-full bg-black/35 backdrop-blur-md text-white text-[10px] tracking-widest uppercase font-medium border border-white/25 truncate">
            {photos.length}/{maxAllowed} Foto
          </span>

          <button
            type="button"
            onClick={() =>
              setFacingMode((m) => (m === "user" ? "environment" : "user"))
            }
            className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-black/35 backdrop-blur-md text-white text-[10px] tracking-wider uppercase border border-white/30 active:scale-95 transition shrink-0 cursor-pointer"
          >
            <IconFlipCamera className="w-3 h-3" />
            <span>Balik</span>
          </button>
        </div>

        {/* BARIS BAWAH CLEAN: [Zoom] --- [Shutter] --- [Lanjut] */}
        <div className="absolute bottom-4 left-3.5 right-3.5 z-20 flex items-center justify-between px-2">
          {/* Kontrol Zoom Ringkas */}
          <div className="flex items-center gap-1 px-2 py-1.5 rounded-full bg-black/35 backdrop-blur-md border border-white/30 shrink-0">
            <button
              type="button"
              disabled={zoomLevel <= 1}
              onClick={() => applyZoom(zoomLevel - 0.2)}
              className="w-5 h-5 rounded-full bg-white/20 text-white text-xs font-bold flex items-center justify-center disabled:opacity-35 cursor-pointer"
              aria-label="Zoom Out"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => applyZoom(1)}
              className="px-1 text-[10px] font-semibold text-white tracking-tight cursor-pointer"
              title="Reset Zoom 1.0x"
            >
              {zoomLevel.toFixed(1)}x
            </button>
            <button
              type="button"
              disabled={zoomLevel >= 2.5}
              onClick={() => applyZoom(zoomLevel + 0.2)}
              className="w-5 h-5 rounded-full bg-white/20 text-white text-xs font-bold flex items-center justify-center disabled:opacity-35 cursor-pointer"
              aria-label="Zoom In"
            >
              +
            </button>
          </div>

          {/* Tombol Shutter Utama */}
          <button
            type="button"
            disabled={isFull || Boolean(cameraError)}
            onClick={handleCapture}
            aria-label="Jepret Momen"
            className="group relative w-16 h-16 rounded-full bg-white/95 p-1 shadow-[0_8px_30px_rgba(0,0,0,0.45)] active:scale-90 transition disabled:opacity-40 cursor-pointer shrink-0"
          >
            <span className="w-full h-full rounded-full border-2 border-[#1C1917] flex items-center justify-center bg-white group-hover:bg-[#FAF8F4]">
              <IconCamera className="w-6 h-6 text-[#1C1917]" />
            </span>
          </button>

          {/* Tombol Lanjut (atau spacer seimbang agar shutter tetap di tengah) */}
          {photos.length > 0 ? (
            <button
              type="button"
              onClick={handleFinish}
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full bg-[#1C1917] text-[#FAF8F4] text-[10px] font-semibold tracking-wider uppercase border border-white/35 shadow-lg active:scale-95 transition shrink-0 cursor-pointer"
            >
              <span>Lanjut</span>
              <IconArrowRight className="w-3 h-3" />
            </button>
          ) : (
            <div className="w-[76px]" />
          )}
        </div>

        {isFlashing && <div className="absolute inset-0 z-40 bg-white" />}
      </div>

      {/* Strip Thumbnail Foto Tersimpan */}
      {photos.length > 0 && (
        <div className="bg-black/45 backdrop-blur-xl px-3.5 py-2.5 rounded-[24px] border border-white/40 shadow-lg flex items-center gap-2 overflow-x-auto">
          {photos.map((url, i) => (
            <div key={i} className="relative shrink-0 w-12 aspect-[3/4]">
              <img
                src={url}
                alt={`Shot ${i + 1}`}
                className="w-full h-full object-cover rounded-none border border-white/40"
              />
              <button
                type="button"
                onClick={() => removePhoto(i)}
                aria-label="Hapus foto"
                className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[#7F2933] text-white text-[9px] flex items-center justify-center shadow cursor-pointer"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

"use client";

import React, { useEffect, useRef, useState } from "react";
import { IconFlipCamera, IconArrowLeft, IconArrowRight } from "./LuxuryIcons";

interface MomentCameraProps {
  maxAllowed: number;
  onComplete: (photos: string[]) => void;
  onCancel: () => void;
  theme?: "editorial" | "y2k";
}

export default function MomentCamera({
  maxAllowed,
  onComplete,
  onCancel,
  theme = "editorial",
}: MomentCameraProps) {
  const [facingMode, setFacingMode] = useState<"user" | "environment">("environment");
  const [photos, setPhotos] = useState<string[]>([]);
  const [isFlashing, setIsFlashing] = useState(false);
  const [cameraError, setCameraError] = useState<string>("");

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
    startCamera(facingMode);
    return () => stopCamera();
  }, [facingMode]);

  const handleCapture = () => {
    if (photos.length >= maxAllowed) return;
    const video = videoRef.current;
    if (!video) return;

    const vw = video.videoWidth || 1280;
    const vh = video.videoHeight || 720;
    const targetRatio = 3 / 4;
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

    const outW = 1080;
    const outH = 1440;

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

    setPhotos((prev) => [...prev, canvas.toDataURL("image/jpeg", 0.96)]);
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

  if (theme !== "y2k") {
    return (
      <div className="fixed inset-0 z-50 bg-black text-white flex flex-col justify-between pt-4 pb-6 px-3 sm:px-6 select-none overflow-hidden">
        <div className="flex items-center justify-between gap-2 max-w-md w-full mx-auto shrink-0">
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onCancel();
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/10 text-white text-[11px] border border-white/20 cursor-pointer"
          >
            <IconArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali</span>
          </button>

          <p className="text-[10px] uppercase tracking-[0.22em] text-white/75">
            Moment ({photos.length}/{maxAllowed})
          </p>

          <div className="w-14" />
        </div>

        <div className="flex-1 flex items-center justify-center min-h-0 my-2">
          <div className="relative w-full max-w-md aspect-[3/4] max-h-[56dvh] bg-neutral-950 border border-white/20 overflow-hidden flex items-center justify-center">
            {cameraError ? (
              <div className="p-4 text-center space-y-2.5">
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
                  transform: facingMode === "user" ? "scaleX(-1)" : "none",
                }}
                className="w-full h-full object-cover block"
              />
            )}

            {isFlashing && <div className="absolute inset-0 z-40 bg-white" />}
          </div>
        </div>

        <div className="max-w-md w-full mx-auto space-y-4 shrink-0">
          <div className="flex items-center justify-center gap-2 min-h-[52px]">
            {photos.map((url, idx) => (
              <div key={idx} className="relative w-12 h-14 border border-white/40 overflow-visible">
                <img src={url} alt={`Moment ${idx + 1}`} className="w-full h-full object-cover block" />
                <button
                  type="button"
                  onClick={() => removePhoto(idx)}
                  className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-white text-black text-xs font-bold flex items-center justify-center shadow cursor-pointer"
                >
                  ×
                </button>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between px-4">
            <button
              type="button"
              onClick={() => setFacingMode((m) => (m === "user" ? "environment" : "user"))}
              aria-label="Balik Kamera"
              className="w-11 h-11 rounded-full bg-white/15 border border-white/25 flex items-center justify-center text-white active:scale-90 transition cursor-pointer"
            >
              <IconFlipCamera className="w-5 h-5" />
            </button>

            <button
              type="button"
              disabled={isFull || Boolean(cameraError)}
              onClick={handleCapture}
              aria-label="Jepret Momen"
              className="w-[72px] h-[72px] rounded-full border-[3px] border-white p-1 flex items-center justify-center active:scale-90 transition disabled:opacity-40 cursor-pointer"
            >
              <span className="w-full h-full rounded-full bg-white block" />
            </button>

            {photos.length > 0 ? (
              <button
                type="button"
                onClick={handleFinish}
                className="inline-flex items-center gap-1 px-4 py-2.5 rounded-full bg-white text-[#1C1917] text-xs font-semibold shadow cursor-pointer"
              >
                <span>Lanjut</span>
                <IconArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <div className="w-16" />
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 y2k-lime-shell p-2 sm:p-4 flex items-center justify-center select-none overflow-hidden">
      <div className="relative w-full h-full rounded-[26px] border-[2.5px] border-[#141414] y2k-grid-paper flex flex-col justify-between pt-3.5 pb-4 px-3 sm:px-6 overflow-hidden shadow-[0_8px_0_#141414]">
        <div className="flex items-center justify-between gap-2 max-w-md w-full mx-auto shrink-0">
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onCancel();
            }}
            className="btn-y2k-white inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs text-[#141414] cursor-pointer"
          >
            <IconArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>

          <div className="text-center">
            <p className="text-base sm:text-lg italic tracking-wider uppercase text-[#E84C88] leading-none">
              MOMENT SNAP
            </p>
            <p className="text-[10px] text-[#141414] uppercase tracking-wider mt-0.5">
              {photos.length} / {maxAllowed} PHOTOS
            </p>
          </div>

          <div className="w-14" />
        </div>

        <div className="flex-1 flex items-center justify-center min-h-0 my-2">
          <div className="relative w-full max-w-md aspect-[3/4] max-h-[56dvh] bg-[#141414] rounded-2xl border-[2.5px] border-[#141414] shadow-[4px_4px_0_#141414] overflow-hidden flex items-center justify-center">
            {cameraError ? (
              <div className="p-4 text-center space-y-2.5 text-white">
                <p className="text-xs">{cameraError}</p>
                <button
                  type="button"
                  onClick={() => startCamera(facingMode)}
                  className="btn-y2k-coral px-4 py-2 rounded-full text-xs cursor-pointer"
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
                  transform: facingMode === "user" ? "scaleX(-1)" : "none",
                }}
                className="w-full h-full object-cover block"
              />
            )}

            {isFlashing && <div className="absolute inset-0 z-40 bg-white" />}
          </div>
        </div>

        <div className="max-w-md w-full mx-auto space-y-3 shrink-0">
          <div className="flex items-center justify-center gap-2 min-h-[54px]">
            {photos.map((url, idx) => (
              <div key={idx} className="relative w-12 h-14 rounded-xl border-2 border-[#141414] bg-white shadow-[2px_2px_0_#141414] overflow-visible">
                <img src={url} alt={`Moment ${idx + 1}`} className="w-full h-full object-cover rounded-[10px] block" />
                <button
                  type="button"
                  onClick={() => removePhoto(idx)}
                  className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-[#E84C88] text-white border-2 border-[#141414] text-xs flex items-center justify-center shadow cursor-pointer"
                >
                  ×
                </button>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between px-4">
            <button
              type="button"
              onClick={() => setFacingMode((m) => (m === "user" ? "environment" : "user"))}
              aria-label="Balik Kamera"
              className="btn-y2k-white w-12 h-12 rounded-full flex items-center justify-center text-[#141414] cursor-pointer"
            >
              <IconFlipCamera className="w-5 h-5" />
            </button>

            <button
              type="button"
              disabled={isFull || Boolean(cameraError)}
              onClick={handleCapture}
              aria-label="Jepret Momen"
              className="w-[72px] h-[72px] rounded-full bg-[#F4643E] border-[3px] border-[#141414] shadow-[4px_4px_0_#141414] p-1.5 flex items-center justify-center active:translate-x-[2px] active:translate-y-[2px] transition disabled:opacity-40 cursor-pointer"
            >
              <span className="w-full h-full rounded-full bg-white border-2 border-[#141414] block" />
            </button>

            {photos.length > 0 ? (
              <button
                type="button"
                onClick={handleFinish}
                className="btn-y2k-indigo inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs uppercase cursor-pointer"
              >
                <span>Lanjut</span>
                <IconArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <div className="w-16" />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

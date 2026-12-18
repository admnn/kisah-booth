"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { collection, doc, getDocs, query, setDoc, where } from "firebase/firestore";
import { db, EventData, FrameTemplate, SlotBox, StudioSession } from "@/lib/firebase";
import { IconArrowLeft, IconCamera, IconFrame, IconSparkle } from "@/components/LuxuryIcons";

const BRIDGE_URL = "http://localhost:5515";

type StudioStep = "idle" | "select-frame" | "capture" | "output" | "processing" | "done";

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  box: SlotBox
) {
  const targetRatio = box.w / box.h;
  const imgRatio = img.width / img.height;
  let sx = 0,
    sy = 0,
    sw = img.width,
    sh = img.height;

  if (imgRatio > targetRatio) {
    sw = img.height * targetRatio;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / targetRatio;
    sy = (img.height - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, box.x, box.y, box.w, box.h);
}

async function composeDynamicFrame(
  frame: FrameTemplate,
  rawPhotos: string[],
  mode: "unique" | "mirror"
): Promise<{ pngDataUrl: string; previewDataUrl: string }> {
  const cw = frame.canvas_width || 1200;
  const ch = frame.canvas_height || 1800;
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, cw, ch);

  const slots = frame.slots || [];
  const overlayImg = frame.overlay_url ? await loadImage(frame.overlay_url) : null;

  if (frame.layer_mode === "background" && overlayImg) {
    ctx.drawImage(overlayImg, 0, 0, cw, ch);
  }

  for (let i = 0; i < slots.length; i++) {
    const photoIdx =
      mode === "mirror" && rawPhotos.length > 0 ? i % rawPhotos.length : i;
    const src = rawPhotos[photoIdx];
    if (!src) continue;
    try {
      const pImg = await loadImage(src);
      drawCover(ctx, pImg, slots[i]);
    } catch {}
  }

  if (frame.layer_mode !== "background" && overlayImg) {
    ctx.drawImage(overlayImg, 0, 0, cw, ch);
  }

  const pngDataUrl = canvas.toDataURL("image/png");

  // Preview JPEG ringan untuk tampil cepat di HP tamu
  const pScale = Math.min(1, 900 / cw);
  const pCanvas = document.createElement("canvas");
  pCanvas.width = Math.round(cw * pScale);
  pCanvas.height = Math.round(ch * pScale);
  const pCtx = pCanvas.getContext("2d")!;
  pCtx.drawImage(canvas, 0, 0, pCanvas.width, pCanvas.height);
  const previewDataUrl = pCanvas.toDataURL("image/jpeg", 0.82);

  return { pngDataUrl, previewDataUrl };
}

async function uploadToCloudinary(
  dataUrl: string,
  folder: string,
  publicId: string
): Promise<string> {
  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const uploadPreset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET;
  if (!cloudName || !uploadPreset) {
    throw new Error(
      "NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME / NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET belum diisi di .env.local"
    );
  }
  const form = new FormData();
  form.append("file", dataUrl);
  form.append("upload_preset", uploadPreset);
  form.append("folder", folder);
  form.append("public_id", publicId);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
    method: "POST",
    body: form,
  });
  const json = await res.json();
  if (!res.ok || !json.secure_url) {
    throw new Error(json?.error?.message || "Upload ke Cloudinary gagal");
  }
  return json.secure_url as string;
}

function generateSessionCode() {
  const num = Math.floor(100 + Math.random() * 900);
  return `KS-${num}`;
}

export default function StudioKioskPage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;

  const [event, setEvent] = useState<EventData | null>(null);
  const [frames, setFrames] = useState<FrameTemplate[]>([]);
  const [loading, setLoading] = useState(true);

  const [step, setStep] = useState<StudioStep>("idle");
  const [selectedFrame, setSelectedFrame] = useState<FrameTemplate | null>(null);
  const [shots, setShots] = useState<(string | null)[]>([]);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [isFlashing, setIsFlashing] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);

  const [composedPng, setComposedPng] = useState<string>("");
  const [composedPreview, setComposedPreview] = useState<string>("");
  const [printCopies, setPrintCopies] = useState(1);
  const [createdSession, setCreatedSession] = useState<StudioSession | null>(null);
  const [statusMsg, setStatusMsg] = useState("");

  // Status hardware DSLR Bridge
  const [bridgeOnline, setBridgeOnline] = useState(false);
  const [cameraConnected, setCameraConnected] = useState(false);
  const [printerReady, setPrinterReady] = useState(false);
  const [liveViewTick, setLiveViewTick] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Load Event & Custom Frames
  useEffect(() => {
    if (!slug) return;
    (async () => {
      try {
        const qEv = query(collection(db, "events"), where("slug", "==", slug));
        const evSnap = await getDocs(qEv);
        if (!evSnap.empty) {
          const d = evSnap.docs[0];
          const ev = { id: d.id, ...(d.data() as Omit<EventData, "id">) };
          setEvent(ev);
          const qFr = query(collection(db, "frames"), where("event_id", "==", ev.id));
          const frSnap = await getDocs(qFr);
          const list = frSnap.docs.map((f) => ({
            id: f.id,
            ...(f.data() as Omit<FrameTemplate, "id">),
          }));
          setFrames(list);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [slug]);

  // Cek status DSLR Bridge (Windows digiCamControl + Printer)
  useEffect(() => {
    let alive = true;
    const check = async () => {
      try {
        const r = await fetch(`${BRIDGE_URL}/status`, { cache: "no-store" });
        if (!r.ok) throw new Error("offline");
        const data = await r.json();
        if (!alive) return;
        setBridgeOnline(true);
        setCameraConnected(Boolean(data.cameraConnected));
        setPrinterReady(Boolean(data.printerReady));
      } catch {
        if (!alive) return;
        setBridgeOnline(false);
        setCameraConnected(false);
        setPrinterReady(false);
      }
    };
    check();
    const id = setInterval(check, 4000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  // Fallback webcam browser saat DSLR Bridge belum terhubung
  const stopWebcam = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (step !== "capture" || cameraConnected) {
      stopWebcam();
      return;
    }
    let mounted = true;
    navigator.mediaDevices
      ?.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
      .then((s) => {
        if (!mounted) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = s;
        if (videoRef.current) {
          videoRef.current.srcObject = s;
          videoRef.current.play().catch(() => {});
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
      stopWebcam();
    };
  }, [step, cameraConnected, stopWebcam]);

  // Refresh gambar liveview DSLR tiap 180ms saat di langkah capture
  useEffect(() => {
    if (step !== "capture" || !cameraConnected) return;
    const id = setInterval(() => setLiveViewTick((t) => t + 1), 180);
    return () => clearInterval(id);
  }, [step, cameraConnected]);

  const fillMode: "unique" | "mirror" = selectedFrame?.fill_mode ?? "unique";
  const requiredShots = useMemo(() => {
    if (!selectedFrame) return 4;
    const count = selectedFrame.slots?.length || selectedFrame.shots || 4;
    return fillMode === "mirror" && count >= 2 ? Math.ceil(count / 2) : count;
  }, [selectedFrame, fillMode]);

  const activeSlotIdx = useMemo(() => {
    const empty = shots.findIndex((s) => !s);
    return empty === -1 ? Math.max(0, shots.length - 1) : empty;
  }, [shots]);

  const handleChooseFrame = (frame: FrameTemplate) => {
    setSelectedFrame(frame);
    const total = frame.slots?.length || frame.shots || 4;
    const needed = frame.fill_mode === "mirror" && total >= 2 ? Math.ceil(total / 2) : total;
    setShots(Array(needed).fill(null));
    setComposedPng("");
    setComposedPreview("");
    setCreatedSession(null);
    setStep("capture");
  };

  const captureFromWebcam = (): string | null => {
    const v = videoRef.current;
    if (!v) return null;
    const c = document.createElement("canvas");
    c.width = v.videoWidth || 1280;
    c.height = v.videoHeight || 720;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(v, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.92);
  };

  const handleTriggerShot = async () => {
    if (isCapturing || !selectedFrame) return;
    setIsCapturing(true);

    for (let t = 3; t >= 1; t--) {
      setCountdown(t);
      await new Promise((r) => setTimeout(r, 750));
    }
    setCountdown(null);
    setIsFlashing(true);
    setTimeout(() => setIsFlashing(false), 180);

    let dataUrl: string | null = null;
    if (cameraConnected) {
      try {
        const res = await fetch(`${BRIDGE_URL}/capture`, { method: "POST" });
        const json = await res.json();
        if (json.ok && json.dataUrl) dataUrl = json.dataUrl;
      } catch {}
    } else {
      dataUrl = captureFromWebcam();
    }

    if (dataUrl) {
      const next = [...shots];
      const idx = next.findIndex((s) => !s);
      if (idx !== -1) next[idx] = dataUrl;
      setShots(next);

      if (next.every(Boolean)) {
        setStatusMsg("Menyusun frame 300 DPI...");
        const rawList = next.filter(Boolean) as string[];
        const { pngDataUrl, previewDataUrl } = await composeDynamicFrame(
          selectedFrame,
          rawList,
          fillMode
        );
        setComposedPng(pngDataUrl);
        setComposedPreview(previewDataUrl);
        setStatusMsg("");
        setStep("output");
      }
    }

    setIsCapturing(false);
  };

  const handleFinalizeSession = async (outputMode: "print_and_softcopy" | "softcopy_only") => {
    if (!event || !selectedFrame || !composedPng) return;
    setStep("processing");
    setStatusMsg("Menyimpan sesi foto ke cloud...");

    try {
      const sessionCode = generateSessionCode();
      const sessionId = `${Date.now()}_${sessionCode}`;
      const basePath = `events/${event.id}/studio_sessions/${sessionId}`;

      // 1. Upload hasil final berframe & preview ke Cloudinary
      const framedUrl = await uploadToCloudinary(composedPng, basePath, "framed_final");
      const previewUrl = await uploadToCloudinary(
        composedPreview || composedPng,
        basePath,
        "framed_preview"
      );

      // 2. Upload semua foto mentah per sesi ke Cloudinary
      const rawUrls: string[] = [];
      const validShots = shots.filter(Boolean) as string[];
      for (let i = 0; i < validShots.length; i++) {
        setStatusMsg(`Menyimpan foto satuan ${i + 1}/${validShots.length}...`);
        const url = await uploadToCloudinary(
          validShots[i],
          basePath,
          `raw_${String(i + 1).padStart(2, "0")}`
        );
        rawUrls.push(url);
      }

      // 3. Silent print jika dipilih
      let printStatus: StudioSession["print_status"] =
        outputMode === "print_and_softcopy" ? "pending" : "skipped";

      if (outputMode === "print_and_softcopy" && bridgeOnline) {
        setStatusMsg(`Mencetak ${printCopies} lembar...`);
        try {
          const pRes = await fetch(`${BRIDGE_URL}/print`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ imageDataUrl: composedPng, copies: printCopies }),
          });
          printStatus = pRes.ok ? "printed" : "failed";
        } catch {
          printStatus = "failed";
        }
      }

      const newSession: StudioSession = {
        id: sessionId,
        session_code: sessionCode,
        event_id: event.id,
        slug: event.slug,
        frame_id: selectedFrame.id,
        frame_name: selectedFrame.name,
        fill_mode: fillMode,
        framed_url: framedUrl,
        preview_url: previewUrl,
        raw_urls: rawUrls,
        output_mode: outputMode,
        print_copies: outputMode === "print_and_softcopy" ? printCopies : 0,
        print_status: printStatus,
        created_at: Date.now(),
      };

      await setDoc(doc(db, "studio_sessions", sessionId), newSession);
      setCreatedSession(newSession);
      setStatusMsg("");
      setStep("done");
    } catch (err) {
      console.error(err);
      setStatusMsg(`Gagal menyimpan sesi: ${err instanceof Error ? err.message : String(err)}`);
      setStep("output");
    }
  };

  const handleReprint = async () => {
    if (!composedPng || !bridgeOnline) return;
    try {
      await fetch(`${BRIDGE_URL}/print`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageDataUrl: composedPng, copies: 1 }),
      });
    } catch {}
  };

  if (loading || !event) {
    return (
      <main className="h-[100dvh] w-screen paper-grain flex items-center justify-center">
        <div className="w-7 h-7 rounded-full border-2 border-[#C6B18E] border-t-[#1C1917] animate-spin" />
      </main>
    );
  }

  const isY2K = event.ui_theme === "y2k";
  const downloadSessionUrl =
    createdSession && typeof window !== "undefined"
      ? `${window.location.origin}/${event.slug}/s/${createdSession.id}`
      : "";
  const qrUrl = downloadSessionUrl
    ? `https://api.qrserver.com/v1/create-qr-code/?size=420x420&margin=6&data=${encodeURIComponent(downloadSessionUrl)}`
    : "";

  return (
    <main
      className={`min-h-[100dvh] w-screen flex flex-col justify-between p-4 sm:p-7 select-none overflow-hidden ${
        isY2K ? "theme-y2k y2k-lime-shell" : "theme-editorial paper-grain text-[#1C1917]"
      }`}
    >
      {/* Top Status Bar */}
      <header className="flex items-center justify-between gap-3 max-w-6xl w-full mx-auto">
        <div className="flex items-center gap-2.5 min-w-0">
          {step !== "idle" && step !== "processing" && (
            <button
              type="button"
              onClick={() => setStep(step === "select-frame" ? "idle" : "select-frame")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                isY2K ? "btn-y2k-white" : "bg-white border border-[#1C1917]/20"
              }`}
            >
              <IconArrowLeft className="w-3.5 h-3.5" />
              <span>Kembali</span>
            </button>
          )}
          <div className="truncate">
            <p className="text-[10px] uppercase tracking-[0.22em] opacity-75">
              DSLR STUDIO KIOSK
            </p>
            <h1 className="text-lg sm:text-2xl font-semibold truncate">
              {event.couple_name}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 text-[11px]">
          <span
            className={`px-3 py-1 rounded-full border font-semibold ${
              cameraConnected
                ? "bg-emerald-100 border-emerald-500 text-emerald-800"
                : "bg-amber-100 border-amber-500 text-amber-800"
            }`}
          >
            {cameraConnected ? "DSLR OK" : "Webcam Fallback"}
          </span>
          <span
            className={`px-3 py-1 rounded-full border font-semibold ${
              printerReady
                ? "bg-emerald-100 border-emerald-500 text-emerald-800"
                : "bg-neutral-100 border-neutral-400 text-neutral-700"
            }`}
          >
            {printerReady ? "Printer OK" : "Printer Offline"}
          </span>
        </div>
      </header>

      {/* Main Content */}
      <section className="flex-1 flex flex-col items-center justify-center max-w-6xl w-full mx-auto py-4">
        {step === "idle" && (
          <div className="text-center space-y-6 max-w-lg animate-enter">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white border border-[#1C1917]/20 text-xs uppercase tracking-[0.2em]">
              <IconSparkle className="w-4 h-4" />
              <span>Studio Photobooth</span>
            </div>
            <h2 className="text-4xl sm:text-6xl font-semibold leading-tight">
              Abadikan Momen Terbaikmu
            </h2>
            <p className="text-sm opacity-80">
              Pilih frame custom favoritmu, berpose di depan kamera DSLR, lalu cetak 4R atau simpan softcopy via QR Code.
            </p>
            <button
              type="button"
              onClick={() => setStep("select-frame")}
              className={`px-10 py-5 rounded-full text-base font-bold uppercase tracking-[0.18em] cursor-pointer ${
                isY2K
                  ? "btn-y2k-coral"
                  : "bg-[#1C1917] text-[#FAF8F4] shadow-xl hover:opacity-90"
              }`}
            >
              MULAI FOTO
            </button>
          </div>
        )}

        {step === "select-frame" && (
          <div className="w-full space-y-5 animate-enter">
            <h2 className="text-center text-2xl sm:text-3xl font-semibold">
              Pilih Desain Frame
            </h2>
            {frames.length === 0 ? (
              <div className="text-center p-10 bg-white/80 rounded-3xl border border-[#1C1917]/15 max-w-md mx-auto space-y-2">
                <p className="font-semibold">Belum ada frame custom</p>
                <p className="text-xs opacity-75">
                  Upload frame PNG transparan (4, 6, atau 8 slot) terlebih dahulu di halaman Admin.
                </p>
              </div>
            ) : (
              <div className="flex flex-row gap-4 overflow-x-auto pb-4 px-2 snap-x snap-mandatory [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {frames.map((frame) => {
                  const totalSlots = frame.slots?.length || frame.shots || 4;
                  const poses =
                    frame.fill_mode === "mirror" && totalSlots >= 2
                      ? Math.ceil(totalSlots / 2)
                      : totalSlots;
                  return (
                    <button
                      key={frame.id}
                      type="button"
                      onClick={() => handleChooseFrame(frame)}
                      className={`shrink-0 snap-center w-52 sm:w-56 p-3 rounded-2xl flex flex-col items-center gap-2.5 text-center transition cursor-pointer ${
                        isY2K
                          ? "y2k-card hover:-translate-y-1"
                          : "bg-white border border-[#1C1917]/15 shadow-md hover:shadow-xl"
                      }`}
                    >
                      <div className="w-full aspect-[2/3] bg-[#FAF8F4] rounded-xl overflow-hidden flex items-center justify-center border border-[#1C1917]/10">
                        {frame.overlay_url ? (
                          <img
                            src={frame.overlay_url}
                            alt={frame.name}
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <IconFrame className="w-10 h-10 opacity-40" />
                        )}
                      </div>
                      <div>
                        <p className="text-sm font-semibold truncate">{frame.name}</p>
                        <p className="text-[11px] opacity-75">
                          {totalSlots} Slot • {poses} Pose
                          {frame.fill_mode === "mirror" ? " (Kembar)" : ""}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {step === "capture" && selectedFrame && (
          <div className="w-full grid grid-cols-1 md:grid-cols-[1fr_240px] gap-5 items-center animate-enter">
            <div className="relative w-full max-w-4xl aspect-[3/2] shrink-0 bg-black rounded-3xl overflow-hidden border-2 border-[#141414] shadow-2xl flex items-center justify-center mx-auto">
              {cameraConnected ? (
                <img
                  src={`${BRIDGE_URL}/liveview?t=${liveViewTick}`}
                  alt="DSLR Live View"
                  className="w-full h-full object-contain bg-black"
                />
              ) : (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover scale-x-[-1]"
                />
              )}

              {countdown !== null && (
                <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                  <span className="text-8xl sm:text-9xl font-bold text-white drop-shadow-xl">
                    {countdown}
                  </span>
                </div>
              )}

              {isFlashing && <div className="absolute inset-0 bg-white z-30" />}

              <div className="absolute bottom-4 inset-x-0 flex justify-center">
                <button
                  type="button"
                  disabled={isCapturing}
                  onClick={handleTriggerShot}
                  className={`inline-flex items-center gap-2.5 px-8 py-4 rounded-full text-sm font-bold uppercase tracking-wider shadow-2xl disabled:opacity-50 cursor-pointer ${
                    isY2K ? "btn-y2k-coral" : "bg-white text-[#1C1917]"
                  }`}
                >
                  <IconCamera className="w-5 h-5" />
                  <span>
                    {isCapturing ? "Memotret..." : `Jepret Pose ${activeSlotIdx + 1}/${requiredShots}`}
                  </span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-4 md:grid-cols-2 gap-2.5 max-h-[66dvh] overflow-y-auto">
              {shots.map((url, idx) => (
                <div
                  key={idx}
                  className={`relative aspect-[4/3] rounded-xl overflow-hidden border-2 flex items-center justify-center bg-white/80 ${
                    idx === activeSlotIdx && !url ? "border-[#F4643E]" : "border-[#1C1917]/20"
                  }`}
                >
                  {url ? (
                    <>
                      <img src={url} alt={`Pose ${idx + 1}`} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => {
                          const next = [...shots];
                          next[idx] = null;
                          setShots(next);
                        }}
                        className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/75 text-white text-xs font-bold cursor-pointer"
                        title="Ulangi pose ini"
                      >
                        ×
                      </button>
                    </>
                  ) : (
                    <span className="text-xs font-semibold opacity-50">#{idx + 1}</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {step === "output" && composedPreview && (
          <div className="w-full grid grid-cols-1 md:grid-cols-2 gap-6 items-center max-w-4xl animate-enter">
            <div className="bg-white p-3 rounded-3xl border border-[#1C1917]/15 shadow-xl flex items-center justify-center">
              <img
                src={composedPreview}
                alt="Preview Hasil"
                className="max-h-[64dvh] w-auto object-contain rounded-xl"
              />
            </div>

            <div className="space-y-4">
              <h2 className="text-2xl sm:text-3xl font-semibold">
                Hasil Foto Siap!
              </h2>
              <p className="text-sm opacity-80">
                Pilih apakah mau langsung mencetak 4R atau simpan softcopy saja.
              </p>

              <div className="flex items-center gap-3">
                <span className="text-xs font-semibold uppercase tracking-wider opacity-75">
                  Jumlah Cetak:
                </span>
                {[1, 2, 3].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setPrintCopies(n)}
                    className={`w-10 h-10 rounded-full text-sm font-bold border cursor-pointer ${
                      printCopies === n
                        ? "bg-[#1C1917] text-white border-[#1C1917]"
                        : "bg-white text-[#1C1917] border-[#1C1917]/25"
                    }`}
                  >
                    {n}×
                  </button>
                ))}
              </div>

              <div className="flex flex-col gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => handleFinalizeSession("print_and_softcopy")}
                  className={`w-full py-4 rounded-2xl text-sm font-bold uppercase tracking-wider cursor-pointer ${
                    isY2K ? "btn-y2k-coral" : "bg-[#1C1917] text-white shadow-lg"
                  }`}
                >
                  Cetak {printCopies}× + Simpan Softcopy
                </button>

                <button
                  type="button"
                  onClick={() => handleFinalizeSession("softcopy_only")}
                  className={`w-full py-4 rounded-2xl text-sm font-bold uppercase tracking-wider cursor-pointer ${
                    isY2K ? "btn-y2k-indigo" : "bg-white text-[#1C1917] border border-[#1C1917]/25 shadow"
                  }`}
                >
                  Softcopy Saja (Tanpa Cetak)
                </button>
              </div>

              {statusMsg && <p className="text-xs text-red-600">{statusMsg}</p>}
            </div>
          </div>
        )}

        {step === "processing" && (
          <div className="text-center space-y-4">
            <div className="w-10 h-10 rounded-full border-4 border-[#1C1917]/20 border-t-[#1C1917] animate-spin mx-auto" />
            <p className="text-sm font-semibold">{statusMsg || "Memproses sesi..."}</p>
          </div>
        )}

        {step === "done" && createdSession && (
          <div className="w-full max-w-2xl bg-white p-6 sm:p-8 rounded-3xl border border-[#1C1917]/15 shadow-2xl grid grid-cols-1 sm:grid-cols-2 gap-6 items-center text-center animate-enter">
            <div className="space-y-3">
              <span className="inline-block px-3.5 py-1 rounded-full bg-[#1C1917] text-white text-xs font-bold tracking-widest">
                {createdSession.session_code}
              </span>
              {qrUrl && (
                <img
                  src={qrUrl}
                  alt="QR Download Sesi"
                  className="w-52 h-52 mx-auto rounded-2xl border border-[#1C1917]/15 p-2 bg-white"
                />
              )}
              <p className="text-xs opacity-75">
                Scan QR untuk langsung mengunduh foto dengan frame HD &amp; foto satuan sesi ini.
              </p>
            </div>

            <div className="space-y-3">
              <img
                src={createdSession.preview_url}
                alt="Hasil Akhir"
                className="max-h-56 mx-auto rounded-xl border border-[#1C1917]/10"
              />
              {bridgeOnline && (
                <button
                  type="button"
                  onClick={handleReprint}
                  className="w-full py-3 rounded-xl border border-[#1C1917]/25 text-xs font-bold uppercase tracking-wider hover:bg-[#1C1917]/5 cursor-pointer"
                >
                  Cetak Ulang (1×)
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setStep("idle");
                  setSelectedFrame(null);
                  setShots([]);
                  setCreatedSession(null);
                }}
                className={`w-full py-3.5 rounded-xl text-xs font-bold uppercase tracking-wider cursor-pointer ${
                  isY2K ? "btn-y2k-coral" : "bg-[#1C1917] text-white"
                }`}
              >
                Sesi Baru
              </button>
            </div>
          </div>
        )}
      </section>

      <div className="h-2 shrink-0" aria-hidden="true" />
    </main>
  );
}

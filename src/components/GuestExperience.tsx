"use client";

import React, { useEffect, useState, useRef } from "react";
import {
  collection,
  query,
  where,
  onSnapshot,
  addDoc,
  deleteDoc,
  doc,
} from "firebase/firestore";
import { db, EventData, FrameTemplate, MemoryItem } from "@/lib/firebase";
import PhotoboothStudio from "./PhotoboothStudio";
import MomentCamera from "./MomentCamera";
import {
  IconCamera,
  IconFrame,
  IconMic,
  IconPlay,
  IconArrowLeft,
  IconArrowRight,
} from "./LuxuryIcons";

interface Props {
  event: EventData;
  customFrames: FrameTemplate[];
}

interface WallAlbumCard {
  groupKey: string;
  memory_type: "frame" | "moment";
  guest_name: string;
  wish_note?: string;
  audio_url: string | null;
  items: MemoryItem[];
  created_at: number;
  isMine: boolean;
}

const MAX_FRAME_SESSIONS = 1;
const MAX_MOMENT_SESSIONS = 5;

// Kemiringan tipis rapi seperti klaster polaroid yang tertata estetis
const CLUSTER_TILTS = [
  "-rotate-[2.5deg] -translate-y-1",
  "rotate-[2deg] translate-y-1",
  "-rotate-[1.5deg] translate-x-0.5",
  "rotate-[2.8deg] -translate-y-0.5",
  "-rotate-[2deg] translate-y-1.5",
  "rotate-[1.4deg] -translate-x-0.5",
  "-rotate-[2.2deg] translate-y-0.5",
  "rotate-[2.4deg] -translate-y-1",
];

export default function GuestExperience({ event, customFrames }: Props) {
  const [view, setView] = useState<"home" | "frame-booth" | "moment-cam" | "voice" | "result">("home");
  const [activeMode, setActiveMode] = useState<"frame" | "moment">("frame");
  const [isInAppBrowser, setIsInAppBrowser] = useState(false);

  const [pendingPhotos, setPendingPhotos] = useState<string[]>([]);
  const [guestName, setGuestName] = useState("");
  const [guestToken, setGuestToken] = useState("");
  const [wishNote, setWishNote] = useState("");
  const [audioDataUrl, setAudioDataUrl] = useState<string>("");
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);

  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string>("");
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [ownedIds, setOwnedIds] = useState<string[]>([]);
  const [selectedAlbumKey, setSelectedAlbumKey] = useState<string | null>(null);
  const [activeSlideIdx, setActiveSlideIdx] = useState<number>(0);
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const [autoDarkBg, setAutoDarkBg] = useState<boolean>(event.bg_tone === "dark");

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<NodeJS.Timeout | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!event.bg_photo_url) {
      setAutoDarkBg(false);
      return;
    }
    if (event.bg_tone) {
      setAutoDarkBg(event.bg_tone === "dark");
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = 24;
        c.height = 24;
        const ctx = c.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, 24, 24);
        const data = ctx.getImageData(0, 0, 24, 24).data;
        let lum = 0;
        for (let i = 0; i < data.length; i += 4) {
          lum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        }
        const avg = lum / (data.length / 4);
        setAutoDarkBg(avg < 138);
      } catch {
        setAutoDarkBg(event.bg_tone === "dark");
      }
    };
    img.src = event.bg_photo_url;
  }, [event.bg_photo_url, event.bg_tone]);

  useEffect(() => {
    const ua = navigator.userAgent || "";
    if (/Instagram|FBAN|FBAV|WhatsApp|BytedanceWebview|TikTok/i.test(ua)) {
      setIsInAppBrowser(true);
    }

    try {
      const saved = JSON.parse(localStorage.getItem(`owned_${event.id}`) || "[]");
      setOwnedIds(Array.isArray(saved) ? saved : []);
      const savedName = localStorage.getItem("kisah_guest_name") || "";
      if (savedName) setGuestName(savedName);

      let token = localStorage.getItem("kisah_guest_token") || "";
      if (!token) {
        token = `guest_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        localStorage.setItem("kisah_guest_token", token);
      }
      setGuestToken(token);
    } catch {
      setOwnedIds([]);
    }

    const q = query(
      collection(db, "memories"),
      where("event_id", "==", event.id),
      where("is_visible", "==", true)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const items: MemoryItem[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<MemoryItem, "id">),
      }));
      items.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
      setMemories(items);
    });

    return () => unsubscribe();
  }, [event.id]);

  const activeOwnedMemories = memories.filter(
    (m) => ownedIds.includes(m.id) || (guestToken && m.guest_token === guestToken)
  );
  const usedFrameCount = activeOwnedMemories.filter(
    (m) => m.memory_type === "frame"
  ).length;
  const usedMomentCount = activeOwnedMemories.filter(
    (m) => m.memory_type === "moment"
  ).length;

  const remainingMomentQuota = Math.max(0, MAX_MOMENT_SESSIONS - usedMomentCount);
  const isFrameLimitReached = usedFrameCount >= MAX_FRAME_SESSIONS;
  const isMomentLimitReached = remainingMomentQuota === 0;

  // Susun klaster kolase: foto milik sendiri ditempatkan di tengah-depan klaster
  const groupedCards: WallAlbumCard[] = React.useMemo(() => {
    const mineCards: WallAlbumCard[] = [];
    const otherCards: WallAlbumCard[] = [];
    const momentGroups = new Map<string, WallAlbumCard>();

    for (const item of memories) {
      const isMine =
        ownedIds.includes(item.id) || Boolean(guestToken && item.guest_token === guestToken);

      if (item.memory_type === "moment") {
        const ownerKey = item.guest_token
          ? `moment_${item.guest_token}`
          : `moment_${item.guest_name.trim().toLowerCase()}`;

        const existing = momentGroups.get(ownerKey);
        if (existing) {
          existing.items.push(item);
          if (!existing.wish_note && item.wish_note) existing.wish_note = item.wish_note;
          if (!existing.audio_url && item.audio_url) existing.audio_url = item.audio_url;
          if (item.created_at > existing.created_at) existing.created_at = item.created_at;
          if (isMine) existing.isMine = true;
        } else {
          const card: WallAlbumCard = {
            groupKey: ownerKey,
            memory_type: "moment",
            guest_name: item.guest_name,
            wish_note: item.wish_note,
            audio_url: item.audio_url,
            items: [item],
            created_at: item.created_at,
            isMine,
          };
          momentGroups.set(ownerKey, card);
        }
      } else {
        const card: WallAlbumCard = {
          groupKey: `frame_${item.id}`,
          memory_type: "frame",
          guest_name: item.guest_name,
          wish_note: item.wish_note,
          audio_url: item.audio_url,
          items: [item],
          created_at: item.created_at,
          isMine,
        };
        if (isMine) mineCards.push(card);
        else otherCards.push(card);
      }
    }

    for (const card of momentGroups.values()) {
      if (card.isMine) mineCards.push(card);
      else otherCards.push(card);
    }

    mineCards.sort((a, b) => b.created_at - a.created_at);
    otherCards.sort((a, b) => b.created_at - a.created_at);

    // Sisipkan kartu milik sendiri tepat di tengah klaster agar tampil paling depan & menonjol
    const half = Math.floor(otherCards.length / 2);
    return [
      ...otherCards.slice(0, half),
      ...mineCards,
      ...otherCards.slice(half),
    ];
  }, [memories, ownedIds, guestToken]);

  const selectedAlbum =
    groupedCards.find((c) => c.groupKey === selectedAlbumKey) || null;

  const hasBgPhoto = Boolean(event.bg_photo_url);
  const isDarkBg = hasBgPhoto && autoDarkBg;

  const toggleAudioPreview = (card: WallAlbumCard, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!card.audio_url) return;

    if (playingAudioId === card.groupKey && audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      setPlayingAudioId(null);
      return;
    }

    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
    }

    const audio = new Audio(card.audio_url);
    audioPlayerRef.current = audio;
    setPlayingAudioId(card.groupKey);
    audio.play().catch(() => setPlayingAudioId(null));
    audio.onended = () => setPlayingAudioId(null);
  };

  const handleOpenFrameBooth = () => {
    if (isFrameLimitReached) {
      alert("Kuota Photobooth Frame (1x) Anda untuk acara ini sudah terpakai.");
      return;
    }
    setActiveMode("frame");
    setWishNote("");
    setAudioDataUrl("");
    setView("frame-booth");
  };

  const handleOpenMomentCam = () => {
    if (isMomentLimitReached) {
      alert("Kuota Share Moment (5 foto) Anda untuk acara ini sudah terpakai.");
      return;
    }
    setActiveMode("moment");
    setWishNote("");
    setAudioDataUrl("");
    setView("moment-cam");
  };

  const handleFrameCompleted = (dataUrl: string) => {
    setPendingPhotos([dataUrl]);
    setView("voice");
  };

  const handleMomentCompleted = (dataUrls: string[]) => {
    setPendingPhotos(dataUrls);
    setView("voice");
  };

  const blobToDataUrl = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "audio/mp4";

      const recorder = new MediaRecorder(stream, {
        mimeType,
        audioBitsPerSecond: 24000,
      });
      audioChunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        const dataUrl = await blobToDataUrl(blob);
        setAudioDataUrl(dataUrl);
        stream.getTracks().forEach((t) => t.stop());
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordSeconds(0);

      recordTimerRef.current = setInterval(() => {
        setRecordSeconds((s) => {
          if (s >= 14) {
            stopRecording();
            return 15;
          }
          return s + 1;
        });
      }, 1000);
    } catch (err: unknown) {
      alert("Izin mikrofon ditolak: " + (err instanceof Error ? err.message : ""));
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
    if (recordTimerRef.current) clearInterval(recordTimerRef.current);
  };

  const compressPhotoForFirestore = (dataUrl: string): Promise<string> =>
    new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const maxW = 720;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.72));
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });

  const handlePublishMemory = async () => {
    if (activeMode === "frame" && isFrameLimitReached) return;
    if (activeMode === "moment" && isMomentLimitReached) return;

    if (!guestName.trim()) {
      alert("Tulis nama Anda terlebih dahulu.");
      return;
    }

    setIsUploading(true);
    setUploadError("");

    try {
      const newIds: string[] = [];
      const baseTime = Date.now();

      for (let i = 0; i < pendingPhotos.length; i++) {
        const optimizedPhoto = await compressPhotoForFirestore(pendingPhotos[i]);
        const attachAudio = i === 0 ? audioDataUrl || null : null;
        const totalBytes = optimizedPhoto.length + (attachAudio ? attachAudio.length : 0);

        if (totalBytes > 950000) {
          throw new Error("Ukuran file terlalu besar. Hapus suara atau ulangi foto.");
        }

        const docRef = await addDoc(collection(db, "memories"), {
          event_id: event.id,
          guest_name: guestName.trim(),
          guest_token: guestToken || null,
          wish_note: wishNote.trim() || null,
          photo_url: optimizedPhoto,
          audio_url: attachAudio,
          memory_type: activeMode,
          is_visible: true,
          created_at: baseTime + i,
        });
        newIds.push(docRef.id);
      }

      localStorage.setItem("kisah_guest_name", guestName.trim());
      const updatedOwned = [...ownedIds, ...newIds];
      setOwnedIds(updatedOwned);
      localStorage.setItem(`owned_${event.id}`, JSON.stringify(updatedOwned));

      setView("result");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Gagal menyimpan.";
      setUploadError(msg);
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteSingleItem = async (id: string) => {
    if (!confirm("Hapus foto ini?")) return;
    await deleteDoc(doc(db, "memories", id));
    const updated = ownedIds.filter((x) => x !== id);
    setOwnedIds(updated);
    localStorage.setItem(`owned_${event.id}`, JSON.stringify(updated));
    setActiveSlideIdx(0);
  };

  const downloadToDevice = (url: string, name = guestName) => {
    const link = document.createElement("a");
    link.href = url;
    link.download = `${event.slug}-${name || "keepsake"}.jpg`;
    link.click();
  };

  const shareToSocial = async (url: string) => {
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      const file = new File([blob], `${event.slug}-keepsake.jpg`, { type: "image/jpeg" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: event.couple_name,
        });
      } else {
        downloadToDevice(url);
      }
    } catch {
      downloadToDevice(url);
    }
  };

  // Penyesuaian ukuran otomatis agar seluruh klaster muat dalam 1 layar tanpa scroll
  const getClusterPhotoSizing = (total: number) => {
    if (total <= 4) {
      return {
        containerMaxW: "max-w-xl",
        photoMaxH: "max-h-[26vh] sm:max-h-[30vh]",
        overlap: "-m-2 sm:-m-3",
      };
    }
    if (total <= 9) {
      return {
        containerMaxW: "max-w-2xl",
        photoMaxH: "max-h-[20vh] sm:max-h-[23vh]",
        overlap: "-m-2 sm:-m-2.5",
      };
    }
    if (total <= 16) {
      return {
        containerMaxW: "max-w-3xl",
        photoMaxH: "max-h-[15.5vh] sm:max-h-[18vh]",
        overlap: "-m-1.5 sm:-m-2",
      };
    }
    if (total <= 28) {
      return {
        containerMaxW: "max-w-4xl",
        photoMaxH: "max-h-[12.5vh] sm:max-h-[14.5vh]",
        overlap: "-m-1.5",
      };
    }
    return {
      containerMaxW: "max-w-5xl",
      photoMaxH: "max-h-[10vh] sm:max-h-[11.5vh]",
      overlap: "-m-1",
    };
  };

  const isWallHome = view === "home";

  return (
    <div
      className={`relative paper-grain ${
        isWallHome ? "h-screen w-screen overflow-hidden" : "min-h-screen"
      }`}
    >
      {hasBgPhoto && event.bg_photo_url && (
        <div className="fixed inset-0 z-0 pointer-events-none">
          <img
            src={event.bg_photo_url}
            alt={event.couple_name}
            className="w-full h-full object-cover"
          />
          <div
            className={`absolute inset-0 transition-colors duration-700 ${
              isDarkBg
                ? "bg-black/48 backdrop-blur-[1.5px]"
                : "bg-[#F9F7F3]/74 backdrop-blur-[1.5px]"
            }`}
          />
        </div>
      )}

      <main
        className={`relative z-10 flex flex-col justify-between px-3 sm:px-8 pt-5 max-w-6xl mx-auto ${
          isWallHome ? "h-screen pb-24 overflow-hidden" : "min-h-screen pb-12"
        } ${isDarkBg ? "text-[#FAF8F4]" : "text-[#1C1917]"}`}
      >
        {isInAppBrowser && (
          <div className="mb-2 px-4 py-2 rounded-2xl bg-[#1C1917] text-[#FAF8F4] text-[11px] text-center max-w-md mx-auto shadow-lg shrink-0">
            Ketuk ikon titik tiga di pojok kanan atas lalu pilih{" "}
            <span className="underline">Buka di Browser</span> agar kamera aktif.
          </div>
        )}

        {/* Header Ringkas */}
        <header className="text-center space-y-0.5 shrink-0">
          <p
            className={`text-[9px] sm:text-[11px] tracking-[0.28em] uppercase ${
              isDarkBg
                ? "text-white/80 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]"
                : "text-[#786D5F] drop-shadow-[0_1px_2px_rgba(255,255,255,0.9)]"
            }`}
          >
            {event.event_date} — {event.venue}
          </p>
          <h1
            onClick={() => setView("home")}
            className={`text-2xl sm:text-4xl font-semibold tracking-tight cursor-pointer hover:opacity-80 transition ${
              isDarkBg
                ? "text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.75)]"
                : "text-[#1C1917] drop-shadow-[0_1px_6px_rgba(255,255,255,0.95)]"
            }`}
          >
            {event.couple_name}
          </h1>
          <div
            className={`w-10 h-px mx-auto mt-1.5 ${
              isDarkBg ? "bg-white/35" : "bg-[#B59A72]/60"
            }`}
          />
        </header>

        <div
          className={`flex-1 flex items-center justify-center w-full ${
            isWallHome ? "overflow-hidden py-2" : "my-auto py-5"
          }`}
        >
          {view === "home" && (
            <section className="animate-enter w-full h-full flex items-center justify-center">
              {groupedCards.length === 0 ? (
                <div
                  className={`text-center py-12 px-6 max-w-sm mx-auto space-y-2 backdrop-blur-md rounded-[28px] border ${
                    isDarkBg
                      ? "bg-black/35 border-white/25 text-white"
                      : "bg-white/80 border-[#C6B18E]/40 text-[#1C1917]"
                  }`}
                >
                  <p className="text-base font-medium">Dinding Kenangan Masih Kosong</p>
                  <p className="text-xs opacity-75">
                    Ketuk ikon kamera di bawah untuk mulai mengabadikan momen.
                  </p>
                </div>
              ) : (
                /* KLASTER KOLASE TUMPUK RAPI TERPUSAT TANPA SCROLL */
                (() => {
                  const sizing = getClusterPhotoSizing(groupedCards.length);
                  return (
                    <div
                      className={`flex flex-wrap justify-center items-center content-center ${sizing.containerMaxW} mx-auto p-3`}
                    >
                      {groupedCards.map((card, idx) => {
                        const coverItem = card.items[0];
                        const isPlaying = playingAudioId === card.groupKey;
                        const tilt = card.isMine
                          ? "rotate-0 scale-[1.06]"
                          : CLUSTER_TILTS[idx % CLUSTER_TILTS.length];
                        const isMoment = card.memory_type === "moment";
                        const isAlbum = isMoment && card.items.length > 1;

                        return (
                          <article
                            key={card.groupKey}
                            style={{
                              animationDelay: `${Math.min(idx * 35, 300)}ms`,
                              zIndex: card.isMine ? 30 : 10 + (idx % 10),
                            }}
                            onClick={() => {
                              setActiveSlideIdx(0);
                              setSelectedAlbumKey(card.groupKey);
                            }}
                            className={`animate-enter group relative ${sizing.overlap} cursor-pointer transition-all duration-500 hover:z-40 hover:rotate-0 hover:scale-110 ${tilt}`}
                          >
                            {isAlbum && card.items[1] && (
                              <img
                                src={card.items[1].photo_url}
                                alt=""
                                className={`absolute inset-0 ${sizing.photoMaxH} w-auto object-contain rounded-none translate-x-1.5 -translate-y-1.5 rotate-3 shadow-md pointer-events-none opacity-90`}
                              />
                            )}

                            <div className="relative overflow-hidden rounded-none shadow-[0_10px_25px_rgba(0,0,0,0.32)] group-hover:shadow-[0_20px_45px_rgba(0,0,0,0.5)] transition-shadow duration-500">
                              <img
                                src={coverItem.photo_url}
                                alt={card.guest_name}
                                className={`${sizing.photoMaxH} w-auto object-contain block rounded-none`}
                              />

                              <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/80 via-black/30 to-transparent pointer-events-none" />

                              <div className="absolute top-1 left-1 right-1 flex justify-between items-start gap-1">
                                {card.isMine ? (
                                  <span className="px-2 py-0.5 rounded-full bg-[#1C1917]/90 text-[#FAF8F4] text-[7px] tracking-widest uppercase shadow">
                                    Milikku
                                  </span>
                                ) : (
                                  <span />
                                )}

                                {isMoment && card.items.length > 1 && (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#1C1917]/85 text-[#FAF8F4] text-[7px] tracking-wider shadow">
                                    <IconCamera className="w-2 h-2" />
                                    <span>{card.items.length}</span>
                                  </span>
                                )}
                              </div>

                              <div className="absolute bottom-1 left-1.5 right-1.5 flex items-end justify-between gap-1">
                                <p className="text-[9px] font-semibold text-white truncate drop-shadow">
                                  {card.guest_name}
                                </p>

                                {card.audio_url && (
                                  <button
                                    type="button"
                                    onClick={(e) => toggleAudioPreview(card, e)}
                                    aria-label="Putar suara"
                                    className={`shrink-0 flex items-center justify-center w-4 h-4 rounded-full shadow transition ${
                                      isPlaying
                                        ? "bg-[#7F2933] text-white"
                                        : "bg-white/95 text-[#1C1917]"
                                    }`}
                                  >
                                    <IconPlay className="w-2 h-2" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  );
                })()
              )}
            </section>
          )}

          {view === "frame-booth" && (
            <div className="max-w-xl w-full mx-auto">
              <PhotoboothStudio
                coupleName={event.couple_name}
                eventDate={event.event_date}
                venue={event.venue}
                customFrames={customFrames}
                onComplete={handleFrameCompleted}
                onCancel={() => setView("home")}
              />
            </div>
          )}

          {view === "moment-cam" && (
            <div className="max-w-md w-full mx-auto">
              <MomentCamera
                maxAllowed={remainingMomentQuota}
                onComplete={handleMomentCompleted}
                onCancel={() => setView("home")}
              />
            </div>
          )}

          {view === "voice" && (
            <section className="space-y-5 animate-enter max-w-md w-full mx-auto bg-[#FAF8F4]/95 backdrop-blur-xl text-[#1C1917] p-6 sm:p-7 rounded-[28px] border border-[#C6B18E]/45 shadow-2xl">
              <div className="text-center space-y-0.5">
                <p className="text-[10px] uppercase tracking-[0.25em] text-[#8C7A63]">
                  {activeMode === "frame"
                    ? "Photobooth Edition"
                    : `Share Moment (${pendingPhotos.length} Foto)`}
                </p>
                <h2 className="text-xl font-semibold">Tanda Tangan Tamu</h2>
              </div>

              <div className="flex justify-center gap-2.5 overflow-x-auto py-1">
                {pendingPhotos.map((url, i) => (
                  <img
                    key={i}
                    src={url}
                    alt={`Preview ${i + 1}`}
                    className="max-h-52 shrink-0 rounded-none shadow-md"
                  />
                ))}
              </div>

              <div className="space-y-4">
                <div className="bg-white/80 px-4 py-3 rounded-2xl border border-[#C6B18E]/30">
                  <label className="block text-[10px] uppercase tracking-[0.2em] text-[#8C7A63] mb-1">
                    Nama Pengirim *
                  </label>
                  <input
                    type="text"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="Nadya & Keluarga"
                    className="w-full bg-transparent text-sm focus:outline-none"
                  />
                </div>

                <div className="bg-white/80 px-4 py-3 rounded-2xl border border-[#C6B18E]/30">
                  <label className="block text-[10px] uppercase tracking-[0.2em] text-[#8C7A63] mb-1">
                    Catatan Singkat (Opsional)
                  </label>
                  <input
                    type="text"
                    maxLength={90}
                    value={wishNote}
                    onChange={(e) => setWishNote(e.target.value)}
                    placeholder="Bahagia selalu untuk kalian"
                    className="w-full bg-transparent text-sm focus:outline-none"
                  />
                </div>

                <div className="p-4 bg-white/85 rounded-2xl border border-[#C6B18E]/35 text-center space-y-2.5">
                  <p className="text-[10px] uppercase tracking-[0.2em] text-[#8C7A63]">
                    Pesan Suara (Opsional • Maks 15d)
                  </p>

                  {!isRecording && !audioDataUrl && (
                    <button
                      type="button"
                      onClick={startRecording}
                      className="inline-flex items-center gap-2 px-5 py-2 border border-[#1C1917] rounded-full text-xs hover:bg-[#1C1917] hover:text-white transition"
                    >
                      <IconMic className="w-3.5 h-3.5" />
                      <span>Rekam Ucapan Suara</span>
                    </button>
                  )}

                  {isRecording && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-center gap-1 h-5">
                        {[0, 0.2, 0.4, 0.1, 0.3, 0.5].map((d, idx) => (
                          <span
                            key={idx}
                            style={{ animationDelay: `${d}s` }}
                            className="w-1 h-4 bg-[#7F2933] rounded-full eq-bar"
                          />
                        ))}
                      </div>
                      <p className="text-xs text-[#7F2933]">
                        00:{recordSeconds.toString().padStart(2, "0")} / 00:15
                      </p>
                      <button
                        type="button"
                        onClick={stopRecording}
                        className="px-5 py-1.5 bg-[#7F2933] text-white rounded-full text-xs"
                      >
                        Selesai Merekam
                      </button>
                    </div>
                  )}

                  {audioDataUrl && !isRecording && (
                    <div className="space-y-1.5">
                      <audio src={audioDataUrl} controls className="w-full h-8 rounded-full" />
                      <button
                        type="button"
                        onClick={() => setAudioDataUrl("")}
                        className="text-[11px] underline text-[#8C7A63]"
                      >
                        Rekam Ulang
                      </button>
                    </div>
                  )}
                </div>

                {uploadError && (
                  <p className="text-xs text-[#7F2933] text-center">{uploadError}</p>
                )}

                <div className="flex gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      setView(activeMode === "frame" ? "frame-booth" : "moment-cam")
                    }
                    className="w-1/3 py-3 border border-[#1C1917]/20 text-xs rounded-full"
                  >
                    Ulang
                  </button>
                  <button
                    type="button"
                    disabled={isUploading}
                    onClick={handlePublishMemory}
                    className="w-2/3 py-3 bg-[#1C1917] text-[#FAF8F4] text-xs font-medium rounded-full shadow-sm disabled:opacity-50"
                  >
                    {isUploading ? "Menyimpan..." : "Tempel ke Dinding"}
                  </button>
                </div>
              </div>
            </section>
          )}

          {view === "result" && (
            <section className="text-center space-y-5 animate-enter max-w-md w-full mx-auto bg-[#FAF8F4]/95 backdrop-blur-xl text-[#1C1917] p-6 sm:p-7 rounded-[28px] border border-[#C6B18E]/45 shadow-2xl">
              <div className="space-y-1">
                <p className="text-[10px] uppercase tracking-[0.25em] text-[#8C7A63]">
                  Tersimpan di Dinding Kenangan
                </p>
                <h2 className="text-2xl font-semibold">Terima Kasih, {guestName}</h2>
                <p className="text-xs text-[#786D5F]">
                  Frame: {usedFrameCount}/{MAX_FRAME_SESSIONS} • Share Moment:{" "}
                  {usedMomentCount}/{MAX_MOMENT_SESSIONS}
                </p>
              </div>

              <div className="flex justify-center gap-2.5 overflow-x-auto py-1">
                {pendingPhotos.map((url, idx) => (
                  <img
                    key={idx}
                    src={url}
                    alt={`Hasil ${idx + 1}`}
                    className="max-h-72 shrink-0 rounded-none shadow-lg"
                  />
                ))}
              </div>

              <div className="flex flex-col gap-2.5 max-w-xs mx-auto">
                {pendingPhotos[0] && (
                  <>
                    <button
                      type="button"
                      onClick={() => downloadToDevice(pendingPhotos[0])}
                      className="w-full py-3.5 bg-[#1C1917] text-[#FAF8F4] text-xs font-medium rounded-full"
                    >
                      Simpan ke Galeri
                    </button>
                    <button
                      type="button"
                      onClick={() => shareToSocial(pendingPhotos[0])}
                      className="w-full py-3 bg-white border border-[#1C1917]/20 text-xs rounded-full"
                    >
                      Bagikan Foto
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setView("home")}
                  className="inline-flex items-center justify-center gap-1.5 text-xs text-[#786D5F] pt-2 underline"
                >
                  <IconArrowLeft className="w-3 h-3" />
                  <span>Kembali ke Dinding Kenangan</span>
                </button>
              </div>
            </section>
          )}
        </div>

        {/* FLOATING ICON DOCK BERANIMASI MENGAMBANG DI BAWAH TENGAH */}
        {view === "home" && (
          <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 select-none">
            <div
              className={`flex items-center gap-3 px-3.5 py-2 rounded-full shadow-[0_20px_50px_rgba(0,0,0,0.32)] backdrop-blur-xl border ${
                isDarkBg
                  ? "bg-black/70 border-white/30"
                  : "bg-[#FAF8F4]/95 border-[#C6B18E]/70"
              }`}
            >
              <button
                type="button"
                onClick={handleOpenFrameBooth}
                aria-label="Photobooth Frame"
                className={`group relative flex items-center gap-2.5 pl-2 pr-4 py-1.5 rounded-full transition-all duration-300 cursor-pointer active:scale-95 hover:-translate-y-0.5 ${
                  isFrameLimitReached
                    ? "opacity-50"
                    : isDarkBg
                    ? "bg-white text-[#1C1917] shadow-md"
                    : "bg-[#1C1917] text-[#FAF8F4] shadow-md"
                }`}
              >
                <span
                  className={`relative w-9 h-9 rounded-full flex items-center justify-center transition-transform duration-300 group-hover:rotate-6 group-hover:scale-110 ${
                    isDarkBg ? "bg-[#1C1917] text-white" : "bg-[#C6B18E] text-[#1C1917]"
                  }`}
                >
                  {!isFrameLimitReached && (
                    <span className="absolute inset-0 rounded-full bg-[#C6B18E]/40 animate-ping pointer-events-none" />
                  )}
                  <IconFrame className="w-4 h-4 relative z-10" />
                </span>
                <div className="text-left leading-tight">
                  <p className="text-[11px] font-semibold">Frame</p>
                  <p className="text-[9px] opacity-75">
                    {usedFrameCount}/{MAX_FRAME_SESSIONS}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={handleOpenMomentCam}
                aria-label="Share Moment"
                className={`group relative flex items-center gap-2.5 pl-2 pr-4 py-1.5 rounded-full transition-all duration-300 cursor-pointer active:scale-95 hover:-translate-y-0.5 ${
                  isMomentLimitReached
                    ? "opacity-50"
                    : isDarkBg
                    ? "bg-white/15 text-white border border-white/25 hover:bg-white/25"
                    : "bg-white text-[#1C1917] border border-[#C6B18E]/60 hover:bg-black/5"
                }`}
              >
                <span
                  className={`relative w-9 h-9 rounded-full flex items-center justify-center transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110 ${
                    isDarkBg
                      ? "bg-white/20 text-white"
                      : "bg-[#1C1917]/10 text-[#1C1917]"
                  }`}
                >
                  <IconCamera className="w-4 h-4 relative z-10" />
                </span>
                <div className="text-left leading-tight">
                  <p className="text-[11px] font-semibold">Moment</p>
                  <p className="text-[9px] opacity-75">
                    {usedMomentCount}/{MAX_MOMENT_SESSIONS}
                  </p>
                </div>
              </button>
            </div>
          </div>
        )}

        {/* Modal Galeri Album */}
        {selectedAlbum && selectedAlbum.items.length > 0 && (
          <div
            onClick={() => setSelectedAlbumKey(null)}
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-enter"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-[#FAF8F4] text-[#1C1917] max-w-md w-full p-6 rounded-[28px] space-y-4 shadow-2xl border border-[#C6B18E]/50 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex justify-between items-center border-b border-[#1C1917]/10 pb-3">
                <div>
                  <p className="text-base font-semibold">{selectedAlbum.guest_name}</p>
                  <p className="text-[10px] uppercase tracking-[0.2em] text-[#8C7A63]">
                    {selectedAlbum.memory_type === "moment"
                      ? `Galeri Share Moment (${selectedAlbum.items.length} Foto)`
                      : "Photobooth Frame"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedAlbumKey(null)}
                  className="px-4 py-1.5 border border-[#1C1917]/20 text-xs rounded-full hover:bg-black/5 transition"
                >
                  Tutup
                </button>
              </div>

              {(() => {
                const safeIdx = Math.min(activeSlideIdx, selectedAlbum.items.length - 1);
                const activeItem = selectedAlbum.items[safeIdx];

                return (
                  <div className="space-y-3.5">
                    <div className="relative rounded-none flex items-center justify-center">
                      <img
                        src={activeItem.photo_url}
                        alt={selectedAlbum.guest_name}
                        className="w-full max-h-[48vh] object-contain rounded-none shadow-md"
                      />

                      {selectedAlbum.items.length > 1 && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setActiveSlideIdx(
                                (safeIdx - 1 + selectedAlbum.items.length) %
                                  selectedAlbum.items.length
                              )
                            }
                            aria-label="Foto sebelumnya"
                            className="absolute left-3 w-8 h-8 rounded-full bg-[#1C1917]/75 text-white flex items-center justify-center"
                          >
                            <IconArrowLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setActiveSlideIdx((safeIdx + 1) % selectedAlbum.items.length)
                            }
                            aria-label="Foto berikutnya"
                            className="absolute right-3 w-8 h-8 rounded-full bg-[#1C1917]/75 text-white flex items-center justify-center"
                          >
                            <IconArrowRight className="w-3.5 h-3.5" />
                          </button>
                          <span className="absolute bottom-3 right-3 px-3 py-0.5 rounded-full bg-[#1C1917]/75 text-white text-[10px] tracking-widest">
                            {safeIdx + 1} / {selectedAlbum.items.length}
                          </span>
                        </>
                      )}
                    </div>

                    {selectedAlbum.items.length > 1 && (
                      <div className="flex gap-2 overflow-x-auto pb-1 justify-center">
                        {selectedAlbum.items.map((it, idx) => (
                          <button
                            key={it.id}
                            type="button"
                            onClick={() => setActiveSlideIdx(idx)}
                            className={`shrink-0 w-14 aspect-[3/4] rounded-none transition ${
                              idx === safeIdx
                                ? "ring-2 ring-[#1C1917] scale-105"
                                : "opacity-55"
                            }`}
                          >
                            <img
                              src={it.photo_url}
                              alt={`Thumb ${idx + 1}`}
                              className="w-full h-full object-cover rounded-none"
                            />
                          </button>
                        ))}
                      </div>
                    )}

                    {selectedAlbum.wish_note && (
                      <p className="text-xs text-center text-[#443D36] bg-white/80 py-2.5 px-4 rounded-2xl border border-[#C6B18E]/25">
                        “{selectedAlbum.wish_note}”
                      </p>
                    )}

                    {selectedAlbum.audio_url && (
                      <audio
                        src={selectedAlbum.audio_url}
                        controls
                        className="w-full h-9 rounded-full"
                      />
                    )}

                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          downloadToDevice(
                            activeItem.photo_url,
                            `${selectedAlbum.guest_name}-${safeIdx + 1}`
                          )
                        }
                        className="flex-1 py-2.5 bg-[#1C1917] text-[#FAF8F4] text-xs rounded-full"
                      >
                        Unduh Foto Ini
                      </button>
                      {selectedAlbum.isMine && (
                        <button
                          type="button"
                          onClick={() => handleDeleteSingleItem(activeItem.id)}
                          className="px-4 py-2.5 bg-[#7F2933] text-white text-xs rounded-full"
                        >
                          Hapus
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

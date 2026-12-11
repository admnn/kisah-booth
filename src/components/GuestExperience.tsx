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
  getDocs,
  limit,
} from "firebase/firestore";
import { ref as storageRef, uploadString, getDownloadURL } from "firebase/storage";
import { db, EventData, FrameTemplate, MemoryItem, storage } from "@/lib/firebase";
import { KisahSpaRouter } from "@/lib/spaRouter";
import { getGridPreviewUrl, getModalPreviewUrl, getHdDownloadUrl } from "@/lib/imagePreview";
import { CircularProgressLoader } from "@/components/CircularProgressLoader";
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

const MAX_FRAME_SESSIONS = 5;
const MAX_MOMENT_SESSIONS = 5;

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

export default function GuestExperience({
  event,
  customFrames,
  initialEntry,
}: Props & { initialEntry?: "booth" | "moment" | "wall" }) {
  type GuestTabView = "welcome" | "home" | "identity" | "frame-booth" | "moment-cam" | "voice" | "printing" | "result" | "gallery";
  const initialLandingTab: GuestTabView =
    initialEntry === "booth" || initialEntry === "moment"
      ? "identity"
      : initialEntry === "wall" || event.event_package === "monitoring_live"
      ? "home"
      : "welcome";
  const guestRouter = React.useMemo(
    () => new KisahSpaRouter<GuestTabView>(initialLandingTab, `kisah_guest_${event.id}`),
    [event.id, initialLandingTab]
  );
  const [view, setViewState] = useState<GuestTabView>(initialLandingTab);
  const [canGuestGoBack, setCanGuestGoBack] = useState(false);

  const setView = React.useCallback(
    (next: GuestTabView) => {
      guestRouter.navigate(next);
    },
    [guestRouter]
  );

  useEffect(() => {
    guestRouter.mount();
    setViewState(guestRouter.getTab());
    setCanGuestGoBack(guestRouter.canGoBack());
    const unsub = guestRouter.subscribe((tab, depth) => {
      setViewState(tab);
      setCanGuestGoBack(depth > 1);
    });
    return () => {
      unsub();
      guestRouter.unmount();
    };
  }, [guestRouter]);

  // Auto-clean file jika acara sudah melewati masa berlaku (expires_at)
  useEffect(() => {
    if (!event.expires_at || Date.now() <= event.expires_at) return;
    const qExp = query(collection(db, "memories"), where("event_id", "==", event.id));
    getDocs(qExp).then((snap) => {
      snap.docs.forEach((d) => {
        deleteDoc(doc(db, "memories", d.id)).catch(() => {});
      });
    });
  }, [event.id, event.expires_at]);
  const [activeMode, setActiveMode] = useState<"frame" | "moment">(
    initialEntry === "moment"
      ? "moment"
      : initialEntry === "booth"
      ? "frame"
      : event.welcome_mode === "moment"
      ? "moment"
      : "frame"
  );
  const [isInAppBrowser, setIsInAppBrowser] = useState(false);

  const [pendingPhotos, setPendingPhotos] = useState<string[]>([]);
  const [guestName, setGuestName] = useState("");
  const [guestToken, setGuestToken] = useState("");
  const [wishNote, setWishNote] = useState("");
  const [audioDataUrl, setAudioDataUrl] = useState<string>("");
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);

  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgressPct, setUploadProgressPct] = useState<number>(0);
  const [uploadError, setUploadError] = useState<string>("");
  const [loadedWallImgIds, setLoadedWallImgIds] = useState<Record<string, boolean>>({});
  const [visibleWallCount, setVisibleWallCount] = useState<number>(24);
  const wallLoadMoreRef = useRef<HTMLDivElement | null>(null);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [isLoadingMemories, setIsLoadingMemories] = useState<boolean>(true);
  const [ownedIds, setOwnedIds] = useState<string[]>([]);
  const [selectedAlbumKey, setSelectedAlbumKey] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isDeletingMemory, setIsDeletingMemory] = useState<boolean>(false);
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
      if (savedName) setGuestName("");

      let token = localStorage.getItem("kisah_guest_token") || "";
      if (!token) {
        token = `guest_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        localStorage.setItem("kisah_guest_token", token);
      }
      setGuestToken(token);
    } catch {
      setOwnedIds([]);
    }

    let isMounted = true;
    const baseConstraints = [
      where("event_id", "==", event.id),
      where("is_visible", "==", true),
    ];

    try {
      const cachedWall = sessionStorage.getItem(`kisah_wall_${event.id}`);
      if (cachedWall) {
        const parsed = JSON.parse(cachedWall);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setMemories(parsed);
          setIsLoadingMemories(false);
        }
      }
    } catch {}

    // Tahap 1: Ambil 24 item pertama secepat kilat (<0.3s) agar loading awal langsung selesai
    getDocs(query(collection(db, "memories"), ...baseConstraints, limit(24)))
      .then((fastSnap) => {
        if (!isMounted || fastSnap.empty) return;
        const fastItems: MemoryItem[] = fastSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MemoryItem, "id">),
        }));
        fastItems.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
        setMemories((prev) => (prev.length > fastItems.length ? prev : fastItems));
        setIsLoadingMemories(false);
      })
      .catch(() => {});

    // Tahap 2: Sinkronisasi penuh real-time di latar belakang tanpa menahan layar awal
    const qFull = query(collection(db, "memories"), ...baseConstraints);
    const unsubscribe = onSnapshot(qFull, (snapshot) => {
      if (!isMounted) return;
      const items: MemoryItem[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<MemoryItem, "id">),
      }));
      items.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
      setMemories(items);
      setIsLoadingMemories(false);
      try {
        sessionStorage.setItem(`kisah_wall_${event.id}`, JSON.stringify(items.slice(0, 20)));
      } catch {}
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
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

    return [
      ...mineCards,
      ...otherCards,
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
      alert(`Kuota Photobooth Frame (${MAX_FRAME_SESSIONS}x) Anda untuk acara ini sudah terpakai.`);
      return;
    }
    setActiveMode("frame");
    setGuestName("");
    setWishNote("");
    setAudioDataUrl("");
    setView("identity");
  };

  const handleOpenMomentCam = () => {
    if (isMomentLimitReached) {
      alert(`Kuota Share Moment (${MAX_MOMENT_SESSIONS} foto) Anda untuk acara ini sudah terpakai.`);
      return;
    }
    setActiveMode("moment");
    setGuestName("");
    setWishNote("");
    setAudioDataUrl("");
    setView("identity");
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

  const uploadBlobWithXhrProgress = (
    formData: FormData,
    url: string,
    onPct: (pct: number) => void
  ): Promise<string> =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", url);
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && ev.total > 0) {
          onPct(Math.min(95, Math.max(5, Math.round((ev.loaded / ev.total) * 100))));
        }
      };
      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText);
          if (xhr.status >= 200 && xhr.status < 300 && data.secure_url) {
            onPct(100);
            resolve(data.secure_url);
          } else {
            reject(new Error(data?.error?.message || `HTTP ${xhr.status}`));
          }
        } catch {
          reject(new Error("Respon server tidak valid"));
        }
      };
      xhr.onerror = () => reject(new Error("Koneksi terputus saat mengunggah"));
      xhr.send(formData);
    });

  const handlePublishMemory = async () => {
    if (activeMode === "frame" && isFrameLimitReached) return;
    if (activeMode === "moment" && isMomentLimitReached) return;

    if (!guestName.trim()) {
      alert("Tulis nama Anda terlebih dahulu.");
      return;
    }

    setIsUploading(true);
    setUploadProgressPct(4);
    setUploadError("");
    setView("printing");
    const printAnimStart = Date.now();

    try {
      const newIds: string[] = [];
      const baseTime = Date.now();
      const totalItems = Math.max(1, pendingPhotos.length);
      const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || "xdzcxylp";
      const uploadPreset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET || "kisah_hd";

      for (let i = 0; i < pendingPhotos.length; i++) {
        const rawDataUrl = pendingPhotos[i];
        const itemBasePct = Math.round((i / totalItems) * 100);
        const itemSpanPct = Math.round(100 / totalItems);

        // Jalankan konversi Blob native (tanpa blokir UI) & kompresi thumbnail ringan secara paralel
        const [uploadPayload, optimizedPhoto] = await Promise.all([
          rawDataUrl.startsWith("data:")
            ? fetch(rawDataUrl)
                .then((r) => r.blob())
                .catch(() => rawDataUrl as Blob | string)
            : Promise.resolve(rawDataUrl as Blob | string),
          compressPhotoForFirestore(rawDataUrl),
        ]);

        const attachAudio = i === 0 ? audioDataUrl || null : null;
        const totalBytes = optimizedPhoto.length + (attachAudio ? attachAudio.length : 0);
        if (totalBytes > 950000) {
          throw new Error("Ukuran file terlalu besar. Hapus suara atau ulangi foto.");
        }

        let originalHdUrl: string | null = null;
        for (let attempt = 1; attempt <= 3; attempt++) {
          try {
            const formData = new FormData();
            if (uploadPayload instanceof Blob) {
              formData.append("file", uploadPayload, `guest_${Date.now()}_${i}.jpg`);
            } else {
              formData.append("file", uploadPayload);
            }
            formData.append("upload_preset", uploadPreset);
            formData.append("folder", `kisah-booth/${event.id}/originals`);

            originalHdUrl = await uploadBlobWithXhrProgress(
              formData,
              `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
              (subPct) => {
                const overall = Math.min(
                  98,
                  itemBasePct + Math.round((subPct / 100) * (itemSpanPct * 0.9))
                );
                setUploadProgressPct(Math.max(5, overall));
              }
            );
            break;
          } catch {
            if (attempt < 3) await new Promise((r) => setTimeout(r, attempt * 600));
          }
        }

        const docRef = await addDoc(collection(db, "memories"), {
          event_id: event.id,
          guest_name: guestName.trim(),
          guest_token: guestToken || null,
          wish_note: wishNote.trim() || null,
          photo_url: optimizedPhoto,
          original_photo_url: originalHdUrl || optimizedPhoto,
          audio_url: attachAudio,
          memory_type: activeMode,
          is_visible: true,
          created_at: baseTime + i,
        });
        newIds.push(docRef.id);
        setUploadProgressPct(Math.min(100, itemBasePct + itemSpanPct));
      }

      localStorage.setItem("kisah_guest_name", guestName.trim());
      const updatedOwned = [...ownedIds, ...newIds];
      setOwnedIds(updatedOwned);
      localStorage.setItem(`owned_${event.id}`, JSON.stringify(updatedOwned));
      setUploadProgressPct(100);

      const elapsed = Date.now() - printAnimStart;
      if (elapsed < 2200) {
        await new Promise((r) => setTimeout(r, 2200 - elapsed));
      }

      setView("result");

      if (pendingPhotos[0]) {
        const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
          (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
        setTimeout(() => {
          if (isIos) {
            triggerIosSafariPngPreview(pendingPhotos[0]).catch(() => {});
          } else {
            shareToSocial(pendingPhotos[0]).catch(() => {});
          }
        }, 250);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Gagal menyimpan.";
      setUploadError(msg);
      setView("voice");
    } finally {
      setIsUploading(false);
      setUploadProgressPct(0);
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

  const [downloadPctById, setDownloadPctById] = useState<Record<string, number>>({});
  const downloadControllersRef = useRef<Record<string, AbortController>>({});

  const cancelDownloadById = (downloadKey: string) => {
    const ctrl = downloadControllersRef.current[downloadKey];
    if (ctrl) {
      ctrl.abort();
      delete downloadControllersRef.current[downloadKey];
    }
    setDownloadPctById((prev) => {
      const next = { ...prev };
      delete next[downloadKey];
      return next;
    });
  };

  const fetchHdBlobStream = async (url: string, downloadKey: string): Promise<Blob> => {
    const controller = new AbortController();
    downloadControllersRef.current[downloadKey] = controller;
    setDownloadPctById((prev) => ({ ...prev, [downloadKey]: 5 }));

    const res = await fetch(url, { cache: "no-store", signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const totalHeader = res.headers.get("Content-Length");
    const totalBytes = totalHeader ? parseInt(totalHeader, 10) : 0;

    if (!res.body) {
      setDownloadPctById((prev) => ({ ...prev, [downloadKey]: 85 }));
      const b = await res.blob();
      setDownloadPctById((prev) => ({ ...prev, [downloadKey]: 100 }));
      return b;
    }

    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;
    let simPct = 10;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        received += value.length;
        if (totalBytes > 0) {
          const pct = Math.min(99, Math.max(8, Math.round((received / totalBytes) * 100)));
          setDownloadPctById((prev) => ({ ...prev, [downloadKey]: pct }));
        } else {
          simPct = Math.min(94, simPct + 7);
          setDownloadPctById((prev) => ({ ...prev, [downloadKey]: simPct }));
        }
      }
    }

    setDownloadPctById((prev) => ({ ...prev, [downloadKey]: 100 }));
    return new Blob(chunks as BlobPart[], {
      type: res.headers.get("Content-Type") || "image/jpeg",
    });
  };

  const downloadToDevice = async (url: string, name = guestName, downloadKey = "result_primary") => {
    if (downloadPctById[downloadKey] !== undefined && downloadPctById[downloadKey] < 100) {
      cancelDownloadById(downloadKey);
      return;
    }
    const fileName = `${event.slug}-${name || "keepsake"}.jpg`;
    const isIOS =
      typeof navigator !== "undefined" &&
      (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

    try {
      const blob = await fetchHdBlobStream(url, downloadKey);

      if (isIOS) {
        const file = new File([blob], fileName, { type: "image/jpeg" });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: event.couple_name,
          });
          return;
        }
        const blobUrl = URL.createObjectURL(blob);
        window.open(blobUrl, "_blank");
        return;
      }

      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 8000);
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") return;
      const directUrl =
        url.includes("res.cloudinary.com") && url.includes("/upload/")
          ? url.replace("/upload/", "/upload/fl_attachment/")
          : url;
      const link = document.createElement("a");
      link.href = directUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setTimeout(() => {
        delete downloadControllersRef.current[downloadKey];
        setDownloadPctById((prev) => {
          const next = { ...prev };
          delete next[downloadKey];
          return next;
        });
      }, 1200);
    }
  };

  const dataUrlToPngBlob = (dataUrl: string): Promise<Blob> =>
    new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth || img.width || 1080;
        canvas.height = img.naturalHeight || img.height || 1350;
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("Canvas tidak tersedia"));
        ctx.drawImage(img, 0, 0);
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error("Gagal membuat PNG"));
        }, "image/png");
      };
      img.onerror = () => reject(new Error("Gagal memuat gambar"));
      img.src = dataUrl;
    });

  const triggerIosSafariPngPreview = async (url: string) => {
    try {
      const pngBlob = await dataUrlToPngBlob(url);
      const fileName = `wedding-memories-${event.slug}.png`;
      const blobUrl = URL.createObjectURL(pngBlob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = fileName;
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    } catch {
      downloadToDevice(url);
    }
  };

  const shareToSocial = async (url: string) => {
    try {
      const pngBlob = await dataUrlToPngBlob(url);
      const fileName = `wedding-memories-${event.slug}.png`;
      const file = new File([pngBlob], fileName, { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: event.couple_name,
        });
      } else {
        await triggerIosSafariPngPreview(url);
      }
    } catch {
      await triggerIosSafariPngPreview(url);
    }
  };

  const getClusterPhotoSizing = (total: number) => {
    if (total <= 4) {
      return {
        containerMaxW: "max-w-2xl",
        photoMaxH: "max-h-[32vh] sm:max-h-[36vh]",
        overlap: "-m-1.5 sm:-m-2",
      };
    }
    if (total <= 9) {
      return {
        containerMaxW: "max-w-3xl",
        photoMaxH: "max-h-[27vh] sm:max-h-[31vh]",
        overlap: "-m-1.5 sm:-m-2",
      };
    }
    if (total <= 16) {
      return {
        containerMaxW: "max-w-4xl",
        photoMaxH: "max-h-[24vh] sm:max-h-[28vh]",
        overlap: "-m-1 sm:-m-1.5",
      };
    }
    if (total <= 28) {
      return {
        containerMaxW: "max-w-5xl",
        photoMaxH: "max-h-[22vh] sm:max-h-[25vh]",
        overlap: "-m-1",
      };
    }
    return {
      containerMaxW: "max-w-5xl",
      photoMaxH: "max-h-[20vh] sm:max-h-[24vh]",
      overlap: "-m-0.5 sm:-m-1",
    };
  };

  const visibleWallCards = React.useMemo(
    () => groupedCards.slice(0, visibleWallCount),
    [groupedCards, visibleWallCount]
  );

  useEffect(() => {
    const target = wallLoadMoreRef.current;
    if (!target) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setVisibleWallCount((prev) => Math.min(prev + 24, groupedCards.length));
        }
      },
      { rootMargin: "650px" }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [groupedCards.length]);

  const initialWallBatch = groupedCards.slice(0, 4);
  const loadedWallCount = initialWallBatch.filter((c) => loadedWallImgIds[c.items[0].id]).length;
  const wallPct =
    initialWallBatch.length === 0
      ? 100
      : Math.min(100, Math.round(50 + (loadedWallCount / initialWallBatch.length) * 50));

  const isWallHome = view === "home";

  const isY2K = event.ui_theme === "y2k";

  if (!isY2K) {
    return (
      <div className="theme-editorial relative paper-grain min-h-[100dvh] w-full overflow-x-hidden">
        {hasBgPhoto && event.bg_photo_url && (
          <div className="fixed inset-0 z-0 pointer-events-none">
            <img
              decoding="async"
              src={event.bg_photo_url}
              alt={event.couple_name}
              className="w-full h-full object-cover"
            />
          </div>
        )}

        <main
          className={`relative z-10 flex flex-col justify-between px-3 sm:px-6 pt-5 max-w-6xl mx-auto min-h-[100dvh] ${
            isWallHome ? "pb-32 sm:pb-36" : "pb-12"
          } ${isDarkBg ? "text-[#FAF8F4]" : "text-[#1C1917]"}`}
        >
          {isInAppBrowser && (
            <div className="mb-2 px-4 py-2 rounded-2xl bg-black/60 backdrop-blur-xl border border-white/40 text-white text-[11px] text-center max-w-md mx-auto shadow-lg shrink-0 break-words">
              Ketuk ikon titik tiga di pojok kanan atas lalu pilih{" "}
              <span className="underline">Buka di Browser</span> agar kamera aktif.
            </div>
          )}

          <header className="relative text-center space-y-0.5 shrink-0 px-2">
            {canGuestGoBack && view !== initialLandingTab && (
              <button
                type="button"
                onClick={() => guestRouter.back()}
                aria-label="Kembali"
                className="absolute left-2 top-0.5 inline-flex items-center gap-1 px-3 py-1 rounded-full bg-black/50 backdrop-blur-md text-white text-[11px] font-medium border border-white/25 cursor-pointer"
              >
                <IconArrowLeft className="w-3 h-3" />
                <span>Back</span>
              </button>
            )}
            <p
              className={`text-[9px] sm:text-[11px] tracking-[0.26em] uppercase truncate ${
                isDarkBg
                  ? "text-white drop-shadow-[0_1px_5px_rgba(0,0,0,0.9)]"
                  : "text-[#1C1917] drop-shadow-[0_1px_4px_rgba(255,255,255,0.95)]"
              }`}
            >
              {event.event_date} — {event.venue}
            </p>
            <h1
              onClick={() => setView(initialLandingTab)}
              className={`text-2xl sm:text-4xl font-semibold tracking-tight cursor-pointer hover:opacity-80 transition truncate ${
                isDarkBg
                  ? "text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)]"
                  : "text-[#1C1917] drop-shadow-[0_1px_8px_rgba(255,255,255,0.95)]"
              }`}
            >
              {event.couple_name}
            </h1>
            <div
              className={`w-10 h-px mx-auto mt-1.5 ${
                isDarkBg ? "bg-white/60" : "bg-[#B59A72]/70"
              }`}
            />
          </header>

          <div
            className={`flex-1 flex flex-col justify-center w-full ${
              isWallHome ? "justify-start pt-4 pb-8" : "my-auto py-5"
            }`}
          >
            {view === "welcome" && (
              <section className="flex flex-col items-center justify-center min-h-[64dvh] max-w-md w-full mx-auto px-4 text-center space-y-6 animate-enter">
                <div className="space-y-3">
                  <div className="w-16 h-px bg-current opacity-50 mx-auto" />
                  <p className="text-[11px] tracking-[0.28em] uppercase opacity-90">
                    {event.welcome_title || "WELCOME TO OUR WEDDING"}
                  </p>
                  <p className="text-xs sm:text-sm opacity-90 max-w-xs mx-auto leading-relaxed">
                    {event.welcome_subtitle ||
                      "Abadikan momen spesial Anda dan tinggalkan pesan terbaik untuk kedua mempelai."}
                  </p>
                  <div className="w-24 h-px bg-current opacity-40 mx-auto" />
                </div>

                <div className="w-full max-w-sm flex flex-col sm:flex-row gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      if (event.welcome_mode === "moment") {
                        handleOpenMomentCam();
                      } else {
                        handleOpenFrameBooth();
                      }
                    }}
                    className="w-full sm:flex-1 py-4 px-6 bg-white text-[#1C1917] text-xs font-bold uppercase tracking-[0.2em] rounded-none shadow-[0_16px_40px_rgba(0,0,0,0.35)] hover:bg-white/95 active:scale-[0.98] transition cursor-pointer"
                  >
                    Mulai Photobooth
                  </button>

                  <button
                    type="button"
                    onClick={() => setView("home")}
                    className="w-full sm:flex-1 py-4 px-6 bg-black/35 backdrop-blur-md border border-white/60 text-white text-xs font-semibold uppercase tracking-[0.18em] rounded-none shadow-lg hover:bg-black/50 active:scale-[0.98] transition cursor-pointer"
                  >
                    Dinding Kenangan
                  </button>
                </div>
              </section>
            )}

            {view === "home" && (
              <section className="relative z-20 pointer-events-auto w-full">
                {isLoadingMemories ? (
                  <div className="py-10 flex justify-center">
                    <CircularProgressLoader
                      percent={55}
                      label="Memuat Dinding Kenangan..."
                      dark={isDarkBg}
                    />
                  </div>
                ) : groupedCards.length === 0 ? (
                  <div className="text-center py-10 px-6 bg-black/55 backdrop-blur-2xl rounded-[30px] border border-white/25 text-white shadow-xl max-w-sm mx-auto space-y-2">
                    <p className="text-sm font-semibold text-white">
                      Dinding Kenangan Masih Kosong
                    </p>
                    <p className="text-xs text-white/80 leading-relaxed">
                      Jadilah yang pertama menempelkan foto Photobooth atau Moment di acara ini!
                    </p>
                  </div>
                ) : (
                  <div className="w-full max-w-6xl mx-auto space-y-4">
                    {wallPct < 100 && (
                      <div className="py-2 flex justify-center">
                        <CircularProgressLoader
                          percent={wallPct}
                          label="Memuat Foto..."
                          dark={isDarkBg}
                          size="sm"
                        />
                      </div>
                    )}
                    <div className="w-full max-w-6xl mx-auto">
                      <div className="columns-2 sm:columns-3 md:columns-4 lg:columns-5 gap-2.5 sm:gap-3.5">
                        {visibleWallCards.map((card, idx) => {
                          const coverItem = card.items[0];
                          const isPlaying = playingAudioId === card.groupKey;
                          const isMoment = card.memory_type === "moment";

                          return (
                            <article
                              key={card.groupKey}
                              style={{ contentVisibility: "auto", containIntrinsicSize: "220px 280px" }}
                              onClick={() => {
                                setActiveSlideIdx(0);
                                setSelectedAlbumKey(card.groupKey);
                              }}
                              role="button"
                              tabIndex={0}
                              className="break-inside-avoid mb-2.5 sm:mb-3.5 bg-black/30 touch-manipulation pointer-events-auto cursor-pointer relative overflow-hidden rounded-none shadow-md"
                            >
                              <img
                                loading={idx < 8 ? "eager" : "lazy"}
                                decoding="async"
                                src={getGridPreviewUrl(coverItem)}
                                alt={card.guest_name}
                                onLoad={() =>
                                  setLoadedWallImgIds((prev) =>
                                    prev[coverItem.id] ? prev : { ...prev, [coverItem.id]: true }
                                  )
                                }
                                onError={() =>
                                  setLoadedWallImgIds((prev) =>
                                    prev[coverItem.id] ? prev : { ...prev, [coverItem.id]: true }
                                  )
                                }
                                className="w-full h-auto block rounded-none"
                              />

                              <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/75 via-black/30 to-transparent pointer-events-none" />

                              <div className="absolute top-2 left-2 right-2 flex justify-between items-center gap-1 pointer-events-none">
                                {card.isMine ? (
                                  <span className="px-2 py-0.5 bg-black/70 text-white text-[8px] font-semibold tracking-wider uppercase border border-white/20">
                                    Milikku
                                  </span>
                                ) : (
                                  <span />
                                )}

                                {isMoment && card.items.length > 1 && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-black/70 text-white text-[9px] font-semibold border border-white/20">
                                    <IconCamera className="w-2.5 h-2.5" />
                                    <span>{card.items.length}</span>
                                  </span>
                                )}
                              </div>

                              <div className="absolute bottom-2 left-2.5 right-2.5 flex items-end justify-between gap-2 min-w-0">
                                <div className="min-w-0 flex-1">
                                  <p className="text-[11px] sm:text-xs font-semibold text-white truncate drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                                    {card.guest_name}
                                  </p>
                                  {card.wish_note && (
                                    <p className="text-[9px] sm:text-[10px] text-white/85 truncate drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
                                      “{card.wish_note}”
                                    </p>
                                  )}
                                </div>

                                {card.audio_url && (
                                  <button
                                    type="button"
                                    onClick={(e) => toggleAudioPreview(card, e)}
                                    aria-label="Putar pesan suara"
                                    title="Putar pesan suara"
                                    className={`shrink-0 flex items-center justify-center w-6 h-6 rounded-full border border-white/30 shadow transition cursor-pointer ${
                                      isPlaying
                                        ? "bg-[#7F2933] text-white"
                                        : "bg-black/55 text-white hover:bg-black/75"
                                    }`}
                                  >
                                    <IconPlay className="w-2.5 h-2.5" />
                                  </button>
                                )}
                              </div>
                            </article>
                          );
                        })}
                      </div>
                      {visibleWallCount < groupedCards.length && (
                        <div ref={wallLoadMoreRef} className="w-full h-12 mt-3" aria-hidden="true" />
                      )}
                    </div>
                  </div>
                )}
              </section>
            )}

            {view === "identity" && (
              <section className="flex flex-col items-center justify-center min-h-[64dvh] max-w-md w-full mx-auto px-4 text-center space-y-6 animate-enter">
                <div className="space-y-3">
                  <div className="w-16 h-px bg-current opacity-50 mx-auto" />
                  <h2 className="text-2xl sm:text-3xl font-semibold tracking-[0.14em] uppercase leading-snug">
                    DARI SIAPA
                    <br />
                    KENANGAN INI?
                  </h2>
                  <div className="w-24 h-px bg-current opacity-40 mx-auto" />
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!guestName.trim()) return;
                    localStorage.setItem("kisah_guest_name", guestName.trim());
                    setView(activeMode === "frame" ? "frame-booth" : "moment-cam");
                  }}
                  className="w-full space-y-4"
                >
                  <input
                    type="text"
                    required
                    autoFocus
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="Tulis nama Anda..."
                    className="w-full px-6 py-4 rounded-full bg-white text-[#1C1917] placeholder:text-[#8C7A63] text-center text-base font-medium shadow-xl focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!guestName.trim()}
                    className="w-full py-3.5 px-6 rounded-full bg-white/20 backdrop-blur-md border border-white/40 text-current text-xs font-semibold uppercase tracking-[0.22em] shadow-lg disabled:opacity-40 cursor-pointer"
                  >
                    Lanjut
                  </button>
                </form>
              </section>
            )}

            {view === "frame-booth" && (
              <div className="max-w-xl w-full mx-auto">
                <PhotoboothStudio
                  theme="editorial"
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
                  theme="editorial"
                  maxAllowed={remainingMomentQuota}
                  onComplete={handleMomentCompleted}
                  onCancel={() => setView("home")}
                />
              </div>
            )}

            {view === "voice" && (
              <section className="space-y-4 max-w-md w-full mx-auto px-2 py-2 text-center animate-enter">
                <div className="flex justify-center gap-2.5 overflow-x-auto py-1">
                  {pendingPhotos.map((url, i) => (
                    <img
                      decoding="async"
                      key={i}
                      src={url}
                      alt={`Hasil ${i + 1}`}
                      className="max-h-[34vh] shrink-0 rounded-none shadow-[0_18px_45px_rgba(0,0,0,0.45)] block"
                    />
                  ))}
                </div>

                <div className="space-y-1 pt-1">
                  <h2 className="text-lg sm:text-xl font-semibold tracking-[0.2em] uppercase">
                    UNTUK MEMPELAI
                  </h2>
                  <p className="text-xs opacity-80">
                    Sampaikan harapan terbaikmu untuk mempelai (opsional)
                  </p>
                </div>

                <div className="space-y-3 max-w-sm mx-auto">
                  <input
                    type="text"
                    maxLength={90}
                    value={wishNote}
                    onChange={(e) => setWishNote(e.target.value)}
                    placeholder="Tulis ucapan singkat (opsional)..."
                    className="w-full px-4 py-3 rounded-full bg-white/90 text-[#1C1917] placeholder:text-[#786D5F] text-xs text-center shadow focus:outline-none"
                  />

                  <div className="py-1 flex flex-col items-center justify-center space-y-2 select-none">
                    {!audioDataUrl ? (
                      <>
                        <p className="text-xs font-mono tracking-widest opacity-85">
                          00:{recordSeconds.toString().padStart(2, "0")}
                        </p>
                        <button
                          type="button"
                          onClick={() => (isRecording ? stopRecording() : startRecording())}
                          aria-label={isRecording ? "Hentikan Rekaman" : "Rekam Pesan Suara"}
                          className={`w-16 h-16 rounded-full p-1 border-2 border-white/70 flex items-center justify-center shadow-xl transition cursor-pointer ${
                            isRecording ? "scale-110 ring-4 ring-red-400/50" : "hover:scale-105"
                          }`}
                        >
                          <span
                            className={`w-full h-full rounded-full flex items-center justify-center ${
                              isRecording ? "bg-red-600 animate-pulse" : "bg-[#7F2933]"
                            }`}
                          >
                            <IconMic className="w-5 h-5 text-white" />
                          </span>
                        </button>
                        <p className="text-[10px] opacity-75">
                          {isRecording ? "Ketuk untuk selesai merekam" : "Ketuk untuk rekam suara (maks 15d)"}
                        </p>
                      </>
                    ) : (
                      <div className="w-full space-y-2">
                        <div className="flex items-center gap-3 px-4 py-2.5 rounded-full bg-white text-[#1C1917] shadow-lg">
                          <audio src={audioDataUrl} controls className="w-full h-7" />
                        </div>
                        <button
                          type="button"
                          onClick={() => setAudioDataUrl("")}
                          className="text-[11px] uppercase tracking-wider underline opacity-85 cursor-pointer"
                        >
                          REKAM ULANG
                        </button>
                      </div>
                    )}
                  </div>

                  {uploadError && (
                    <p className="text-xs text-red-300 text-center break-words">{uploadError}</p>
                  )}

                  <div className="pt-2 space-y-2.5">
                    <button
                      type="button"
                      disabled={isUploading}
                      onClick={handlePublishMemory}
                      className="w-full py-4 px-5 bg-white text-[#1C1917] text-xs font-semibold uppercase tracking-[0.18em] rounded-none shadow-xl hover:bg-white/95 transition cursor-pointer"
                    >
                      BAGIKAN MOMEN &amp; HARAPAN
                    </button>

                    <button
                      type="button"
                      onClick={() => setView(activeMode === "frame" ? "frame-booth" : "moment-cam")}
                      className="block mx-auto text-[11px] uppercase tracking-[0.18em] underline opacity-85 pt-1 cursor-pointer"
                    >
                      ULANGI FOTO
                    </button>
                  </div>
                </div>
              </section>
            )}

            {view === "printing" && (
              <section className="flex flex-col items-center justify-center min-h-[66dvh] max-w-md w-full mx-auto px-4 text-center space-y-6 animate-enter select-none">
                <div className="relative w-72 flex flex-col items-center">
                  <div className="relative z-20 w-72 h-14 rounded-2xl bg-[#1A1918] border border-white/15 shadow-[0_14px_30px_rgba(0,0,0,0.65)] flex flex-col justify-between px-4 py-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                        <span className="w-2 h-2 rounded-full bg-white/40" />
                      </div>
                      <span className="w-8 h-1 rounded-full bg-white/25" />
                    </div>
                    <div className="w-full h-2 rounded-full bg-black border-b border-white/15" />
                  </div>

                  <div className="relative z-10 -mt-2 overflow-hidden">
                    {pendingPhotos[0] && (
                      <img
                        src={pendingPhotos[0]}
                        alt="Mencetak momen"
                        className="w-48 max-h-80 object-contain rounded-none block mx-auto animate-[printSlideOut_2s_ease-out_forwards]"
                      />
                    )}
                  </div>
                </div>

                <div className="space-y-1">
                  <p className="text-sm font-medium tracking-wide opacity-95">
                    Mencetak momen...
                  </p>
                  <p className="text-[11px] opacity-70">
                    Menyimpan ke Dinding Kenangan ({uploadProgressPct}%)
                  </p>
                </div>
              </section>
            )}

            {view === "result" && (
              <section className="text-center space-y-5 max-w-md w-full mx-auto px-3 py-2 animate-enter">
                <div className="space-y-1">
                  <p className="text-[10px] uppercase tracking-[0.24em] opacity-80">
                    Tersimpan di Dinding Kenangan
                  </p>
                  <h2 className="text-xl sm:text-2xl font-semibold truncate">
                    Terima Kasih, {guestName}
                  </h2>
                </div>

                <div className="flex justify-center gap-2.5 overflow-x-auto py-1">
                  {pendingPhotos.map((url, idx) => (
                    <img
                      decoding="async"
                      key={idx}
                      src={url}
                      alt={`Hasil ${idx + 1}`}
                      className="max-h-[42vh] shrink-0 rounded-none shadow-[0_20px_50px_rgba(0,0,0,0.45)] block"
                    />
                  ))}
                </div>

                <div className="flex flex-col gap-2.5 max-w-xs w-full mx-auto">
                  {pendingPhotos[0] && (
                    <>
                      <button
                        type="button"
                        onClick={() => shareToSocial(pendingPhotos[0])}
                        className="w-full py-3.5 px-5 bg-white text-[#1C1917] text-xs font-semibold uppercase tracking-[0.18em] rounded-none shadow-xl cursor-pointer"
                      >
                        Bagikan ke Instagram
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadToDevice(pendingPhotos[0], guestName, "result_primary")}
                        className="relative w-full py-3 px-4 bg-white/20 backdrop-blur-md border border-white/35 text-current text-xs font-semibold uppercase tracking-[0.16em] rounded-none shadow cursor-pointer overflow-hidden"
                      >
                        {downloadPctById["result_primary"] !== undefined
                          ? `Menyimpan... ${downloadPctById["result_primary"]}%`
                          : "Simpan ke Galeri"}
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setView("home")}
                    className="w-full py-3 px-4 bg-white/15 backdrop-blur-md border border-white/30 text-current text-xs font-semibold uppercase tracking-[0.16em] rounded-none shadow cursor-pointer"
                  >
                    Lihat Dinding Kenangan
                  </button>
                </div>
              </section>
            )}
          </div>
        </main>

        {isWallHome && event.event_package !== "monitoring_live" && (
          <div
            style={{ paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}
            className="fixed bottom-0 inset-x-0 z-40 pointer-events-none px-4 pt-3"
          >
            <div className="pointer-events-auto max-w-sm mx-auto flex items-center justify-center gap-2.5">
              <button
                type="button"
                disabled={isFrameLimitReached}
                onClick={handleOpenFrameBooth}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-none bg-white text-[#1C1917] text-xs font-semibold uppercase tracking-[0.15em] shadow-xl disabled:opacity-45 cursor-pointer"
              >
                <IconFrame className="w-3.5 h-3.5" />
                <span>{!isFrameLimitReached ? "Photobooth" : "Penuh"}</span>
              </button>

              <button
                type="button"
                disabled={isMomentLimitReached}
                onClick={handleOpenMomentCam}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-none bg-black/65 backdrop-blur-md border border-white/40 text-white text-xs font-semibold uppercase tracking-[0.15em] shadow-xl disabled:opacity-45 cursor-pointer"
              >
                <IconCamera className="w-3.5 h-3.5" />
                <span>{!isMomentLimitReached ? "Moment" : "Penuh"}</span>
              </button>
            </div>
          </div>
        )}

        {selectedAlbum && (() => {
          const totalSlides = selectedAlbum.items.length;
          const currentSlide =
            selectedAlbum.items[Math.min(activeSlideIdx, Math.max(0, totalSlides - 1))] ||
            selectedAlbum.items[0];
          const isAudioPlaying = playingAudioId === selectedAlbum.groupKey;
          const slideDownloadPct = currentSlide
            ? downloadPctById[`slide_${currentSlide.id}`]
            : undefined;

          const handleDownloadSelected = async () => {
            if (!selectedAlbum.isMine || !currentSlide) return;
            if (slideDownloadPct !== undefined) {
              cancelDownloadById(`slide_${currentSlide.id}`);
              return;
            }
            const suffix = totalSlides > 1 ? `_${activeSlideIdx + 1}` : "";
            await downloadToDevice(
              currentSlide.photo_url,
              `${selectedAlbum.guest_name}${suffix}`,
              `slide_${currentSlide.id}`
            );
          };

          const handleDeleteOwnedSlide = async () => {
            if (!selectedAlbum.isMine || !currentSlide || isDeletingMemory) return;
            if (confirmDeleteId !== currentSlide.id) {
              setConfirmDeleteId(currentSlide.id);
              return;
            }
            setIsDeletingMemory(true);
            try {
              await deleteDoc(doc(db, "memories", currentSlide.id));
              setMemories((prev) => prev.filter((m) => m.id !== currentSlide.id));
              setOwnedIds((prev) => {
                const updated = prev.filter((id) => id !== currentSlide.id);
                try {
                  localStorage.setItem(`owned_${event.id}`, JSON.stringify(updated));
                } catch {}
                return updated;
              });

              setConfirmDeleteId(null);
              if (totalSlides <= 1) {
                setSelectedAlbumKey(null);
              } else {
                setActiveSlideIdx((prev) => Math.max(0, Math.min(prev, totalSlides - 2)));
              }
            } catch (err) {
              console.error("Gagal menghapus kenangan:", err);
            } finally {
              setIsDeletingMemory(false);
            }
          };

          return (
            <div
              onClick={() => {
                if (audioPlayerRef.current) {
                  audioPlayerRef.current.pause();
                  setPlayingAudioId(null);
                }
                setConfirmDeleteId(null);
                setSelectedAlbumKey(null);
              }}
              className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="relative w-full max-w-md bg-[#FAF8F4] text-[#1C1917] rounded-none shadow-[0_28px_80px_rgba(0,0,0,0.65)] overflow-hidden my-auto"
              >
                <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3 border-b border-[#1C1917]/10">
                  <div className="min-w-0">
                    <p className="text-[9px] uppercase tracking-[0.22em] text-[#8C7A63]">
                      {selectedAlbum.memory_type === "frame" ? "Studio Photobooth" : "Moment Tamu"}
                    </p>
                    <h3 className="text-base font-semibold text-[#1C1917] truncate">
                      {selectedAlbum.guest_name}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (audioPlayerRef.current) {
                        audioPlayerRef.current.pause();
                        setPlayingAudioId(null);
                      }
                      setSelectedAlbumKey(null);
                    }}
                    aria-label="Tutup"
                    className="px-3 py-1 rounded-full bg-[#1C1917]/5 hover:bg-[#1C1917]/10 text-[#1C1917] text-[11px] font-semibold cursor-pointer shrink-0"
                  >
                    Tutup
                  </button>
                </div>

                <div className="relative bg-[#141312] flex items-center justify-center max-h-[52vh] overflow-hidden">
                  {currentSlide && (
                    <img
                      src={getModalPreviewUrl(currentSlide)}
                      alt={selectedAlbum.guest_name}
                      draggable={false}
                      onContextMenu={(e) => {
                        if (!selectedAlbum.isMine) e.preventDefault();
                      }}
                      style={!selectedAlbum.isMine ? { WebkitTouchCallout: "none" } : undefined}
                      className={`w-full h-auto max-h-[52vh] object-contain block select-none ${
                        !selectedAlbum.isMine ? "pointer-events-none" : ""
                      }`}
                    />
                  )}

                  {totalSlides > 1 && (
                    <div className="absolute inset-x-3 bottom-3 flex items-center justify-between pointer-events-none">
                      <button
                        type="button"
                        onClick={() =>
                          setActiveSlideIdx((prev) => (prev - 1 + totalSlides) % totalSlides)
                        }
                        className="pointer-events-auto px-3 py-1 rounded-full bg-black/70 text-white text-[11px] border border-white/25 cursor-pointer"
                      >
                        ‹ Sebelumnya
                      </button>
                      <span className="px-2.5 py-0.5 rounded-full bg-black/70 text-white text-[10px]">
                        {activeSlideIdx + 1} / {totalSlides}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setActiveSlideIdx((prev) => (prev + 1) % totalSlides)
                        }
                        className="pointer-events-auto px-3 py-1 rounded-full bg-black/70 text-white text-[11px] border border-white/25 cursor-pointer"
                      >
                        Berikutnya ›
                      </button>
                    </div>
                  )}
                </div>

                <div className="p-4 sm:p-5 space-y-3.5">
                  {selectedAlbum.wish_note ? (
                    <div className="p-3.5 bg-white border border-[#1C1917]/10 space-y-1">
                      <p className="text-[9px] uppercase tracking-[0.2em] text-[#8C7A63]">
                        Pesan &amp; Kesan
                      </p>
                      <p className="text-xs sm:text-sm text-[#1C1917] leading-relaxed break-words">
                        “{selectedAlbum.wish_note}”
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-[#786D5F] text-center">
                      Tidak ada pesan tertulis pada kenangan ini.
                    </p>
                  )}

                  {selectedAlbum.audio_url && (
                    <button
                      type="button"
                      onClick={(e) => toggleAudioPreview(selectedAlbum, e)}
                      className={`w-full flex items-center justify-between px-4 py-3 border transition cursor-pointer ${
                        isAudioPlaying
                          ? "bg-[#7F2933] text-white border-[#7F2933]"
                          : "bg-white text-[#1C1917] border-[#1C1917]/15 hover:bg-[#1C1917]/5"
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <IconMic className="w-4 h-4" />
                        <span className="text-xs font-semibold">
                          {isAudioPlaying ? "Memutar Pesan Suara..." : "Dengarkan Pesan Suara"}
                        </span>
                      </div>
                      <span className="text-[10px] uppercase tracking-wider opacity-80">
                        {isAudioPlaying ? "Jeda" : "Putar"}
                      </span>
                    </button>
                  )}

                  <div className="flex flex-col gap-2 pt-1">
                    {selectedAlbum.isMine ? (
                      <button
                        type="button"
                        onClick={handleDownloadSelected}
                        className="relative w-full py-3.5 px-5 bg-[#1C1917] text-[#FAF8F4] text-xs font-semibold uppercase tracking-[0.18em] rounded-none shadow-lg cursor-pointer overflow-hidden"
                      >
                        {slideDownloadPct !== undefined && (
                          <span
                            className="absolute inset-y-0 left-0 bg-white/25 transition-all duration-150"
                            style={{ width: `${slideDownloadPct}%` }}
                          />
                        )}
                        <span className="relative z-10">
                          {slideDownloadPct !== undefined
                            ? slideDownloadPct >= 100
                              ? "Tersimpan • 100%"
                              : `Mengunduh HD... ${slideDownloadPct}%`
                            : "Simpan Foto ke Galeri (HD)"}
                        </span>
                      </button>
                    ) : (
                      <p className="text-[11px] text-[#786D5F] text-center py-1">
                        Hanya pemilik foto yang dapat mengunduh atau menghapus kenangan ini.
                      </p>
                    )}

                    {selectedAlbum.isMine && currentSlide && (
                      <button
                        type="button"
                        disabled={isDeletingMemory}
                        onClick={handleDeleteOwnedSlide}
                        className={`w-full py-2.5 px-5 text-xs font-semibold uppercase tracking-[0.16em] rounded-none border transition cursor-pointer ${
                          confirmDeleteId === currentSlide.id
                            ? "bg-red-700 text-white border-red-700"
                            : "bg-transparent text-red-700 border-red-700/35 hover:bg-red-700/10"
                        } disabled:opacity-50`}
                      >
                        {isDeletingMemory
                          ? "Menghapus Foto..."
                          : confirmDeleteId === currentSlide.id
                          ? totalSlides > 1
                            ? "Ketuk Lagi untuk Hapus Slide Ini"
                            : "Ketuk Lagi untuk Hapus Foto"
                          : totalSlides > 1
                          ? "Hapus Slide Ini"
                          : "Hapus Foto Ini"}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </div>
    );
  }

  return (
    <div className="theme-y2k relative y2k-lime-shell min-h-[100dvh] w-full p-2 sm:p-4 overflow-x-hidden select-none">
      <main
        className={`relative z-10 flex flex-col justify-between px-3 sm:px-6 pt-4 max-w-6xl mx-auto min-h-[calc(100dvh-1rem)] sm:min-h-[calc(100dvh-2rem)] rounded-[26px] border-[2.5px] border-[#141414] y2k-grid-paper shadow-[0_8px_0_#141414] overflow-hidden ${
          isWallHome ? "pb-32 sm:pb-36" : "pb-10"
        } text-[#141414]`}
      >
        {/* Dekorasi Checkerboard Cobalt-Lime di Kanan Atas */}
        <div
          aria-hidden="true"
          className="absolute top-0 right-0 w-28 sm:w-48 h-10 sm:h-14 y2k-checkerboard border-b-2 border-l-2 border-[#141414] rounded-bl-2xl pointer-events-none z-0"
        />

        {isInAppBrowser && (
          <div className="relative z-20 mb-2 px-4 py-2 rounded-2xl bg-[#FCE94F] border-2 border-[#141414] shadow-[3px_3px_0_#141414] text-[#141414] text-xs text-center max-w-md mx-auto shrink-0 break-words">
            Ketuk ikon titik tiga di pojok kanan atas lalu pilih{" "}
            <span className="underline">Buka di Browser</span> agar kamera aktif.
          </div>
        )}

        <header className="relative z-20 text-center space-y-1 shrink-0 px-2 pt-1">
          {canGuestGoBack && view !== initialLandingTab && (
            <button
              type="button"
              onClick={() => guestRouter.back()}
              aria-label="Kembali"
              className="btn-y2k-white absolute left-1 top-0.5 inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs text-[#141414] cursor-pointer"
            >
              <IconArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
          )}
          <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-white border-2 border-[#141414] shadow-[2px_2px_0_#141414]">
            <span className="w-2 h-2 rounded-full bg-[#E84C88]" />
            <p className="text-[10px] sm:text-xs tracking-wider uppercase truncate max-w-[210px] sm:max-w-md">
              {event.event_date} {event.venue ? `• ${event.venue}` : ""}
            </p>
          </div>
          <h1
            onClick={() => setView(initialLandingTab)}
            className="text-2xl sm:text-4xl italic tracking-wide cursor-pointer hover:opacity-85 transition truncate text-[#141414]"
            style={{ textShadow: "2px 2px 0px #B8F83B" }}
          >
            {event.couple_name}
          </h1>
        </header>

        <div
          className={`relative z-20 flex-1 flex flex-col justify-center w-full ${
            isWallHome ? "justify-start pt-4 pb-8" : "my-auto py-4"
          }`}
        >
          {view === "welcome" && (
            <section className="flex flex-col items-center justify-center min-h-[64dvh] max-w-md w-full mx-auto px-3 text-center space-y-5 animate-enter">
              <div className="y2k-card rounded-[26px] p-5 space-y-3 w-full">
                <span className="inline-block px-3.5 py-1 rounded-full bg-[#E84C88] text-white text-xs italic uppercase border-2 border-[#141414] shadow-[2px_2px_0_#141414]">
                  {event.welcome_title || "WELCOME TO OUR WEDDING"}
                </span>
                <p className="text-xs sm:text-sm leading-relaxed text-[#141414]">
                  {event.welcome_subtitle ||
                    "Abadikan momen spesial Anda dan tinggalkan pesan terbaik untuk kedua mempelai."}
                </p>
              </div>

              <div className="w-full max-w-sm flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  onClick={() => {
                    if (event.welcome_mode === "moment") {
                      handleOpenMomentCam();
                    } else {
                      handleOpenFrameBooth();
                    }
                  }}
                  className="w-full sm:flex-1 btn-y2k-coral rounded-full py-2.5 pl-4 pr-2.5 flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="text-xs uppercase tracking-wider">Mulai Photobooth</span>
                  <span className="w-7 h-7 rounded-full bg-white text-[#141414] border-2 border-[#141414] flex items-center justify-center">
                    <IconArrowRight className="w-3.5 h-3.5" />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setView("home")}
                  className="w-full sm:flex-1 btn-y2k-indigo rounded-full py-2.5 pl-4 pr-2.5 flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="text-xs uppercase tracking-wider">Dinding Kenangan</span>
                  <span className="w-7 h-7 rounded-full bg-white text-[#141414] border-2 border-[#141414] flex items-center justify-center">
                    <IconArrowRight className="w-3.5 h-3.5" />
                  </span>
                </button>
              </div>
            </section>
          )}

          {view === "home" && (
            <section className="relative z-20 pointer-events-auto w-full">
              {isLoadingMemories ? (
                <div className="py-10 flex justify-center">
                  <CircularProgressLoader
                    percent={55}
                    label="Memuat Dinding Kenangan..."
                    dark={false}
                  />
                </div>
              ) : groupedCards.length === 0 ? (
                <div className="y2k-card rounded-[26px] text-center py-8 px-6 max-w-sm mx-auto space-y-2.5">
                  <span className="inline-block px-3 py-1 rounded-full bg-[#FCE94F] border-2 border-[#141414] text-xs uppercase">
                    MEMORY WALL
                  </span>
                  <p className="text-lg italic text-[#141414]">
                    Dinding Kenangan Masih Kosong
                  </p>
                  <p className="text-xs text-[#4B5563] leading-relaxed">
                    Jadilah yang pertama menempelkan foto Photobooth atau Moment di acara ini!
                  </p>
                </div>
              ) : (
                <div className="w-full max-w-6xl mx-auto space-y-4">
                  {wallPct < 100 && (
                    <div className="py-2 flex justify-center">
                      <CircularProgressLoader
                        percent={wallPct}
                        label="Memuat Foto..."
                        dark={false}
                        size="sm"
                      />
                    </div>
                  )}
                  <div className="w-full max-w-6xl mx-auto">
                    <div className="columns-2 sm:columns-3 md:columns-4 lg:columns-5 gap-3 sm:gap-4">
                      {visibleWallCards.map((card, idx) => {
                        const coverItem = card.items[0];
                        const isPlaying = playingAudioId === card.groupKey;
                        const isMoment = card.memory_type === "moment";

                        return (
                          <article
                            key={card.groupKey}
                            style={{ contentVisibility: "auto", containIntrinsicSize: "220px 280px" }}
                            onClick={() => {
                              setActiveSlideIdx(0);
                              setSelectedAlbumKey(card.groupKey);
                            }}
                            role="button"
                            tabIndex={0}
                            className="break-inside-avoid mb-3 sm:mb-4 y2k-card-sm rounded-2xl p-2 bg-white touch-manipulation pointer-events-auto cursor-pointer relative overflow-hidden transition-transform hover:-translate-y-0.5"
                          >
                            <div className="relative rounded-xl overflow-hidden border-2 border-[#141414] bg-[#F3F4F6]">
                              <img
                                loading={idx < 8 ? "eager" : "lazy"}
                                decoding="async"
                                src={getGridPreviewUrl(coverItem)}
                                alt={card.guest_name}
                                onLoad={() =>
                                  setLoadedWallImgIds((prev) =>
                                    prev[coverItem.id] ? prev : { ...prev, [coverItem.id]: true }
                                  )
                                }
                                onError={() =>
                                  setLoadedWallImgIds((prev) =>
                                    prev[coverItem.id] ? prev : { ...prev, [coverItem.id]: true }
                                  )
                                }
                                className="w-full h-auto block"
                              />

                              <div className="absolute top-1.5 left-1.5 right-1.5 flex justify-between items-center gap-1 pointer-events-none">
                                {card.isMine ? (
                                  <span className="px-2 py-0.5 rounded-full bg-[#B8F83B] text-[#141414] text-[9px] uppercase border border-[#141414]">
                                    Milikku
                                  </span>
                                ) : (
                                  <span />
                                )}

                                {isMoment && card.items.length > 1 && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FCE94F] text-[#141414] text-[9px] border border-[#141414]">
                                    <IconCamera className="w-2.5 h-2.5" />
                                    <span>{card.items.length}</span>
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="pt-2 px-0.5 flex items-center justify-between gap-2 min-w-0">
                              <div className="min-w-0 flex-1">
                                <p className="text-xs italic text-[#141414] truncate">
                                  {card.guest_name}
                                </p>
                                {card.wish_note && (
                                  <p className="text-[10px] text-[#4B5563] truncate">
                                    “{card.wish_note}”
                                  </p>
                                )}
                              </div>

                              {card.audio_url && (
                                <button
                                  type="button"
                                  onClick={(e) => toggleAudioPreview(card, e)}
                                  aria-label="Putar pesan suara"
                                  title="Putar pesan suara"
                                  className={`shrink-0 flex items-center justify-center w-7 h-7 rounded-full border-2 border-[#141414] shadow-[1.5px_1.5px_0_#141414] cursor-pointer ${
                                    isPlaying
                                      ? "bg-[#E84C88] text-white"
                                      : "bg-[#FCE94F] text-[#141414]"
                                  }`}
                                >
                                  <IconPlay className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                    {visibleWallCount < groupedCards.length && (
                      <div ref={wallLoadMoreRef} className="w-full h-12 mt-3" aria-hidden="true" />
                    )}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* STEP 1: DARI SIAPA KENANGAN INI? */}
          {view === "identity" && (
            <section className="flex flex-col items-center justify-center min-h-[62dvh] max-w-md w-full mx-auto px-3 text-center space-y-5 animate-enter">
              <div className="y2k-card rounded-[26px] p-6 w-full space-y-4">
                <span className="inline-block px-3.5 py-1 rounded-full bg-[#FCE94F] border-2 border-[#141414] text-xs uppercase text-[#141414]">
                  STEP 1 • GUEST PASS
                </span>
                <h2 className="text-2xl sm:text-3xl italic uppercase leading-tight text-[#E84C88]">
                  DARI SIAPA
                  <br />
                  KENANGAN INI?
                </h2>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!guestName.trim()) return;
                    localStorage.setItem("kisah_guest_name", guestName.trim());
                    setView(activeMode === "frame" ? "frame-booth" : "moment-cam");
                  }}
                  className="w-full space-y-3.5 pt-1"
                >
                  <input
                    type="text"
                    required
                    autoFocus
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="Tulis nama Anda..."
                    className="w-full px-5 py-3.5 rounded-full bg-[#FDFDFB] text-[#141414] placeholder:text-[#9CA3AF] border-2 border-[#141414] shadow-[3px_3px_0_#141414] text-center text-base focus:outline-none focus:bg-[#FCE94F]/30"
                  />
                  <button
                    type="submit"
                    disabled={!guestName.trim()}
                    className="w-full btn-y2k-coral rounded-full py-2.5 pl-6 pr-2.5 flex items-center justify-between disabled:opacity-45 cursor-pointer"
                  >
                    <span className="text-sm uppercase tracking-wider">Continue</span>
                    <span className="w-8 h-8 rounded-full bg-white text-[#141414] border-2 border-[#141414] flex items-center justify-center">
                      <IconArrowRight className="w-4 h-4" />
                    </span>
                  </button>
                </form>
              </div>
            </section>
          )}

          {view === "frame-booth" && (
            <div className="max-w-xl w-full mx-auto">
              <PhotoboothStudio
                theme="y2k"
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
                theme="y2k"
                maxAllowed={remainingMomentQuota}
                onComplete={handleMomentCompleted}
                onCancel={() => setView("home")}
              />
            </div>
          )}

          {/* STEP 4: PREVIEW FOTO + UNTUK MEMPELAI (PESAN & SUARA OPSIONAL) */}
          {view === "voice" && (
            <section className="space-y-4 max-w-md w-full mx-auto px-2 py-1 text-center animate-enter">
              <div className="flex justify-center gap-2.5 overflow-x-auto py-1">
                {pendingPhotos.map((url, i) => (
                  <div key={i} className="p-1.5 bg-white border-2 border-[#141414] shadow-[3px_3px_0_#141414] rounded-xl shrink-0">
                    <img
                      decoding="async"
                      src={url}
                      alt={`Hasil ${i + 1}`}
                      className="max-h-[30vh] rounded-lg block"
                    />
                  </div>
                ))}
              </div>

              <div className="y2k-card rounded-[26px] p-4 sm:p-5 space-y-3 max-w-sm mx-auto">
                <div>
                  <h2 className="text-xl italic uppercase text-[#E84C88]">
                    UNTUK MEMPELAI
                  </h2>
                  <p className="text-xs text-[#4B5563]">
                    Sampaikan harapan terbaikmu (opsional)
                  </p>
                </div>

                <input
                  type="text"
                  maxLength={90}
                  value={wishNote}
                  onChange={(e) => setWishNote(e.target.value)}
                  placeholder="Tulis ucapan singkat..."
                  className="w-full px-4 py-3 rounded-full bg-[#FDFDFB] text-[#141414] placeholder:text-[#9CA3AF] border-2 border-[#141414] text-xs text-center focus:outline-none"
                />

                <div className="py-1 flex flex-col items-center justify-center space-y-1.5 select-none">
                  {!audioDataUrl ? (
                    <>
                      <span className="px-2.5 py-0.5 rounded-full bg-[#FCE94F] border border-[#141414] text-[11px]">
                        00:{recordSeconds.toString().padStart(2, "0")}
                      </span>
                      <button
                        type="button"
                        onClick={() => (isRecording ? stopRecording() : startRecording())}
                        aria-label={isRecording ? "Hentikan Rekaman" : "Rekam Pesan Suara"}
                        className={`w-14 h-14 rounded-full border-2 border-[#141414] shadow-[3px_3px_0_#141414] flex items-center justify-center transition cursor-pointer ${
                          isRecording ? "bg-[#E84C88] scale-110 animate-pulse" : "bg-[#B8F83B] hover:scale-105"
                        }`}
                      >
                        <IconMic className="w-6 h-6 text-[#141414]" />
                      </button>
                      <p className="text-[11px] text-[#4B5563]">
                        {isRecording ? "Ketuk untuk selesai merekam" : "Ketuk untuk rekam suara (maks 15d)"}
                      </p>
                    </>
                  ) : (
                    <div className="w-full space-y-1.5">
                      <div className="flex items-center gap-3 px-3 py-2 rounded-full bg-[#B8F83B] border-2 border-[#141414]">
                        <audio src={audioDataUrl} controls className="w-full h-7" />
                      </div>
                      <button
                        type="button"
                        onClick={() => setAudioDataUrl("")}
                        className="text-xs uppercase underline text-[#E84C88] cursor-pointer"
                      >
                        REKAM ULANG
                      </button>
                    </div>
                  )}
                </div>

                {uploadError && (
                  <p className="text-xs text-[#E84C88] text-center break-words">{uploadError}</p>
                )}

                <div className="pt-1 space-y-2">
                  <button
                    type="button"
                    disabled={isUploading}
                    onClick={handlePublishMemory}
                    className="w-full btn-y2k-coral rounded-full py-2.5 pl-5 pr-2.5 flex items-center justify-between cursor-pointer"
                  >
                    <span className="text-xs uppercase tracking-wider">Finish &amp; Print</span>
                    <span className="w-8 h-8 rounded-full bg-white text-[#141414] border-2 border-[#141414] flex items-center justify-center">
                      <IconArrowRight className="w-4 h-4" />
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setView(activeMode === "frame" ? "frame-booth" : "moment-cam")}
                    className="block mx-auto text-xs uppercase underline text-[#3B49DF] pt-1 cursor-pointer"
                  >
                    ULANGI FOTO
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* STEP 5: ANIMASI MESIN PRINT */}
          {view === "printing" && (
            <section className="flex flex-col items-center justify-center min-h-[64dvh] max-w-md w-full mx-auto px-4 text-center space-y-6 animate-enter select-none">
              <div className="relative w-72 flex flex-col items-center">
                <div className="relative z-20 w-72 h-14 rounded-2xl bg-[#141414] border-2 border-[#141414] shadow-[4px_4px_0_#3B49DF] flex flex-col justify-between px-4 py-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#B8F83B] animate-pulse" />
                      <span className="w-2.5 h-2.5 rounded-full bg-[#E84C88]" />
                    </div>
                    <span className="w-10 h-1.5 rounded-full bg-white/30" />
                  </div>
                  <div className="w-full h-2 rounded-full bg-black border-b border-white/20" />
                </div>

                <div className="relative z-10 -mt-2 overflow-hidden">
                  {pendingPhotos[0] && (
                    <img
                      src={pendingPhotos[0]}
                      alt="Mencetak momen"
                      className="w-48 max-h-80 object-contain rounded-none block mx-auto animate-[printSlideOut_2s_ease-out_forwards]"
                    />
                  )}
                </div>
              </div>

              <div className="y2k-card-sm rounded-2xl px-5 py-3 space-y-1">
                <p className="text-base italic text-[#E84C88]">
                  Mencetak momen...
                </p>
                <p className="text-xs text-[#141414]">
                  Menyimpan ke Dinding Kenangan ({uploadProgressPct}%)
                </p>
              </div>
            </section>
          )}

          {/* STEP 6: TERSIMPAN & SHARE KE INSTAGRAM ("YAAS!") */}
          {view === "result" && (
            <section className="text-center space-y-4 max-w-md w-full mx-auto px-2 py-1 animate-enter">
              <div className="space-y-1">
                <span className="inline-block -rotate-2 px-3.5 py-0.5 rounded-full bg-[#FCE94F] border-2 border-[#141414] shadow-[2px_2px_0_#141414] text-sm italic text-[#E84C88]">
                  YAAS! TERSIMPAN
                </span>
                <h2 className="text-2xl italic text-[#141414] truncate">
                  Terima Kasih, {guestName}
                </h2>
              </div>

              <div className="flex justify-center gap-2.5 overflow-x-auto py-1">
                {pendingPhotos.map((url, idx) => (
                  <div key={idx} className="p-1.5 bg-white border-2 border-[#141414] shadow-[4px_4px_0_#141414] rounded-xl shrink-0">
                    <img
                      decoding="async"
                      src={url}
                      alt={`Hasil ${idx + 1}`}
                      className="max-h-[36vh] rounded-lg block"
                    />
                  </div>
                ))}
              </div>

              <div className="flex flex-col gap-2.5 max-w-xs w-full mx-auto">
                {pendingPhotos[0] && (
                  <>
                    <button
                      type="button"
                      onClick={() => shareToSocial(pendingPhotos[0])}
                      className="w-full btn-y2k-coral rounded-full py-2.5 pl-5 pr-2.5 flex items-center justify-between cursor-pointer"
                    >
                      <span className="text-xs uppercase tracking-wider">Bagikan ke Instagram</span>
                      <span className="w-7 h-7 rounded-full bg-white text-[#141414] border-2 border-[#141414] flex items-center justify-center">
                        <IconArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadToDevice(pendingPhotos[0], guestName, "result_primary")}
                      className="relative w-full btn-y2k-lime rounded-full py-2.5 px-4 text-xs uppercase tracking-wider cursor-pointer overflow-hidden"
                    >
                      {downloadPctById["result_primary"] !== undefined
                        ? `Menyimpan... ${downloadPctById["result_primary"]}%`
                        : "Simpan ke Galeri"}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setView("home")}
                  className="w-full btn-y2k-indigo rounded-full py-2.5 pl-5 pr-2.5 flex items-center justify-between cursor-pointer"
                >
                  <span className="text-xs uppercase tracking-wider">Lihat Dinding Kenangan</span>
                  <span className="w-7 h-7 rounded-full bg-white text-[#141414] border-2 border-[#141414] flex items-center justify-center">
                    <IconArrowRight className="w-3.5 h-3.5" />
                  </span>
                </button>
              </div>
            </section>
          )}
        </div>
      </main>

      {/* Bilah Aksi Mengambang di Bawah (Dinding Kenangan) */}
      {isWallHome && event.event_package !== "monitoring_live" && (
        <div
          style={{ paddingBottom: "max(0.95rem, env(safe-area-inset-bottom))" }}
          className="fixed bottom-0 inset-x-0 z-40 pointer-events-none px-4 pt-2"
        >
          <div className="pointer-events-auto max-w-sm mx-auto flex items-center justify-center gap-2.5">
            <button
              type="button"
              disabled={isFrameLimitReached}
              onClick={handleOpenFrameBooth}
              className="flex-1 btn-y2k-coral rounded-full py-2.5 pl-4 pr-2 flex items-center justify-between gap-2 disabled:opacity-45 cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5 text-xs uppercase">
                <IconFrame className="w-4 h-4 text-[#141414] shrink-0" />
                <span>{!isFrameLimitReached ? "Photobooth" : "Penuh"}</span>
              </span>
              <span className="w-7 h-7 rounded-full bg-white text-[#141414] border-2 border-[#141414] flex items-center justify-center shrink-0">
                <IconArrowRight className="w-3.5 h-3.5" />
              </span>
            </button>

            <button
              type="button"
              disabled={isMomentLimitReached}
              onClick={handleOpenMomentCam}
              className="flex-1 btn-y2k-indigo rounded-full py-2.5 pl-4 pr-2 flex items-center justify-between gap-2 disabled:opacity-45 cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5 text-xs uppercase">
                <IconCamera className="w-4 h-4 text-[#141414] shrink-0" />
                <span>{!isMomentLimitReached ? "Moment" : "Penuh"}</span>
              </span>
              <span className="w-7 h-7 rounded-full bg-white text-[#141414] border-2 border-[#141414] flex items-center justify-center shrink-0">
                <IconArrowRight className="w-3.5 h-3.5" />
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Modal Detail Kenangan di Dinding Kenangan */}
      {selectedAlbum && (() => {
        const totalSlides = selectedAlbum.items.length;
        const currentSlide =
          selectedAlbum.items[Math.min(activeSlideIdx, Math.max(0, totalSlides - 1))] ||
          selectedAlbum.items[0];
        const isAudioPlaying = playingAudioId === selectedAlbum.groupKey;
        const slideDownloadPct = currentSlide
          ? downloadPctById[`slide_${currentSlide.id}`]
          : undefined;

        const handleDownloadSelected = async () => {
          if (!selectedAlbum.isMine || !currentSlide) return;
          if (slideDownloadPct !== undefined) {
            cancelDownloadById(`slide_${currentSlide.id}`);
            return;
          }
          const suffix = totalSlides > 1 ? `_${activeSlideIdx + 1}` : "";
          await downloadToDevice(
            currentSlide.photo_url,
            `${selectedAlbum.guest_name}${suffix}`,
            `slide_${currentSlide.id}`
          );
        };

        const handleDeleteOwnedSlide = async () => {
          if (!selectedAlbum.isMine || !currentSlide || isDeletingMemory) return;
          if (confirmDeleteId !== currentSlide.id) {
            setConfirmDeleteId(currentSlide.id);
            return;
          }
          setIsDeletingMemory(true);
          try {
            await deleteDoc(doc(db, "memories", currentSlide.id));
            setMemories((prev) => prev.filter((m) => m.id !== currentSlide.id));
            setOwnedIds((prev) => {
              const updated = prev.filter((id) => id !== currentSlide.id);
              try {
                localStorage.setItem(`owned_${event.id}`, JSON.stringify(updated));
              } catch {}
              return updated;
            });

            setConfirmDeleteId(null);
            if (totalSlides <= 1) {
              setSelectedAlbumKey(null);
            } else {
              setActiveSlideIdx((prev) => Math.max(0, Math.min(prev, totalSlides - 2)));
            }
          } catch (err) {
            console.error("Gagal menghapus kenangan:", err);
          } finally {
            setIsDeletingMemory(false);
          }
        };

        return (
          <div
            onClick={() => {
              if (audioPlayerRef.current) {
                audioPlayerRef.current.pause();
                setPlayingAudioId(null);
              }
              setConfirmDeleteId(null);
              setSelectedAlbumKey(null);
            }}
            className="fixed inset-0 z-[120] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-md y2k-card y2k-grid-paper text-[#141414] rounded-[28px] overflow-hidden my-auto"
            >
              <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3 bg-[#B8F83B] border-b-2 border-[#141414]">
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-wider text-[#3B49DF]">
                    {selectedAlbum.memory_type === "frame" ? "Studio Photobooth" : "Moment Tamu"}
                  </p>
                  <h3 className="text-lg italic text-[#141414] truncate">
                    {selectedAlbum.guest_name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (audioPlayerRef.current) {
                      audioPlayerRef.current.pause();
                      setPlayingAudioId(null);
                    }
                    setSelectedAlbumKey(null);
                  }}
                  aria-label="Tutup"
                  className="btn-y2k-white px-3.5 py-1 rounded-full text-xs cursor-pointer shrink-0"
                >
                  Tutup
                </button>
              </div>

              <div className="relative bg-white border-b-2 border-[#141414] flex items-center justify-center max-h-[50vh] overflow-hidden p-3">
                {currentSlide && (
                  <img
                    src={getModalPreviewUrl(currentSlide)}
                    alt={selectedAlbum.guest_name}
                    draggable={false}
                    onContextMenu={(e) => {
                      if (!selectedAlbum.isMine) e.preventDefault();
                    }}
                    style={!selectedAlbum.isMine ? { WebkitTouchCallout: "none" } : undefined}
                    className={`w-full h-auto max-h-[46vh] object-contain rounded-xl border-2 border-[#141414] block select-none ${
                      !selectedAlbum.isMine ? "pointer-events-none" : ""
                    }`}
                  />
                )}

                {totalSlides > 1 && (
                  <div className="absolute inset-x-4 bottom-4 flex items-center justify-between pointer-events-none">
                    <button
                      type="button"
                      onClick={() =>
                        setActiveSlideIdx((prev) => (prev - 1 + totalSlides) % totalSlides)
                      }
                      className="pointer-events-auto btn-y2k-white px-3 py-1 rounded-full text-xs cursor-pointer"
                    >
                      ‹ Prev
                    </button>
                    <span className="px-3 py-1 rounded-full bg-[#FCE94F] border-2 border-[#141414] text-xs">
                      {activeSlideIdx + 1} / {totalSlides}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setActiveSlideIdx((prev) => (prev + 1) % totalSlides)
                      }
                      className="pointer-events-auto btn-y2k-white px-3 py-1 rounded-full text-xs cursor-pointer"
                    >
                      Next ›
                    </button>
                  </div>
                )}
              </div>

              <div className="p-4 sm:p-5 space-y-3">
                {selectedAlbum.wish_note ? (
                  <div className="p-3.5 rounded-2xl bg-[#FCE94F] border-2 border-[#141414] shadow-[2px_2px_0_#141414] space-y-0.5">
                    <p className="text-[10px] uppercase tracking-wider text-[#E84C88]">
                      Pesan &amp; Kesan
                    </p>
                    <p className="text-sm text-[#141414] leading-snug break-words">
                      “{selectedAlbum.wish_note}”
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-[#6B7280] text-center">
                    Tidak ada pesan tertulis pada kenangan ini.
                  </p>
                )}

                {selectedAlbum.audio_url && (
                  <button
                    type="button"
                    onClick={(e) => toggleAudioPreview(selectedAlbum, e)}
                    className={`w-full flex items-center justify-between px-4 py-3 rounded-full border-2 border-[#141414] shadow-[3px_3px_0_#141414] cursor-pointer ${
                      isAudioPlaying
                        ? "bg-[#E84C88] text-white"
                        : "bg-[#B8F83B] text-[#141414]"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <IconMic className="w-4 h-4 text-[#141414]" />
                      <span className="text-xs uppercase">
                        {isAudioPlaying ? "Memutar Pesan Suara..." : "Dengarkan Pesan Suara"}
                      </span>
                    </div>
                    <span className="text-[11px] uppercase px-3 py-0.5 rounded-full bg-white text-[#141414] border border-[#141414]">
                      {isAudioPlaying ? "Jeda" : "Putar"}
                    </span>
                  </button>
                )}

                <div className="flex flex-col gap-2 pt-1">
                  {selectedAlbum.isMine ? (
                    <button
                      type="button"
                      onClick={handleDownloadSelected}
                      className="relative w-full btn-y2k-coral py-3 px-5 rounded-full text-xs uppercase tracking-wider cursor-pointer overflow-hidden"
                    >
                      {slideDownloadPct !== undefined && (
                        <span
                          className="absolute inset-y-0 left-0 bg-black/20 transition-all duration-150"
                          style={{ width: `${slideDownloadPct}%` }}
                        />
                      )}
                      <span className="relative z-10">
                        {slideDownloadPct !== undefined
                          ? slideDownloadPct >= 100
                            ? "Tersimpan • 100%"
                            : `Mengunduh HD... ${slideDownloadPct}%`
                          : "Simpan Foto ke Galeri (HD)"}
                      </span>
                    </button>
                  ) : (
                    <p className="text-[11px] text-[#6B7280] text-center py-1">
                      Hanya pemilik foto yang dapat mengunduh atau menghapus kenangan ini.
                    </p>
                  )}

                  {selectedAlbum.isMine && currentSlide && (
                    <button
                      type="button"
                      disabled={isDeletingMemory}
                      onClick={handleDeleteOwnedSlide}
                      className={`w-full py-2.5 px-5 rounded-full text-xs uppercase tracking-wider border-2 border-[#141414] cursor-pointer ${
                        confirmDeleteId === currentSlide.id
                          ? "bg-[#E84C88] text-white shadow-[2px_2px_0_#141414]"
                          : "bg-white text-[#E84C88]"
                      } disabled:opacity-50`}
                    >
                      {isDeletingMemory
                        ? "Menghapus Foto..."
                        : confirmDeleteId === currentSlide.id
                        ? totalSlides > 1
                          ? "Ketuk Lagi untuk Hapus Slide Ini"
                          : "Ketuk Lagi untuk Hapus Foto"
                        : totalSlides > 1
                        ? "Hapus Slide Ini"
                        : "Hapus Foto Ini"}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { collection, query, where, getDocs, limit, onSnapshot } from "firebase/firestore";
import { db, MemoryItem, EventData } from "@/lib/firebase";
import { getGridPreviewUrl, getModalPreviewUrl } from "@/lib/imagePreview";
import { CircularProgressLoader } from "@/components/CircularProgressLoader";
import { IconCamera } from "@/components/LuxuryIcons";

interface LiveAlbumRepresentative {
  groupKey: string;
  memory_type: "frame" | "moment";
  guest_name: string;
  wish_note?: string;
  items: MemoryItem[];
  created_at: number;
}

export default function LiveWallPage() {
  return (
    <Suspense
      fallback={
        <div className="h-screen paper-grain text-[#1C1917] flex items-center justify-center select-none">
          <p className="text-xs uppercase tracking-[0.3em] text-[#8C7A63]">
            Memuat Dinding Kenangan...
          </p>
        </div>
      }
    >
      <LiveWallContent />
    </Suspense>
  );
}

function LiveWallContent() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;

  const [event, setEvent] = useState<EventData | null>(null);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [incomingAlbum, setIncomingAlbum] = useState<LiveAlbumRepresentative | null>(null);
  const [justSettledKey, setJustSettledKey] = useState<string | null>(null);
  const [wishIndex, setWishIndex] = useState(0);
  const [joinUrl, setJoinUrl] = useState("");
  const [downloadUrl, setDownloadUrl] = useState("");
  const [autoDarkBg, setAutoDarkBg] = useState<boolean>(false);
  const [isLoadingWall, setIsLoadingWall] = useState<boolean>(true);

  const knownIdsRef = useRef<Set<string>>(new Set());
  const isInitialLoadRef = useRef<boolean>(true);

  useEffect(() => {
    if (!slug) return;
    setJoinUrl(`${window.location.origin}/${slug}?join=1`);
    setDownloadUrl(`${window.location.origin}/${slug}/download`);

    try {
      const cachedEv = sessionStorage.getItem(`kisah_event_${slug}`);
      if (cachedEv) setEvent(JSON.parse(cachedEv));
      const cachedWall = sessionStorage.getItem(`kisah_live_${slug}`);
      if (cachedWall) {
        const parsed = JSON.parse(cachedWall);
        if (Array.isArray(parsed) && parsed.length > 0) {
          parsed.forEach((it: MemoryItem) => knownIdsRef.current.add(it.id));
          setMemories(parsed);
          setIsLoadingWall(false);
        }
      }
    } catch {}

    const qEvent = query(collection(db, "events"), where("slug", "==", slug));
    getDocs(qEvent).then((snap) => {
      if (!snap.empty) {
        const d = snap.docs[0];
        const ev = { id: d.id, ...(d.data() as Omit<EventData, "id">) };
        setEvent(ev);
        try {
          sessionStorage.setItem(`kisah_event_${slug}`, JSON.stringify(ev));
        } catch {}

        const liveConstraints = [
          where("event_id", "==", ev.id),
          where("is_visible", "==", true),
        ];

        // Tahap 1: Muat 24 foto pertama instan (<0.3s) ke layar Live Venue
        getDocs(query(collection(db, "memories"), ...liveConstraints, limit(24)))
          .then((fastSnap) => {
            if (fastSnap.empty) return;
            const fastList = fastSnap.docs.map((m) => ({
              id: m.id,
              ...(m.data() as Omit<MemoryItem, "id">),
            }));
            fastList.sort((a, b) => (a.created_at || 0) - (b.created_at || 0));
            fastList.forEach((it) => knownIdsRef.current.add(it.id));
            setMemories((prev) => (prev.length > fastList.length ? prev : fastList));
            setIsLoadingWall(false);
          })
          .catch(() => {});

        // Tahap 2: Sinkronisasi penuh & notifikasi foto baru real-time
        const qMem = query(collection(db, "memories"), ...liveConstraints);
        onSnapshot(qMem, (memSnap) => {
          const list = memSnap.docs.map((m) => ({
            id: m.id,
            ...(m.data() as Omit<MemoryItem, "id">),
          }));
          list.sort((a, b) => (a.created_at || 0) - (b.created_at || 0));

          if (isInitialLoadRef.current) {
            list.forEach((item) => knownIdsRef.current.add(item.id));
            isInitialLoadRef.current = false;
            setMemories(list);
            setIsLoadingWall(false);
            try {
              sessionStorage.setItem(`kisah_live_${slug}`, JSON.stringify(list.slice(-20)));
            } catch {}
            return;
          }

          const newestItem = list.find((item) => !knownIdsRef.current.has(item.id));
          list.forEach((item) => knownIdsRef.current.add(item.id));

          if (newestItem) {
            const ownerKey =
              newestItem.memory_type === "moment"
                ? newestItem.guest_token
                  ? `moment_${newestItem.guest_token}`
                  : `moment_${newestItem.guest_name.trim().toLowerCase()}`
                : `frame_${newestItem.id}`;

            const sameOwnerItems = list.filter((x) => {
              if (newestItem.memory_type === "moment" && x.memory_type === "moment") {
                const k = x.guest_token
                  ? `moment_${x.guest_token}`
                  : `moment_${x.guest_name.trim().toLowerCase()}`;
                return k === ownerKey;
              }
              return x.id === newestItem.id;
            });

            const rep: LiveAlbumRepresentative = {
              groupKey: ownerKey,
              memory_type: newestItem.memory_type || "frame",
              guest_name: newestItem.guest_name,
              wish_note: newestItem.wish_note,
              items: sameOwnerItems,
              created_at: newestItem.created_at,
            };

            setIncomingAlbum(rep);
            setTimeout(() => {
              setIncomingAlbum(null);
              setMemories(list);
              setJustSettledKey(ownerKey);
              setTimeout(() => setJustSettledKey(null), 1200);
            }, 4100);
          } else {
            setMemories(list);
          }
        });
      }
    });
  }, [slug]);

  useEffect(() => {
    if (!event?.bg_photo_url) {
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
  }, [event?.bg_photo_url, event?.bg_tone]);

  const albumList: LiveAlbumRepresentative[] = useMemo(() => {
    const cards: LiveAlbumRepresentative[] = [];
    const momentGroups = new Map<string, LiveAlbumRepresentative>();

    for (const item of memories) {
      if (item.memory_type === "moment") {
        const ownerKey = item.guest_token
          ? `moment_${item.guest_token}`
          : `moment_${item.guest_name.trim().toLowerCase()}`;

        const existing = momentGroups.get(ownerKey);
        if (existing) {
          existing.items.push(item);
          if (!existing.wish_note && item.wish_note) existing.wish_note = item.wish_note;
        } else {
          const card: LiveAlbumRepresentative = {
            groupKey: ownerKey,
            memory_type: "moment",
            guest_name: item.guest_name,
            wish_note: item.wish_note,
            items: [item],
            created_at: item.created_at,
          };
          momentGroups.set(ownerKey, card);
          cards.push(card);
        }
      } else {
        cards.push({
          groupKey: `frame_${item.id}`,
          memory_type: "frame",
          guest_name: item.guest_name,
          wish_note: item.wish_note,
          items: [item],
          created_at: item.created_at,
        });
      }
    }

    cards.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
    return cards;
  }, [memories]);

  const wishEntries = useMemo(
    () =>
      albumList.filter(
        (alb) => Boolean(alb.wish_note && alb.wish_note.trim().length > 0)
      ),
    [albumList]
  );

  useEffect(() => {
    if (wishEntries.length <= 1) return;
    const timer = setInterval(() => {
      setWishIndex((prev) => (prev + 1) % wishEntries.length);
    }, 6000);
    return () => clearInterval(timer);
  }, [wishEntries.length]);

  const activeWish =
    wishEntries.length > 0 ? wishEntries[wishIndex % wishEntries.length] : null;

  const getWallItemSizing = (count: number) => {
    if (count <= 6) {
      return {
        photoMaxH: "max-h-[26vh] sm:max-h-[30vh]",
        gapClass: "gap-3 sm:gap-6",
      };
    }
    if (count <= 14) {
      return {
        photoMaxH: "max-h-[20vh] sm:max-h-[22vh]",
        gapClass: "gap-2.5 sm:gap-4",
      };
    }
    if (count <= 26) {
      return {
        photoMaxH: "max-h-[15vh] sm:max-h-[16.5vh]",
        gapClass: "gap-2 sm:gap-3",
      };
    }
    if (count <= 42) {
      return {
        photoMaxH: "max-h-[12vh] sm:max-h-[13vh]",
        gapClass: "gap-1.5 sm:gap-2",
      };
    }
    return {
      photoMaxH: "max-h-[9.5vh] sm:max-h-[10.5vh]",
      gapClass: "gap-1.5",
    };
  };

  const sizing = getWallItemSizing(Math.max(albumList.length, 1));

  const activePackage = event?.event_package ?? "full";
  const showJoinQr = activePackage === "booth_live" || activePackage === "full";
  const showDownloadQr = true;

  const qrImageUrl =
    showJoinQr && joinUrl
      ? `https://api.qrserver.com/v1/create-qr-code/?size=540x540&margin=8&data=${encodeURIComponent(joinUrl)}`
      : "";

  const downloadQrImageUrl =
    showDownloadQr && downloadUrl
      ? `https://api.qrserver.com/v1/create-qr-code/?size=540x540&margin=8&data=${encodeURIComponent(downloadUrl)}`
      : "";

  const hasBgPhoto = Boolean(event?.bg_photo_url);
  const isDarkBg = hasBgPhoto && autoDarkBg;

  return (
    <main
      className={`relative h-screen w-screen paper-grain flex flex-col justify-between px-4 sm:px-8 pt-4 pb-44 sm:pb-36 overflow-hidden select-none ${
        isDarkBg ? "text-[#FAF8F4]" : "text-[#1C1917]"
      }`}
    >
      {/* Foto Prewedding Murni Tanpa Overlay Warna */}
      {hasBgPhoto && event?.bg_photo_url && (
        <div className="fixed inset-0 z-0 pointer-events-none">
          <img
                      decoding="async"
            src={event.bg_photo_url}
            alt={event.couple_name}
            className="w-full h-full object-cover"
          />
        </div>
      )}

      {/* Header Kaligrafi Ringkas di Atas */}
      <header className="relative z-10 text-center space-y-0.5 shrink-0 px-2">
        <p
          className={`text-[9px] sm:text-[11px] uppercase tracking-[0.26em] truncate ${
            isDarkBg
              ? "text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]"
              : "text-[#1C1917] drop-shadow-[0_1px_4px_rgba(255,255,255,0.95)]"
          }`}
        >
          {event?.event_date} {event?.venue ? `— ${event.venue}` : ""}
        </p>
        <h1
          className={`text-2xl sm:text-4xl lg:text-5xl font-semibold tracking-tight truncate ${
            isDarkBg
              ? "text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)]"
              : "text-[#1C1917] drop-shadow-[0_1px_8px_rgba(255,255,255,0.95)]"
          }`}
        >
          {event?.couple_name || "Our Memory Wall"}
        </h1>
      </header>

      {/* OVERLAY TENGAH: FOTO/FRAME BARU MUNCUL UTUH DI TENGAH */}
      {incomingAlbum && incomingAlbum.items[0] && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs pointer-events-none p-5">
          <div className="animate-center-arrival flex flex-col items-center gap-3 max-w-full">
            <div className="relative flex items-center justify-center">
              {incomingAlbum.items.length > 1 && incomingAlbum.items[1] && (
                <img
                      decoding="async"
                  src={getModalPreviewUrl(incomingAlbum.items[1])}
                  alt=""
                  className="absolute max-h-[50vh] w-auto object-contain rounded-none translate-x-3 translate-y-3 rotate-3 opacity-85 shadow-lg"
                />
              )}
              <img
                      decoding="async"
                src={getModalPreviewUrl(incomingAlbum.items[0])}
                alt={incomingAlbum.guest_name}
                className="relative z-10 max-h-[52vh] max-w-[82vw] w-auto object-contain rounded-none shadow-[0_28px_70px_rgba(0,0,0,0.42)] block"
              />
            </div>

            <div className="px-5 py-2 rounded-full bg-black/60 backdrop-blur-xl text-white text-xs shadow-xl flex items-center gap-2 border border-white/40 max-w-[88vw] overflow-hidden">
              <span className="w-1.5 h-1.5 rounded-full bg-[#C6B18E] animate-ping shrink-0" />
              <span className="font-semibold shrink-0">{incomingAlbum.guest_name}</span>
              {incomingAlbum.wish_note && (
                <span className="text-white/85 truncate min-w-0">
                  — “{incomingAlbum.wish_note}”
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* DINDING UTAMA CLEAN: TANPA GARIS PUTUS-PUTUS, MURNI FOTO & BINGKAI TAMU */}
      <section className="relative z-10 flex-1 flex items-center justify-center w-full py-2 overflow-hidden">
        {isLoadingWall && (
          <div className="flex justify-center">
            <CircularProgressLoader
              percent={70}
              label="Menyiapkan Live Wall..."
              dark={isDarkBg}
            />
          </div>
        )}
        {!isLoadingWall && albumList.length > 0 && (
          <div
            className={`flex flex-wrap justify-center items-center content-center ${sizing.gapClass} max-w-7xl mx-auto w-full px-1`}
          >
            {albumList.map((alb) => {
              const cover = alb.items[0];
              const isMoment = alb.memory_type === "moment";
              const isSettling = justSettledKey === alb.groupKey;

              return (
                <div
                  key={alb.groupKey}
                  className={`relative flex flex-col items-center justify-center shrink-0  ${
                    isSettling ? "animate-slot-settle z-20" : ""
                  }`}
                >
                  <div className="relative flex items-center justify-center">
                    {isMoment && alb.items.length > 1 && alb.items[1] && (
                      <img
                      decoding="async"
                        src={getGridPreviewUrl(alb.items[1])}
                        alt=""
                        className={`absolute ${sizing.photoMaxH} w-auto object-contain rounded-none translate-x-1.5 -translate-y-1.5 rotate-3 opacity-80 shadow-xs pointer-events-none`}
                      />
                    )}

                    <img
                      decoding="async"
                      src={getGridPreviewUrl(cover)}
                      alt={alb.guest_name}
                      className={`relative z-10 ${sizing.photoMaxH} w-auto object-contain rounded-none shadow-[0_8px_20px_rgba(0,0,0,0.28)] block`}
                    />

                    {isMoment && alb.items.length > 1 && (
                      <span className="absolute top-1 right-1 z-20 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#1C1917]/85 text-[#FAF8F4] text-[8px]">
                        <IconCamera className="w-2 h-2" />
                        <span>{alb.items.length}</span>
                      </span>
                    )}
                  </div>

                  <p
                    className={`text-[9px] font-semibold truncate max-w-[96px] sm:max-w-[110px] pt-1 text-center ${
                      isDarkBg
                        ? "text-white drop-shadow-[0_1px_5px_rgba(0,0,0,0.9)]"
                        : "text-[#1C1917] drop-shadow-[0_1px_4px_rgba(255,255,255,0.95)]"
                    }`}
                  >
                    {alb.guest_name}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* DUA KARTU TERPISAH KIRI & KANAN (GRADIENT TRANSPARAN + OUTLINE ROUNDED, AMAN DI HP & DESKTOP) */}
      <div className="fixed bottom-8 sm:bottom-12 inset-x-4 sm:inset-x-10 z-30 flex flex-col sm:flex-row items-stretch sm:items-end justify-between gap-2.5 sm:gap-4 pointer-events-none max-w-6xl mx-auto">
        {/* KIRI: Dua Kartu QR dengan Deskripsi & Cara Penggunaan Singkat */}
        <div className="flex flex-col sm:flex-row items-stretch gap-2.5 sm:gap-3.5 min-w-0 max-w-3xl">
          {qrImageUrl && (
            <div
              className={`flex-1 flex items-center gap-3 p-3 pr-4 rounded-[28px] backdrop-blur-xl border shadow-[0_16px_40px_rgba(0,0,0,0.2)] overflow-hidden min-w-0 ${
                isDarkBg
                  ? "bg-gradient-to-br from-white/25 via-white/12 to-transparent border-white/45 text-white"
                  : "bg-gradient-to-br from-white/85 via-white/55 to-white/30 border-[#1C1917]/25 text-[#1C1917]"
              }`}
            >
              <img
                decoding="async"
                src={qrImageUrl}
                alt="Scan QR Ikut Berfoto"
                className="w-24 h-24 sm:w-28 sm:h-28 md:w-32 md:h-32 rounded-2xl block bg-white p-1.5 shadow-md shrink-0"
              />
              <div className="text-left space-y-1 min-w-0">
                <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#1C1917] text-[#FAF8F4] text-[9px] uppercase tracking-[0.18em] font-semibold">
                  1 • Berfoto &amp; Ucapan
                </span>
                <p className="text-sm sm:text-base font-bold leading-snug">
                  Ikut Berfoto
                </p>
                <p className="text-[10px] sm:text-xs opacity-90 leading-snug">
                  Scan kamera HP → pilih Photobooth/Moment → foto tampil di layar.
                </p>
              </div>
            </div>
          )}

          {downloadQrImageUrl && (
            <div
              className={`flex-1 flex items-center gap-3 p-3 pr-4 rounded-[28px] backdrop-blur-xl border shadow-[0_16px_40px_rgba(0,0,0,0.2)] overflow-hidden min-w-0 ${
                isDarkBg
                  ? "bg-gradient-to-br from-white/25 via-white/12 to-transparent border-white/45 text-white"
                  : "bg-gradient-to-br from-white/85 via-white/55 to-white/30 border-[#1C1917]/25 text-[#1C1917]"
              }`}
            >
              <img
                decoding="async"
                src={downloadQrImageUrl}
                alt="Scan QR Download Foto"
                className="w-24 h-24 sm:w-28 sm:h-28 md:w-32 md:h-32 rounded-2xl block bg-white p-1.5 shadow-md shrink-0"
              />
              <div className="text-left space-y-1 min-w-0">
                <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#C6B18E] text-[#1C1917] font-bold text-[9px] uppercase tracking-[0.18em]">
                  {showJoinQr ? "2 • Simpan Galeri" : "Scan • Simpan Galeri"}
                </span>
                <p className="text-sm sm:text-base font-bold leading-snug">
                  Download Foto
                </p>
                <p className="text-[10px] sm:text-xs opacity-90 leading-snug">
                  Scan kamera HP → cari &amp; ketuk foto Anda → simpan ke galeri HP.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* KANAN: Kartu Pesan & Kesan Tamu */}
        <div
          className={`w-full sm:flex-1 sm:max-w-md px-4 sm:px-5 py-2.5 sm:py-3 rounded-[26px] backdrop-blur-xl border shadow-[0_16px_40px_rgba(0,0,0,0.18)] overflow-hidden min-w-0 ${
            isDarkBg
              ? "bg-gradient-to-bl from-white/25 via-white/10 to-transparent border-white/45 text-white"
              : "bg-gradient-to-bl from-white/70 via-white/35 to-white/15 border-[#1C1917]/25 text-[#1C1917]"
          }`}
        >
          {activeWish ? (
            <div
              key={`${activeWish.groupKey}-${wishIndex}`}
              className="animate-wish-float text-left space-y-0.5 min-w-0"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="w-1.5 h-1.5 rounded-full bg-[#C6B18E] shrink-0" />
                <p className="text-[9px] uppercase tracking-[0.2em] opacity-85 font-semibold truncate">
                  Pesan &amp; Kesan ({(wishIndex % wishEntries.length) + 1}/{wishEntries.length})
                </p>
              </div>
              <p className="text-xs sm:text-sm font-semibold truncate">
                {activeWish.guest_name}
              </p>
              <p className="text-[11px] sm:text-sm opacity-95 line-clamp-2 break-words leading-snug">
                “{activeWish.wish_note}”
              </p>
            </div>
          ) : (
            <div className="text-left space-y-0.5 min-w-0">
              <p className="text-[9px] uppercase tracking-[0.2em] opacity-85 font-semibold truncate">
                Pesan &amp; Kesan Tamu
              </p>
              <p className="text-xs sm:text-sm font-semibold truncate">
                Abadikan &amp; Tempel Momen Anda
              </p>
              <p className="text-[10px] sm:text-[11px] opacity-85 line-clamp-2 break-words">
                Pindai QR untuk berfoto &amp; menulis ucapan.
              </p>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

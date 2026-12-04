"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { collection, query, where, getDocs, onSnapshot } from "firebase/firestore";
import { db, MemoryItem, EventData } from "@/lib/firebase";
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
  const [autoDarkBg, setAutoDarkBg] = useState<boolean>(false);

  const knownIdsRef = useRef<Set<string>>(new Set());
  const isInitialLoadRef = useRef<boolean>(true);

  useEffect(() => {
    if (!slug) return;
    setJoinUrl(`${window.location.origin}/${slug}`);

    const qEvent = query(collection(db, "events"), where("slug", "==", slug));
    getDocs(qEvent).then((snap) => {
      if (!snap.empty) {
        const d = snap.docs[0];
        const ev = { id: d.id, ...(d.data() as Omit<EventData, "id">) };
        setEvent(ev);

        const qMem = query(
          collection(db, "memories"),
          where("event_id", "==", ev.id),
          where("is_visible", "==", true)
        );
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

  // Deteksi kecerahan foto prewedding agar warna teks & overlay di Live Venue kontras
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
        photoMaxH: "max-h-[30vh]",
        slotClass: "w-28 sm:w-36 h-[24vh]",
        gapClass: "gap-4 sm:gap-6",
      };
    }
    if (count <= 14) {
      return {
        photoMaxH: "max-h-[22vh]",
        slotClass: "w-24 sm:w-28 h-[19vh]",
        gapClass: "gap-3 sm:gap-4",
      };
    }
    if (count <= 26) {
      return {
        photoMaxH: "max-h-[16.5vh]",
        slotClass: "w-20 sm:w-24 h-[15vh]",
        gapClass: "gap-2.5 sm:gap-3",
      };
    }
    if (count <= 42) {
      return {
        photoMaxH: "max-h-[13vh]",
        slotClass: "w-16 sm:w-20 h-[12vh]",
        gapClass: "gap-2",
      };
    }
    return {
      photoMaxH: "max-h-[10.5vh]",
      slotClass: "w-14 sm:w-16 h-[10vh]",
      gapClass: "gap-1.5",
    };
  };

  const minSlots = Math.max(albumList.length + (incomingAlbum ? 1 : 0), 10);
  const emptySlotCount = Math.max(0, minSlots - albumList.length);
  const sizing = getWallItemSizing(minSlots);

  const qrImageUrl = joinUrl
    ? `https://api.qrserver.com/v1/create-qr-code/?size=360x360&data=${encodeURIComponent(joinUrl)}`
    : "";

  const hasBgPhoto = Boolean(event?.bg_photo_url);
  const isDarkBg = hasBgPhoto && autoDarkBg;

  return (
    <main
      className={`relative h-screen w-screen paper-grain flex flex-col justify-between px-4 sm:px-8 pt-4 pb-28 overflow-hidden select-none ${
        isDarkBg ? "text-[#FAF8F4]" : "text-[#1C1917]"
      }`}
    >
      {/* Latar Belakang Foto Prewedding Jika Sudah Diunggah di Admin */}
      {hasBgPhoto && event?.bg_photo_url && (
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

      {/* Header Kaligrafi Ringkas di Atas */}
      <header className="relative z-10 text-center space-y-0.5 shrink-0">
        <p
          className={`text-[9px] sm:text-[11px] uppercase tracking-[0.28em] ${
            isDarkBg
              ? "text-white/85 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]"
              : "text-[#8C7A63] drop-shadow-[0_1px_2px_rgba(255,255,255,0.9)]"
          }`}
        >
          {event?.event_date} {event?.venue ? `— ${event.venue}` : ""}
        </p>
        <h1
          className={`text-2xl sm:text-4xl lg:text-5xl font-semibold tracking-tight ${
            isDarkBg
              ? "text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.75)]"
              : "text-[#1C1917] drop-shadow-[0_1px_6px_rgba(255,255,255,0.95)]"
          }`}
        >
          {event?.couple_name || "Our Memory Wall"}
        </h1>
      </header>

      {/* OVERLAY TENGAH: FOTO/FRAME BARU MUNCUL UTUH DI TENGAH LALU MASUK KE SLOT */}
      {incomingAlbum && incomingAlbum.items[0] && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs pointer-events-none p-6">
          <div className="animate-center-arrival flex flex-col items-center gap-3">
            <div className="relative flex items-center justify-center">
              {incomingAlbum.items.length > 1 && incomingAlbum.items[1] && (
                <img
                  src={incomingAlbum.items[1].photo_url}
                  alt=""
                  className="absolute max-h-[54vh] w-auto object-contain rounded-none translate-x-3 translate-y-3 rotate-3 opacity-85 shadow-lg"
                />
              )}
              <img
                src={incomingAlbum.items[0].photo_url}
                alt={incomingAlbum.guest_name}
                className="relative z-10 max-h-[56vh] max-w-[85vw] w-auto object-contain rounded-none shadow-[0_28px_70px_rgba(0,0,0,0.42)] block"
              />
            </div>

            <div className="px-5 py-2 rounded-full bg-[#1C1917] text-[#FAF8F4] text-xs shadow-xl flex items-center gap-2 border border-white/15">
              <span className="w-1.5 h-1.5 rounded-full bg-[#C6B18E] animate-ping" />
              <span className="font-semibold">{incomingAlbum.guest_name}</span>
              {incomingAlbum.wish_note && (
                <span className="text-white/80 max-w-xs truncate">
                  — “{incomingAlbum.wish_note}”
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* DINDING UTAMA: SETIAP FOTO & FRAME TAMPIL UTUH 100% SEOLAH TERTEMPEL */}
      <section className="relative z-10 flex-1 flex items-center justify-center w-full py-2">
        <div
          className={`flex flex-wrap justify-center items-center content-center ${sizing.gapClass} max-w-7xl mx-auto w-full`}
        >
          {albumList.map((alb) => {
            const cover = alb.items[0];
            const isMoment = alb.memory_type === "moment";
            const isSettling = justSettledKey === alb.groupKey;

            return (
              <div
                key={alb.groupKey}
                className={`relative flex flex-col items-center justify-center shrink-0 transition-all duration-500 ${
                  isSettling ? "animate-slot-settle z-20" : ""
                }`}
              >
                <div className="relative flex items-center justify-center">
                  {isMoment && alb.items.length > 1 && alb.items[1] && (
                    <img
                      src={alb.items[1].photo_url}
                      alt=""
                      className={`absolute ${sizing.photoMaxH} w-auto object-contain rounded-none translate-x-1.5 -translate-y-1.5 rotate-3 opacity-80 shadow-xs pointer-events-none`}
                    />
                  )}

                  <img
                    src={cover.photo_url}
                    alt={alb.guest_name}
                    className={`relative z-10 ${sizing.photoMaxH} w-auto object-contain rounded-none shadow-[0_8px_20px_rgba(0,0,0,0.26)] block`}
                  />

                  {isMoment && alb.items.length > 1 && (
                    <span className="absolute top-1 right-1 z-20 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#1C1917]/80 text-[#FAF8F4] text-[8px]">
                      <IconCamera className="w-2 h-2" />
                      <span>{alb.items.length}</span>
                    </span>
                  )}
                </div>

                <p
                  className={`text-[9px] font-semibold truncate max-w-[110px] pt-1 text-center ${
                    isDarkBg
                      ? "text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]"
                      : "text-[#1C1917] drop-shadow-[0_1px_2px_rgba(255,255,255,0.9)]"
                  }`}
                >
                  {alb.guest_name}
                </p>
              </div>
            );
          })}

          {Array.from({ length: emptySlotCount }).map((_, idx) => (
            <div
              key={`empty-slot-${idx}`}
              className={`${sizing.slotClass} border border-dashed flex items-center justify-center shrink-0 backdrop-blur-[1px] ${
                isDarkBg
                  ? "border-white/30 bg-white/10"
                  : "border-[#C6B18E]/45 bg-white/40"
              }`}
            >
              <span
                className={`w-1 h-1 rounded-full ${
                  isDarkBg ? "bg-white/50" : "bg-[#C6B18E]/55"
                }`}
              />
            </div>
          ))}
        </div>
      </section>

      {/* DOCK MENGAMBANG TERPUSAT DI TENGAH BAWAH: QR CODE + UCAPAN TAMU JELAS */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 w-[94%] max-w-2xl pointer-events-none">
        <div className="bg-[#FAF8F4]/95 backdrop-blur-xl rounded-[28px] border border-[#C6B18E]/70 shadow-[0_20px_50px_rgba(0,0,0,0.28)] p-2.5 sm:p-3 flex items-center justify-between gap-3 sm:gap-4 text-[#1C1917]">
          {qrImageUrl && (
            <div className="flex items-center gap-2.5 sm:gap-3 shrink-0 bg-white p-1.5 pr-3 rounded-2xl border border-[#C6B18E]/40">
              <img
                src={qrImageUrl}
                alt="Scan QR"
                className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl block"
              />
              <div className="text-left leading-tight">
                <span className="inline-block px-2 py-0.5 rounded-full bg-[#1C1917] text-[#FAF8F4] text-[8px] uppercase tracking-[0.2em] mb-0.5">
                  Scan QR
                </span>
                <p className="text-xs sm:text-sm font-semibold text-[#1C1917]">
                  Ikut Berfoto
                </p>
                <p className="text-[9px] sm:text-[10px] text-[#786D5F] max-w-[125px] truncate">
                  {joinUrl.replace(/^https?:\/\//, "")}
                </p>
              </div>
            </div>
          )}

          <div className="flex-1 min-w-0 pr-2">
            {activeWish ? (
              <div
                key={`${activeWish.groupKey}-${wishIndex}`}
                className="animate-wish-float text-left space-y-0.5"
              >
                <div className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#C6B18E] shrink-0" />
                  <p className="text-[9px] uppercase tracking-[0.22em] text-[#8C7A63] font-semibold truncate">
                    Ucapan Tamu ({(wishIndex % wishEntries.length) + 1}/{wishEntries.length})
                  </p>
                </div>
                <p className="text-xs sm:text-sm font-semibold text-[#1C1917] truncate">
                  {activeWish.guest_name}
                </p>
                <p className="text-xs sm:text-sm text-[#3D362E] line-clamp-2 leading-snug">
                  “{activeWish.wish_note}”
                </p>
              </div>
            ) : (
              <div className="text-left space-y-0.5">
                <p className="text-[9px] uppercase tracking-[0.22em] text-[#8C7A63] font-semibold">
                  Dinding Kenangan Digital
                </p>
                <p className="text-xs sm:text-sm font-semibold text-[#1C1917]">
                  Abadikan &amp; Tempel Momen Anda
                </p>
                <p className="text-[11px] text-[#786D5F]">
                  Pindai kode QR di samping untuk berfoto &amp; mengirim ucapan.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

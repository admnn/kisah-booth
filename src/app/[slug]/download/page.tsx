"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { collection, query, where, getDocs, onSnapshot } from "firebase/firestore";
import { db, EventData, MemoryItem } from "@/lib/firebase";
import { IconArrowLeft, IconCamera } from "@/components/LuxuryIcons";

const BATCH_SIZE = 12;

export default function EventDownloadPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen paper-grain text-[#1C1917] flex items-center justify-center p-6 select-none">
          <div className="w-6 h-6 rounded-full border-2 border-[#C6B18E] border-t-[#1C1917] animate-spin" />
        </main>
      }
    >
      <EventDownloadContent />
    </Suspense>
  );
}

function EventDownloadContent() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;

  const [event, setEvent] = useState<EventData | null>(null);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [visibleCount, setVisibleCount] = useState<number>(BATCH_SIZE);

  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!slug) return;
    let unsubMemories: (() => void) | null = null;

    try {
      const cachedEv = sessionStorage.getItem(`kisah_event_${slug}`);
      if (cachedEv) {
        setEvent(JSON.parse(cachedEv));
        setLoading(false);
      }
    } catch {}

    (async () => {
      try {
        const qEvent = query(collection(db, "events"), where("slug", "==", slug));
        const snap = await getDocs(qEvent);
        if (snap.empty) {
          setNotFound(true);
          setLoading(false);
          return;
        }
        const docSnap = snap.docs[0];
        const ev = { id: docSnap.id, ...(docSnap.data() as Omit<EventData, "id">) };
        setEvent(ev);
        setLoading(false);
        try {
          sessionStorage.setItem(`kisah_event_${slug}`, JSON.stringify(ev));
        } catch {}

        const qMem = query(
          collection(db, "memories"),
          where("event_id", "==", ev.id),
          where("is_visible", "==", true)
        );
        unsubMemories = onSnapshot(qMem, (memSnap) => {
          const list: MemoryItem[] = memSnap.docs.map((m) => ({
            id: m.id,
            ...(m.data() as Omit<MemoryItem, "id">),
          }));
          list.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
          setMemories(list);
        });
      } catch {
        setNotFound(true);
        setLoading(false);
      }
    })();

    return () => {
      if (unsubMemories) unsubMemories();
    };
  }, [slug]);

  const filteredPhotos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return memories;
    return memories.filter((item) =>
      (item.guest_name || "").toLowerCase().includes(q)
    );
  }, [memories, searchQuery]);

  useEffect(() => {
    setVisibleCount(BATCH_SIZE);
  }, [searchQuery]);

  useEffect(() => {
    const target = loadMoreRef.current;
    if (!target) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setVisibleCount((prev) => Math.min(prev + BATCH_SIZE, filteredPhotos.length));
        }
      },
      { rootMargin: "400px" }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [filteredPhotos.length]);

  const displayedPhotos = useMemo(
    () => filteredPhotos.slice(0, visibleCount),
    [filteredPhotos, visibleCount]
  );

  const handleDownloadPhoto = async (item: MemoryItem, index: number, e: React.MouseEvent) => {
    e.stopPropagation();
    const safeName = (item.guest_name || "tamu")
      .trim()
      .replace(/[^a-zA-Z0-9-_]+/g, "-")
      .toLowerCase();
    const fileName = `${slug}-foto-${index + 1}-${safeName}.jpg`;
    const isIOS =
      typeof navigator !== "undefined" &&
      (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

    const targetHdUrl = item.original_photo_url || item.photo_url;
    try {
      const res = await fetch(targetHdUrl, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const mimeType = blob.type || "image/jpeg";

      if (isIOS) {
        const file = new File([blob], fileName, { type: mimeType });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: event?.couple_name || "Kisah Booth",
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
      // Fallback langsung ke URL HD asli dengan parameter attachment jika CORS membatasi fetch
      const directDownloadUrl = targetHdUrl.includes("res.cloudinary.com") && targetHdUrl.includes("/upload/")
        ? targetHdUrl.replace("/upload/", "/upload/fl_attachment/")
        : targetHdUrl.includes("firebasestorage.googleapis.com")
          ? `${targetHdUrl}${targetHdUrl.includes("?") ? "&" : "?"}response-content-disposition=${encodeURIComponent(`attachment; filename="${fileName}"`)}`
          : targetHdUrl;
      const link = document.createElement("a");
      link.href = directDownloadUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  const handleSharePhoto = async (item: MemoryItem, index: number, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const res = await fetch((item.original_photo_url || item.photo_url));
      const blob = await res.blob();
      const file = new File([blob], `${slug}-foto-${index + 1}.jpg`, {
        type: "image/jpeg",
      });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: event?.couple_name || "Kisah Booth",
        });
      } else {
        handleDownloadPhoto(item, index, e);
      }
    } catch {
      handleDownloadPhoto(item, index, e);
    }
  };

  if (loading && !event) {
    return (
      <main className="min-h-screen paper-grain text-[#1C1917] flex items-center justify-center p-6 select-none">
        <div className="w-6 h-6 rounded-full border-2 border-[#C6B18E] border-t-[#1C1917] animate-spin" />
      </main>
    );
  }

  if (notFound || !event) {
    return (
      <main className="min-h-screen paper-grain text-[#1C1917] flex items-center justify-center p-6 select-none">
        <div className="text-center space-y-2 max-w-sm mx-auto">
          <p className="text-xs uppercase tracking-[0.28em] text-[#8C7A63]">404</p>
          <h1 className="text-2xl font-semibold text-[#1C1917]">
            Galeri Tidak Ditemukan
          </h1>
          <p className="text-xs text-[#786D5F]">
            Periksa kembali kode QR atau tautan unduhan Anda.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen paper-grain text-[#1C1917] px-4 sm:px-6 pt-6 pb-16">
      <div className="max-w-xl w-full mx-auto space-y-6">
        <header className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <a
              href={`/${slug}`}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/85 backdrop-blur-md border border-[#C6B18E]/45 text-[#1C1917] text-xs font-semibold shadow-xs hover:bg-white transition shrink-0"
            >
              <IconArrowLeft className="w-3.5 h-3.5" />
              <span>Dinding</span>
            </a>

            <span className="px-3.5 py-1.5 rounded-full bg-[#1C1917] text-[#FAF8F4] text-[10px] uppercase tracking-[0.2em] font-semibold shrink-0">
              {memories.length} Foto Tersedia
            </span>
          </div>

          <div className="text-center space-y-1 px-2">
            <p className="text-[10px] uppercase tracking-[0.28em] text-[#8C7A63]">
              Galeri Unduhan Resmi
            </p>
            <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight text-[#1C1917] break-words">
              {event.couple_name}
            </h1>
            <p className="text-xs text-[#57534E] leading-relaxed">
              Gulir ke bawah untuk mencari foto Anda, lalu ketuk foto untuk memunculkan tombol unduh.
            </p>
          </div>

          <div className="bg-white/85 backdrop-blur-xl px-4 py-3 rounded-2xl border border-[#C6B18E]/45 shadow-xs">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama pengirim (misal: Nadya, Photographer)..."
              style={{ caretColor: "#1C1917" }}
              className="w-full bg-transparent text-xs sm:text-sm text-[#1C1917] placeholder:text-[#8C7A63]/75 focus:outline-none"
            />
          </div>
        </header>

        {displayedPhotos.length === 0 ? (
          <div className="text-center py-12 px-6 bg-white/75 backdrop-blur-xl rounded-[28px] border border-[#C6B18E]/40 space-y-2">
            <IconCamera className="w-7 h-7 mx-auto text-[#8C7A63]" />
            <p className="text-sm font-semibold text-[#1C1917]">
              {searchQuery ? "Nama Tidak Ditemukan" : "Belum Ada Foto"}
            </p>
            <p className="text-xs text-[#786D5F]">
              {searchQuery
                ? "Coba kata kunci lain atau kosongkan pencarian untuk melihat semua foto terbaru."
                : "Foto tamu dan fotografer akan muncul otomatis di urutan paling atas."}
            </p>
          </div>
        ) : (
          <section className="space-y-6">
            {displayedPhotos.map((item, idx) => {
              const isSelected = selectedPhotoId === item.id;
              const timeLabel = item.created_at
                ? new Date(item.created_at).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : "";

              return (
                <article
                  key={item.id}
                  onClick={() =>
                    setSelectedPhotoId((prev) => (prev === item.id ? null : item.id))
                  }
                  className={`bg-white/85 backdrop-blur-xl p-3.5 sm:p-4 rounded-[28px] border transition-colors duration-200 cursor-pointer overflow-hidden gpu-layer ${
                    isSelected
                      ? "border-[#1C1917] ring-2 ring-[#1C1917]/20 shadow-[0_22px_55px_rgba(0,0,0,0.16)]"
                      : "border-[#C6B18E]/45 shadow-[0_12px_30px_rgba(0,0,0,0.08)] hover:border-[#1C1917]/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 pb-3 px-1 min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      {idx === 0 && !searchQuery && (
                        <span className="px-2.5 py-0.5 rounded-full bg-[#1C1917] text-[#FAF8F4] text-[9px] uppercase tracking-widest font-semibold shrink-0">
                          Terbaru
                        </span>
                      )}
                      <p className="text-xs sm:text-sm font-semibold text-[#1C1917] truncate">
                        {item.guest_name}
                      </p>
                    </div>
                    {timeLabel && (
                      <span className="text-[11px] text-[#8C7A63] shrink-0">
                        {timeLabel}
                      </span>
                    )}
                  </div>

                  <div className="w-full rounded-2xl overflow-hidden bg-[#F5F2EB] flex items-center justify-center">
                    <img
                      src={(item.original_photo_url || item.photo_url)}
                      alt={item.guest_name}
                      loading={idx < 3 ? "eager" : "lazy"}
                      decoding="async"
                      className="w-full h-auto max-h-[82vh] object-contain block"
                    />
                  </div>

                  {item.wish_note && (
                    <p className="mt-3 px-2 text-xs text-[#57534E] italic break-words leading-relaxed">
                      “{item.wish_note}”
                    </p>
                  )}

                  {isSelected ? (
                    <div className="mt-3.5 pt-3 border-t border-[#C6B18E]/30 flex items-center gap-2.5 animate-enter">
                      <button
                        type="button"
                        onClick={(e) => handleDownloadPhoto(item, idx, e)}
                        className="flex-1 py-3.5 px-4 rounded-full bg-[#1C1917] text-[#FAF8F4] text-xs font-semibold uppercase tracking-wider shadow-lg hover:opacity-90 active:scale-95 transition cursor-pointer"
                      >
                        Unduh Foto Ini
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleSharePhoto(item, idx, e)}
                        className="py-3.5 px-5 rounded-full bg-[#FAF8F4] text-[#1C1917] border border-[#1C1917]/25 text-xs font-semibold uppercase tracking-wider shadow-xs hover:bg-white active:scale-95 transition cursor-pointer shrink-0"
                      >
                        Bagikan
                      </button>
                    </div>
                  ) : (
                    <p className="mt-2.5 text-center text-[10px] uppercase tracking-[0.2em] text-[#8C7A63]">
                      Ketuk foto untuk mengunduh
                    </p>
                  )}
                </article>
              );
            })}

            {visibleCount < filteredPhotos.length && (
              <div ref={loadMoreRef} className="py-4 flex justify-center">
                <div className="w-5 h-5 rounded-full border-2 border-[#C6B18E] border-t-[#1C1917] animate-spin" />
              </div>
            )}
          </section>
        )}
      </div>
    </main>
  );
}

"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { collection, query, where, getDocs, onSnapshot } from "firebase/firestore";
import { db, EventData, MemoryItem } from "@/lib/firebase";
import { getGridPreviewUrl, getHdDownloadUrl } from "@/lib/imagePreview";
import { IconArrowLeft, IconCamera } from "@/components/LuxuryIcons";

const BATCH_SIZE = 12;

export default function EventDownloadPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen paper-grain text-[#1C1917] flex items-center justify-center p-6 select-none">
          <div className="w-full max-w-xs bg-white/80 backdrop-blur-xl p-6 rounded-3xl border border-[#C6B18E]/40 text-center space-y-3 shadow-lg">
            <div className="w-7 h-7 mx-auto rounded-full border-2 border-[#C6B18E] border-t-[#1C1917] animate-spin" />
            <p className="text-xs font-semibold text-[#1C1917]">Menyiapkan Galeri...</p>
          </div>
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
  const [loadingEvent, setLoadingEvent] = useState(true);
  const [loadingMemories, setLoadingMemories] = useState(true);
  const [loadedImgIds, setLoadedImgIds] = useState<Record<string, boolean>>({});
  const [notFound, setNotFound] = useState(false);
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [visibleCount, setVisibleCount] = useState<number>(BATCH_SIZE);
  const [downloadProgress, setDownloadProgress] = useState<Record<string, number>>({});

  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!slug) return;
    let unsubMemories: (() => void) | null = null;

    try {
      const cachedEv = sessionStorage.getItem(`kisah_event_${slug}`);
      if (cachedEv) {
        setEvent(JSON.parse(cachedEv));
        setLoadingEvent(false);
      }
    } catch {}

    (async () => {
      try {
        const qEvent = query(collection(db, "events"), where("slug", "==", slug));
        const snap = await getDocs(qEvent);
        if (snap.empty) {
          setNotFound(true);
          setLoadingEvent(false);
          setLoadingMemories(false);
          return;
        }
        const docSnap = snap.docs[0];
        const ev = { id: docSnap.id, ...(docSnap.data() as Omit<EventData, "id">) };
        setEvent(ev);
        setLoadingEvent(false);
        try {
          sessionStorage.setItem(`kisah_event_${slug}`, JSON.stringify(ev));
        } catch {}

        const qMem = query(
          collection(db, "memories"),
          where("event_id", "==", ev.id),
          where("is_visible", "==", true)
        );
        unsubMemories = onSnapshot(
          qMem,
          (memSnap) => {
            const list: MemoryItem[] = memSnap.docs.map((m) => ({
              id: m.id,
              ...(m.data() as Omit<MemoryItem, "id">),
            }));
            list.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
            setMemories(list);
            setLoadingMemories(false);
          },
          () => {
            setLoadingMemories(false);
          }
        );
      } catch {
        setNotFound(true);
        setLoadingEvent(false);
        setLoadingMemories(false);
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

  // Hitung persentase progress loading batch gambar awal agar terasa instan & informatif
  const initialBatch = displayedPhotos.slice(0, 6);
  const loadedInitialCount = initialBatch.filter((item) => loadedImgIds[item.id]).length;
  const galleryLoadPct = useMemo(() => {
    if (loadingEvent) return 22;
    if (loadingMemories) return 58;
    if (initialBatch.length === 0) return 100;
    const imgRatio = loadedInitialCount / initialBatch.length;
    return Math.min(100, Math.round(65 + imgRatio * 35));
  }, [loadingEvent, loadingMemories, initialBatch.length, loadedInitialCount]);

  const fetchHdBlobWithProgress = async (
    url: string,
    photoId: string
  ): Promise<Blob> => {
    setDownloadProgress((prev) => ({ ...prev, [photoId]: 5 }));
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const contentLengthHeader = res.headers.get("Content-Length");
    const totalBytes = contentLengthHeader ? parseInt(contentLengthHeader, 10) : 0;

    if (!res.body) {
      setDownloadProgress((prev) => ({ ...prev, [photoId]: 85 }));
      const b = await res.blob();
      setDownloadProgress((prev) => ({ ...prev, [photoId]: 100 }));
      return b;
    }

    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let receivedBytes = 0;
    let simulatedPct = 10;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        receivedBytes += value.length;
        if (totalBytes > 0) {
          const pct = Math.min(99, Math.max(8, Math.round((receivedBytes / totalBytes) * 100)));
          setDownloadProgress((prev) => ({ ...prev, [photoId]: pct }));
        } else {
          simulatedPct = Math.min(94, simulatedPct + 7);
          setDownloadProgress((prev) => ({ ...prev, [photoId]: simulatedPct }));
        }
      }
    }

    setDownloadProgress((prev) => ({ ...prev, [photoId]: 100 }));
    const mimeType = res.headers.get("Content-Type") || "image/jpeg";
    return new Blob(chunks as BlobPart[], { type: mimeType });
  };

  const handleDownloadPhoto = async (item: MemoryItem, index: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (downloadProgress[item.id] !== undefined && downloadProgress[item.id] < 100) {
      return;
    }

    const safeName = (item.guest_name || "tamu")
      .trim()
      .replace(/[^a-zA-Z0-9-_]+/g, "-")
      .toLowerCase();
    const fileName = `${slug}-foto-${index + 1}-${safeName}.jpg`;
    const isIOS =
      typeof navigator !== "undefined" &&
      (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

    const targetHdUrl = getHdDownloadUrl(item);
    try {
      const blob = await fetchHdBlobWithProgress(targetHdUrl, item.id);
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
      const directDownloadUrl =
        targetHdUrl.includes("res.cloudinary.com") && targetHdUrl.includes("/upload/")
          ? targetHdUrl.replace("/upload/", "/upload/fl_attachment/")
          : targetHdUrl;
      const link = document.createElement("a");
      link.href = directDownloadUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setTimeout(() => {
        setDownloadProgress((prev) => {
          const next = { ...prev };
          delete next[item.id];
          return next;
        });
      }, 1500);
    }
  };

  const handleSharePhoto = async (item: MemoryItem, index: number, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const blob = await fetchHdBlobWithProgress(getHdDownloadUrl(item), item.id);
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
    } finally {
      setTimeout(() => {
        setDownloadProgress((prev) => {
          const next = { ...prev };
          delete next[item.id];
          return next;
        });
      }, 1500);
    }
  };

  if (notFound) {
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
              {loadingMemories ? "Memuat..." : `${memories.length} Foto Tersedia`}
            </span>
          </div>

          <div className="text-center space-y-1 px-2">
            <p className="text-[10px] uppercase tracking-[0.28em] text-[#8C7A63]">
              Galeri Unduhan Resmi
            </p>
            <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight text-[#1C1917] break-words">
              {event?.couple_name || "Memuat Acara..."}
            </h1>
            <p className="text-xs text-[#57534E] leading-relaxed">
              Preview ringan untuk akses super cepat. Ketuk foto mana saja untuk mengunduh versi HD asli.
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

        {/* PROGRESS BAR LOADING GALERI (MENCEGAH TAMPILAN KOSONG SAAT MEMUAT) */}
        {(loadingEvent || loadingMemories || galleryLoadPct < 100) && (
          <div className="bg-white/80 backdrop-blur-xl p-4 rounded-2xl border border-[#C6B18E]/45 shadow-xs space-y-2 animate-enter">
            <div className="flex items-center justify-between text-xs font-semibold text-[#1C1917]">
              <span>Memuat Pratinjau Galeri...</span>
              <span>{galleryLoadPct}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-[#C6B18E]/25 overflow-hidden">
              <div
                className="h-full bg-[#1C1917] rounded-full transition-all duration-300"
                style={{ width: `${galleryLoadPct}%` }}
              />
            </div>
          </div>
        )}

        {loadingEvent || loadingMemories ? (
          <section className="space-y-4">
            {[1, 2, 3].map((sk) => (
              <div
                key={sk}
                className="bg-white/65 backdrop-blur-md p-4 rounded-[28px] border border-[#C6B18E]/30 space-y-3 animate-pulse"
              >
                <div className="h-4 w-32 bg-[#C6B18E]/30 rounded-full" />
                <div className="w-full h-64 bg-[#C6B18E]/20 rounded-2xl flex items-center justify-center">
                  <div className="w-6 h-6 rounded-full border-2 border-[#C6B18E] border-t-[#1C1917] animate-spin" />
                </div>
              </div>
            ))}
          </section>
        ) : displayedPhotos.length === 0 ? (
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
              const isImgReady = Boolean(loadedImgIds[item.id]);
              const pct = downloadProgress[item.id];
              const isDownloading = pct !== undefined;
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

                  <div className="relative w-full min-h-[220px] rounded-2xl overflow-hidden bg-[#F5F2EB] flex items-center justify-center">
                    {!isImgReady && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#F5F2EB] animate-pulse">
                        <div className="w-5 h-5 rounded-full border-2 border-[#C6B18E] border-t-[#1C1917] animate-spin" />
                        <span className="text-[10px] font-medium text-[#8C7A63]">
                          Memuat foto...
                        </span>
                      </div>
                    )}
                    <img
                      src={getGridPreviewUrl(item)}
                      alt={item.guest_name}
                      loading={idx < 6 ? "eager" : "lazy"}
                      decoding="async"
                      onLoad={() =>
                        setLoadedImgIds((prev) =>
                          prev[item.id] ? prev : { ...prev, [item.id]: true }
                        )
                      }
                      onError={() =>
                        setLoadedImgIds((prev) =>
                          prev[item.id] ? prev : { ...prev, [item.id]: true }
                        )
                      }
                      className={`w-full h-auto max-h-[82vh] object-contain block transition-opacity duration-300 ${
                        isImgReady ? "opacity-100" : "opacity-0"
                      }`}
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
                        disabled={isDownloading}
                        onClick={(e) => handleDownloadPhoto(item, idx, e)}
                        className="relative flex-1 py-3.5 px-4 rounded-full bg-[#1C1917] text-[#FAF8F4] text-xs font-semibold uppercase tracking-wider shadow-lg hover:opacity-90 active:scale-95 transition cursor-pointer overflow-hidden disabled:cursor-wait"
                      >
                        {isDownloading && (
                          <span
                            className="absolute inset-y-0 left-0 bg-white/20 transition-all duration-150"
                            style={{ width: `${pct}%` }}
                          />
                        )}
                        <span className="relative z-10">
                          {isDownloading
                            ? pct >= 100
                              ? "Selesai • 100%"
                              : `Mengunduh HD... ${pct}%`
                            : "Unduh Foto Ini (HD)"}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={isDownloading}
                        onClick={(e) => handleSharePhoto(item, idx, e)}
                        className="py-3.5 px-5 rounded-full bg-[#FAF8F4] text-[#1C1917] border border-[#1C1917]/25 text-xs font-semibold uppercase tracking-wider shadow-xs hover:bg-white active:scale-95 transition cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        Bagikan
                      </button>
                    </div>
                  ) : (
                    <p className="mt-2.5 text-center text-[10px] uppercase tracking-[0.2em] text-[#8C7A63]">
                      Ketuk foto untuk mengunduh HD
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

"use client";
import { getGridPreviewUrl, getHdDownloadUrl } from "@/lib/imagePreview";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import JSZip from "jszip";
import {
  collection,
  query,
  where,
  getDocs,
  onSnapshot,
  doc,
  updateDoc,
  deleteDoc,
} from "firebase/firestore";
import { db, EventData, MemoryItem } from "@/lib/firebase";
import { KisahSpaRouter } from "@/lib/spaRouter";

type DashboardTab = "moderation" | "wall" | "live";

function DashboardContent() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;

  const router = useMemo(
    () => new KisahSpaRouter<DashboardTab>("moderation", `kisah_dash_${slug || "event"}`),
    [slug]
  );
  const [activeTab, setActiveTab] = useState<DashboardTab>("moderation");
  const [canGoBack, setCanGoBack] = useState(false);

  const [event, setEvent] = useState<EventData | null>(null);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [isZipping, setIsZipping] = useState(false);
  const [isPurging, setIsPurging] = useState(false);
  const [guestUrl, setGuestUrl] = useState("");
  const previewContainerRef = React.useRef<HTMLDivElement | null>(null);

  const togglePreviewFullscreen = async () => {
    const el = previewContainerRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      window.open(activeTab === "live" ? `/${slug}/live` : `/${slug}`, "_blank");
    }
  };

  useEffect(() => {
    router.mount();
    setActiveTab(router.getTab());
    setCanGoBack(router.canGoBack());
    const unsub = router.subscribe((tab, depth) => {
      setActiveTab(tab);
      setCanGoBack(depth > 1);
    });
    return () => {
      unsub();
      router.unmount();
    };
  }, [router]);

  const purgeEventMemories = async (eventId: string, silent = false) => {
    if (!silent && !confirm("Hapus SELURUH foto & pesan suara pada acara ini secara permanen?")) {
      return;
    }
    setIsPurging(true);
    try {
      const qMem = query(collection(db, "memories"), where("event_id", "==", eventId));
      const snap = await getDocs(qMem);
      await Promise.all(snap.docs.map((d) => deleteDoc(doc(db, "memories", d.id))));
    } finally {
      setIsPurging(false);
    }
  };

  useEffect(() => {
    if (!slug) return;
    setGuestUrl(`${window.location.origin}/${slug}`);

    let unsubMemories: (() => void) | null = null;
    const qEvent = query(collection(db, "events"), where("slug", "==", slug));
    getDocs(qEvent).then(async (snap) => {
      if (!snap.empty) {
        const d = snap.docs[0];
        const ev = { id: d.id, ...(d.data() as Omit<EventData, "id">) };
        setEvent(ev);

        // Auto-delete seluruh file jika masa berlaku acara telah habis
        if (ev.expires_at && Date.now() > ev.expires_at) {
          await purgeEventMemories(ev.id, true);
        }

        const qMem = query(collection(db, "memories"), where("event_id", "==", ev.id));
        unsubMemories = onSnapshot(qMem, (memSnap) => {
          const list = memSnap.docs.map((m) => ({
            id: m.id,
            ...(m.data() as Omit<MemoryItem, "id">),
          }));
          list.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
          setMemories(list);
        });
      }
    });

    return () => {
      if (unsubMemories) unsubMemories();
    };
  }, [slug]);

  const toggleVisibility = async (item: MemoryItem) => {
    await updateDoc(doc(db, "memories", item.id), {
      is_visible: !item.is_visible,
    });
  };

  const deleteMemoryPermanent = async (item: MemoryItem) => {
    if (!confirm(`Hapus permanen foto & ucapan dari "${item.guest_name}"?`)) return;
    await deleteDoc(doc(db, "memories", item.id));
  };

  const downloadAllZip = async () => {
    if (!event || memories.length === 0) return;
    setIsZipping(true);
    try {
      const zip = new JSZip();
      const folder = zip.folder(`${event.slug}-memories`);

      for (let i = 0; i < memories.length; i++) {
        const m = memories[i];
        const safeName = `${i + 1}-${m.guest_name.replace(/[^a-z0-9]/gi, "_")}`;

        const photoRes = await fetch(getHdDownloadUrl(m));
        const photoBlob = await photoRes.blob();
        folder?.file(`${safeName}.jpg`, photoBlob);

        if (m.audio_url) {
          const audioRes = await fetch(m.audio_url);
          const audioBlob = await audioRes.blob();
          folder?.file(`${safeName}-voice.webm`, audioBlob);
        }
      }

      const content = await zip.generateAsync({ type: "blob" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(content);
      link.download = `${event.slug}-all-keepsakes.zip`;
      link.click();
    } finally {
      setIsZipping(false);
    }
  };

  const qrImageUrl = guestUrl
    ? `https://api.qrserver.com/v1/create-qr-code/?size=600x600&data=${encodeURIComponent(guestUrl)}`
    : "";

  const expiryInfo = useMemo(() => {
    if (!event?.expires_at) return "Aktif (Manual / Tanpa Batas Waktu)";
    const diffMs = event.expires_at - Date.now();
    if (diffMs <= 0) return "Masa berlaku berakhir (Auto-Clean Aktif)";
    const hoursLeft = Math.ceil(diffMs / (1000 * 60 * 60));
    if (hoursLeft < 48) return `Auto-Hapus dalam ${hoursLeft} jam`;
    return `Auto-Hapus dalam ${Math.ceil(hoursLeft / 24)} hari`;
  }, [event]);

  return (
    <main className="min-h-screen paper-grain px-4 sm:px-6 py-8 max-w-6xl mx-auto space-y-6">
      <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-[#1A1918]/15 pb-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            {canGoBack && (
              <button
                type="button"
                onClick={() => router.back()}
                aria-label="Kembali ke tab sebelumnya"
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-white border border-[#1A1918]/20 text-[11px] font-medium hover:bg-[#1A1918] hover:text-white transition cursor-pointer"
              >
                ← Back
              </button>
            )}
            <p className="text-[11px] uppercase tracking-[0.26em] text-[#78736A] font-semibold">
              Welcome to Kisah Booth
            </p>
          </div>
          <h1 className="font-editorial text-2xl sm:text-4xl">{event?.couple_name || slug}</h1>
          <p className="text-xs text-[#6B645B]">{expiryInfo}</p>
        </div>

        {/* NAVIGASI IKON TAB OOP (TANPA BUKA LINK / RELOAD) */}
        <nav className="flex flex-wrap items-center gap-2 bg-white/85 p-1.5 rounded-full border border-[#1A1918]/15 shadow-sm">
          <button
            type="button"
            onClick={() => router.navigate("moderation")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium transition cursor-pointer ${
              activeTab === "moderation"
                ? "bg-[#1A1918] text-[#FAF8F4] shadow"
                : "text-[#1A1918] hover:bg-black/5"
            }`}
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="3" width="7" height="7" rx="1.5" />
              <rect x="14" y="3" width="7" height="7" rx="1.5" />
              <rect x="3" y="14" width="7" height="7" rx="1.5" />
              <rect x="14" y="14" width="7" height="7" rx="1.5" />
            </svg>
            <span>Moderasi &amp; QR</span>
          </button>

          <button
            type="button"
            onClick={() => router.navigate("wall")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium transition cursor-pointer ${
              activeTab === "wall"
                ? "bg-[#1A1918] text-[#FAF8F4] shadow"
                : "text-[#1A1918] hover:bg-black/5"
            }`}
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <circle cx="8.5" cy="9.5" r="1.5" />
              <path d="M21 15l-5-5L5 20" />
            </svg>
            <span>Dinding Kenangan</span>
          </button>

          <button
            type="button"
            onClick={() => router.navigate("live")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium transition cursor-pointer ${
              activeTab === "live"
                ? "bg-[#1A1918] text-[#FAF8F4] shadow"
                : "text-[#1A1918] hover:bg-black/5"
            }`}
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="2" y="3" width="20" height="14" rx="2" />
              <path d="M8 21h8M12 17v4" />
            </svg>
            <span>Live Wall</span>
          </button>
        </nav>
      </header>

      {activeTab === "moderation" && (
        <div className="space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={downloadAllZip}
              disabled={isZipping || memories.length === 0}
              className="px-6 py-3 bg-[#1A1918] text-[#F9F7F2] text-xs uppercase tracking-[0.18em] rounded-full disabled:opacity-40 cursor-pointer"
            >
              {isZipping ? "Menyiapkan ZIP..." : `Unduh Semua (.ZIP) (${memories.length})`}
            </button>

            {event && memories.length > 0 && (
              <button
                type="button"
                disabled={isPurging}
                onClick={() => purgeEventMemories(event.id, false)}
                className="px-5 py-3 bg-[#9E2A3B] text-white text-xs uppercase tracking-[0.16em] rounded-full disabled:opacity-40 cursor-pointer"
              >
                {isPurging ? "Membersihkan File..." : "Hapus Semua Foto Sekarang"}
              </button>
            )}
          </div>

          <section className="p-6 rounded-2xl border border-[#1A1918]/15 bg-white/80 flex flex-col sm:flex-row items-center gap-6">
            {qrImageUrl && (
              <img src={qrImageUrl} alt="QR Code Acara" className="w-36 h-36 rounded-lg border p-2 bg-white" />
            )}
            <div className="space-y-2 text-center sm:text-left">
              <h2 className="font-editorial text-xl">QR Code Standing Welcome Sign</h2>
              <p className="text-xs text-[#5C5852]">
                Tautan Khusus Acara: <span className="underline">{guestUrl}</span>
              </p>
              {qrImageUrl && (
                <a
                  href={qrImageUrl}
                  download={`QR-${slug}.png`}
                  target="_blank"
                  className="inline-block mt-2 px-5 py-2.5 bg-[#1A1918] text-[#F9F7F2] text-[11px] uppercase tracking-[0.2em] rounded-full"
                >
                  Unduh QR Resolusi Tinggi
                </a>
              )}
            </div>
          </section>

          <section className="space-y-4">
            <h2 className="font-editorial text-2xl">Moderasi &amp; Hapus Foto ({memories.length})</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {memories.map((m) => (
                <div
                  key={m.id}
                  className={`p-3 rounded-xl border space-y-2.5 ${
                    m.is_visible ? "bg-white/90 border-[#1A1918]/15" : "bg-amber-50/70 border-amber-300 opacity-75"
                  }`}
                >
                  <img src={getGridPreviewUrl(m)} alt={m.guest_name} className="w-full aspect-[3/4] object-cover rounded-lg" />
                  <div>
                    <p className="font-semibold text-sm truncate">{m.guest_name}</p>
                    {m.wish_note && <p className="text-xs text-[#5C5852] line-clamp-2">{m.wish_note}</p>}
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => toggleVisibility(m)}
                      className="flex-1 py-1.5 text-[11px] border border-[#1A1918]/25 rounded-full cursor-pointer"
                    >
                      {m.is_visible ? "Sembunyikan" : "Tampilkan"}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteMemoryPermanent(m)}
                      className="px-3 py-1.5 text-[11px] bg-[#9E2A3B] text-white rounded-full cursor-pointer"
                    >
                      Hapus
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {(activeTab === "wall" || activeTab === "live") && (
        <div
          ref={previewContainerRef}
          className="relative rounded-3xl overflow-hidden border border-[#1A1918]/20 shadow-xl bg-black"
        >
          <button
            type="button"
            onClick={togglePreviewFullscreen}
            aria-label="Layar Penuh"
            className="absolute top-3 right-3 z-30 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-black/60 backdrop-blur-xl border border-white/30 text-white text-xs font-semibold shadow-lg hover:bg-black/80 transition cursor-pointer"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M8 3H5a2 2 0 00-2 2v3m18 0V5a2 2 0 00-2-2h-3m0 18h3a2 2 0 002-2v-3M3 16v3a2 2 0 002 2h3" />
            </svg>
            <span>Full Screen</span>
          </button>

          <iframe
            src={activeTab === "live" ? `/${slug}/live` : `/${slug}`}
            title={activeTab === "live" ? "Live Wall Proyektor" : "Dinding Kenangan"}
            className="w-full h-[82vh] border-0"
          />
        </div>
      )}
    </main>
  );
}

export default function EventDashboardPage() {
  return (
    <Suspense fallback={<div className="p-10 text-center text-sm">Memuat Dashboard...</div>}>
      <DashboardContent />
    </Suspense>
  );
}

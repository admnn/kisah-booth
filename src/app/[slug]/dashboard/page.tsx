"use client";

import React, { Suspense, useEffect, useState } from "react";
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

function DashboardContent() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;

  const [event, setEvent] = useState<EventData | null>(null);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [isZipping, setIsZipping] = useState(false);
  const [guestUrl, setGuestUrl] = useState("");

  useEffect(() => {
    if (!slug) return;
    setGuestUrl(`${window.location.origin}/${slug}`);

    const qEvent = query(collection(db, "events"), where("slug", "==", slug));
    getDocs(qEvent).then((snap) => {
      if (!snap.empty) {
        const d = snap.docs[0];
        const ev = { id: d.id, ...(d.data() as Omit<EventData, "id">) };
        setEvent(ev);

        const qMem = query(collection(db, "memories"), where("event_id", "==", ev.id));
        onSnapshot(qMem, (memSnap) => {
          const list = memSnap.docs.map((m) => ({
            id: m.id,
            ...(m.data() as Omit<MemoryItem, "id">),
          }));
          list.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
          setMemories(list);
        });
      }
    });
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

        const photoRes = await fetch(m.original_photo_url || m.photo_url);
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

  return (
    <main className="min-h-screen paper-grain px-6 py-10 max-w-5xl mx-auto space-y-10">
      <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-[#1A1918]/15 pb-6">
        <div>
          <p className="text-[11px] uppercase tracking-[0.25em] text-[#78736A]">
            Client &amp; WO Dashboard
          </p>
          <h1 className="font-editorial text-3xl sm:text-4xl">{event?.couple_name || slug}</h1>
        </div>

        <div className="flex flex-wrap gap-3">
          <a
            href={`/${slug}/live`}
            target="_blank"
            className="px-5 py-3 border border-[#1A1918] text-xs uppercase tracking-[0.2em] rounded-full"
          >
            Buka Live Wall
          </a>
          <button
            onClick={downloadAllZip}
            disabled={isZipping || memories.length === 0}
            className="px-6 py-3 bg-[#1A1918] text-[#F9F7F2] text-xs uppercase tracking-[0.2em] rounded-full disabled:opacity-40"
          >
            {isZipping ? "Menyiapkan ZIP..." : `Unduh Semua (.ZIP) (${memories.length})`}
          </button>
        </div>
      </header>

      <section className="p-6 rounded-2xl border border-[#1A1918]/15 bg-white/75 flex flex-col sm:flex-row items-center gap-6">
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
                m.is_visible ? "bg-white/85 border-[#1A1918]/15" : "bg-amber-50/70 border-amber-300 opacity-75"
              }`}
            >
              <img src={m.photo_url} alt={m.guest_name} className="w-full aspect-[3/4] object-cover rounded" />
              <div>
                <p className="font-handwriting text-2xl truncate">{m.guest_name}</p>
                {m.wish_note && <p className="text-[11px] text-[#6E6A63] truncate">“{m.wish_note}”</p>}
              </div>
              {m.audio_url && <audio src={m.audio_url} controls className="w-full h-8" />}
              <div className="flex gap-1.5 pt-1">
                <button
                  onClick={() => toggleVisibility(m)}
                  className="flex-1 py-2 border border-[#1A1918]/20 text-[10px] uppercase tracking-wider rounded-full hover:bg-[#1A1918] hover:text-white transition"
                >
                  {m.is_visible ? "Sembunyi" : "Tampil"}
                </button>
                <button
                  onClick={() => deleteMemoryPermanent(m)}
                  className="px-3 py-2 bg-[#8B2635] text-white text-[10px] uppercase tracking-wider rounded-full hover:opacity-90 transition"
                >
                  Hapus
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}

export default function ClientDashboard() {
  return (
    <Suspense fallback={<div className="min-h-screen paper-grain flex items-center justify-center"><p className="font-handwriting text-3xl">Memuat Dashboard...</p></div>}>
      <DashboardContent />
    </Suspense>
  );
}

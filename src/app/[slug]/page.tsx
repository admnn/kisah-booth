"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { collection, query, where, getDocs } from "firebase/firestore";
import { db, EventData, FrameTemplate } from "@/lib/firebase";
import GuestExperience from "@/components/GuestExperience";
import { IconArrowRight } from "@/components/LuxuryIcons";

export default function EventSlugPage() {
  return (
    <Suspense
      fallback={
        <main className="h-screen w-screen paper-grain flex items-center justify-center overflow-hidden select-none">
          <p className="text-xs uppercase tracking-[0.3em] text-[#8C7A63]">
            Memuat Undangan...
          </p>
        </main>
      }
    >
      <EventSlugContent />
    </Suspense>
  );
}

function EventSlugContent() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;

  const [event, setEvent] = useState<EventData | null>(null);
  const [customFrames, setCustomFrames] = useState<FrameTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [enteredWall, setEnteredWall] = useState(false);

  useEffect(() => {
    if (!slug) return;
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

        const qFrames = query(
          collection(db, "frame_templates"),
          where("event_id", "==", ev.id)
        );
        const fSnap = await getDocs(qFrames);
        const fList: FrameTemplate[] = fSnap.docs.map((f) => ({
          id: f.id,
          ...(f.data() as Omit<FrameTemplate, "id">),
        }));
        setCustomFrames(fList);
      } catch {
        setNotFound(true);
      } finally {
        setLoading(false);
      }
    })();
  }, [slug]);

  if (loading) {
    return (
      <main className="h-screen w-screen paper-grain flex items-center justify-center overflow-hidden select-none">
        <p className="text-xs uppercase tracking-[0.3em] text-[#8C7A63]">
          Memuat Undangan...
        </p>
      </main>
    );
  }

  if (notFound || !event) {
    return (
      <main className="h-screen w-screen paper-grain flex items-center justify-center p-6 overflow-hidden select-none">
        <div className="text-center space-y-2">
          <p className="text-xs uppercase tracking-[0.28em] text-[#8C7A63]">404</p>
          <h1 className="text-2xl font-semibold text-[#1C1917]">
            Acara Tidak Ditemukan
          </h1>
          <p className="text-xs text-[#786D5F]">
            Periksa kembali tautan atau kode QR undangan Anda.
          </p>
        </div>
      </main>
    );
  }

  if (enteredWall) {
    return <GuestExperience event={event} customFrames={customFrames} />;
  }

  const hasBgPhoto = Boolean(event.bg_photo_url);

  return (
    <main className="relative h-screen w-screen paper-grain flex flex-col items-center justify-between p-6 sm:p-10 overflow-hidden select-none">
      {/* Latar Belakang Foto Prewedding (Dikelola Sepenuhnya dari Admin) */}
      {hasBgPhoto && event.bg_photo_url && (
        <div className="fixed inset-0 z-0 pointer-events-none">
          <img
            src={event.bg_photo_url}
            alt={event.couple_name}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-black/35 to-black/65 backdrop-blur-[1px]" />
        </div>
      )}

      {/* Bagian Atas: Tanggal & Lokasi */}
      <header
        className={`relative z-10 text-center space-y-1 pt-4 ${
          hasBgPhoto ? "text-white" : "text-[#1C1917]"
        }`}
      >
        <p className="text-[10px] sm:text-xs uppercase tracking-[0.32em] opacity-85">
          {event.event_date}
        </p>
        {event.venue && (
          <p className="text-xs sm:text-sm opacity-80">{event.venue}</p>
        )}
      </header>

      {/* Bagian Tengah: Nama Mempelai & Sambutan */}
      <section
        className={`relative z-10 text-center max-w-lg mx-auto space-y-4 px-4 animate-enter ${
          hasBgPhoto ? "text-white" : "text-[#1C1917]"
        }`}
      >
        <p className="text-[10px] sm:text-xs uppercase tracking-[0.35em] opacity-80">
          The Wedding Celebration of
        </p>
        <h1
          className={`text-4xl sm:text-6xl font-semibold tracking-tight leading-tight ${
            hasBgPhoto ? "drop-shadow-[0_4px_20px_rgba(0,0,0,0.6)]" : ""
          }`}
        >
          {event.couple_name}
        </h1>
        <div
          className={`w-14 h-px mx-auto ${
            hasBgPhoto ? "bg-white/45" : "bg-[#B59A72]/70"
          }`}
        />
        <p className="text-xs sm:text-sm opacity-90 max-w-sm mx-auto leading-relaxed">
          Bagikan kebahagiaan, abadikan momen terbaik Anda, dan tempelkan kenangan di dinding digital kami.
        </p>
      </section>

      {/* Bagian Bawah: Tombol Masuk ke Dinding Kenangan (Tanpa Tombol Ganti Foto Prewedd) */}
      <footer className="relative z-10 pb-6 sm:pb-8 flex flex-col items-center">
        <button
          type="button"
          onClick={() => setEnteredWall(true)}
          className={`group inline-flex items-center gap-3 px-8 py-4 rounded-full text-xs sm:text-sm font-semibold tracking-wider uppercase shadow-[0_20px_50px_rgba(0,0,0,0.3)] transition-all duration-300 cursor-pointer active:scale-95 hover:-translate-y-0.5 ${
            hasBgPhoto
              ? "bg-[#FAF8F4] text-[#1C1917] hover:bg-white"
              : "bg-[#1C1917] text-[#FAF8F4] hover:opacity-90"
          }`}
        >
          <span>Buka Dinding Kenangan</span>
          <IconArrowRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-1" />
        </button>
      </footer>
    </main>
  );
}

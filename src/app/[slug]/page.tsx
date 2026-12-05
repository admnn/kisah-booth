"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { collection, query, where, getDocs, onSnapshot } from "firebase/firestore";
import { db, EventData, FrameTemplate } from "@/lib/firebase";
import GuestExperience from "@/components/GuestExperience";
import { IconArrowRight } from "@/components/LuxuryIcons";

export default function EventSlugPage() {
  return (
    <Suspense
      fallback={
        <main className="h-[100dvh] w-screen paper-grain flex items-center justify-center overflow-hidden select-none">
          <div className="w-6 h-6 rounded-full border-2 border-[#C6B18E] border-t-[#1C1917] animate-spin" />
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
    let unsubFrames: (() => void) | null = null;

    // Baca cache lokal agar halaman langsung muncul instan (0ms)
    try {
      const cachedEv = sessionStorage.getItem(`kisah_event_${slug}`);
      const cachedFrames = sessionStorage.getItem(`kisah_frames_${slug}`);
      if (cachedEv) {
        setEvent(JSON.parse(cachedEv));
        setLoading(false);
      }
      if (cachedFrames) {
        setCustomFrames(JSON.parse(cachedFrames));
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

        const qFrames = query(
          collection(db, "frames"),
          where("event_id", "==", ev.id)
        );
        unsubFrames = onSnapshot(qFrames, (fSnap) => {
          const fList: FrameTemplate[] = fSnap.docs.map((f) => ({
            id: f.id,
            ...(f.data() as Omit<FrameTemplate, "id">),
          }));
          setCustomFrames(fList);
          try {
            sessionStorage.setItem(`kisah_frames_${slug}`, JSON.stringify(fList));
          } catch {}
        });
      } catch {
        setNotFound(true);
        setLoading(false);
      }
    })();

    return () => {
      if (unsubFrames) unsubFrames();
    };
  }, [slug]);

  const handleEnterFullScreenWall = () => {
    // Langsung buka Dinding Kenangan tanpa menunggu Fullscreen API agar tidak pernah macet
    setEnteredWall(true);

    try {
      const docEl = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void>;
        msRequestFullscreen?: () => Promise<void>;
      };
      if (!document.fullscreenElement) {
        if (docEl.requestFullscreen) {
          docEl.requestFullscreen().catch(() => {});
        } else if (docEl.webkitRequestFullscreen) {
          Promise.resolve(docEl.webkitRequestFullscreen()).catch(() => {});
        } else if (docEl.msRequestFullscreen) {
          Promise.resolve(docEl.msRequestFullscreen()).catch(() => {});
        }
      }
    } catch {
      // Abaikan jika browser/in-app browser tidak mendukung Fullscreen API
    }

    setTimeout(() => {
      window.scrollTo({ top: 1, behavior: "smooth" });
    }, 60);
  };

  if (loading && !event) {
    return (
      <main className="h-[100dvh] w-screen paper-grain flex items-center justify-center overflow-hidden select-none">
        <div className="w-6 h-6 rounded-full border-2 border-[#C6B18E] border-t-[#1C1917] animate-spin" />
      </main>
    );
  }

  if (notFound || !event) {
    return (
      <main className="h-[100dvh] w-screen paper-grain flex items-center justify-center p-6 overflow-hidden select-none">
        <div className="text-center space-y-2 max-w-sm mx-auto">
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
    <main className="relative h-[100dvh] w-screen paper-grain flex flex-col items-center justify-between px-5 py-7 sm:p-10 overflow-hidden select-none">
      {hasBgPhoto && event.bg_photo_url && (
        <div className="fixed inset-0 z-0 pointer-events-none gpu-layer">
          <img
            src={event.bg_photo_url}
            alt={event.couple_name}
            decoding="async"
            fetchPriority="high"
            className="w-full h-full object-cover"
          />
        </div>
      )}

      <header
        className={`relative z-10 text-center space-y-1 pt-2 max-w-full px-3 ${
          hasBgPhoto
            ? "text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]"
            : "text-[#1C1917]"
        }`}
      >
        <p className="text-[10px] sm:text-xs uppercase tracking-[0.28em] break-words">
          {event.event_date}
        </p>
        {event.venue && (
          <p className="text-xs sm:text-sm break-words">{event.venue}</p>
        )}
      </header>

      <section
        className={`relative z-10 text-center max-w-lg w-full mx-auto space-y-4 px-4 animate-enter ${
          hasBgPhoto
            ? "text-white drop-shadow-[0_2px_14px_rgba(0,0,0,0.9)]"
            : "text-[#1C1917]"
        }`}
      >
        <p className="text-[10px] sm:text-xs uppercase tracking-[0.32em]">
          The Wedding Celebration of
        </p>
        <h1 className="text-4xl sm:text-6xl font-semibold tracking-tight leading-tight break-words">
          {event.couple_name}
        </h1>
        <div
          className={`w-14 h-px mx-auto ${
            hasBgPhoto ? "bg-white/75 shadow" : "bg-[#B59A72]/70"
          }`}
        />
        <p className="text-xs sm:text-sm max-w-sm mx-auto leading-relaxed break-words">
          Bagikan kebahagiaan, abadikan momen terbaik Anda, dan tempelkan kenangan di dinding digital kami.
        </p>

        <div className="pt-3 flex justify-center">
          <button
            type="button"
            onClick={handleEnterFullScreenWall}
            className={`group inline-flex items-center justify-center gap-3 px-7 py-3.5 sm:px-8 sm:py-4 rounded-full text-xs sm:text-sm font-semibold tracking-wider uppercase shadow-[0_20px_50px_rgba(0,0,0,0.35)] transition-transform duration-200 cursor-pointer active:scale-95 hover:-translate-y-0.5 max-w-full drop-shadow-none ${
              hasBgPhoto
                ? "bg-[#FAF8F4] text-[#1C1917] hover:bg-white"
                : "bg-[#1C1917] text-[#FAF8F4] hover:opacity-90"
            }`}
          >
            <span className="truncate">Buka Dinding Kenangan</span>
            <IconArrowRight className="w-4 h-4 shrink-0 transition-transform duration-200 group-hover:translate-x-1" />
          </button>
        </div>
      </section>

      <div className="h-4 shrink-0" aria-hidden="true" />
    </main>
  );
}

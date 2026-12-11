"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { collection, query, where, getDocs, onSnapshot } from "firebase/firestore";
import { db, EventData, FrameTemplate } from "@/lib/firebase";
import GuestExperience from "@/components/GuestExperience";
import { IconArrowRight, IconCamera, IconFrame, IconSparkle } from "@/components/LuxuryIcons";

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
  const [entryTarget, setEntryTarget] = useState<"none" | "booth" | "wall">("none");

  useEffect(() => {
    if (!slug) return;
    let unsubFrames: (() => void) | null = null;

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

  const handleEnterExperience = (target: "booth" | "wall") => {
    setEntryTarget(target);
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
    } catch {}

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

  const isY2K = event.ui_theme === "y2k";

  if (event.event_package === "monitoring_live") {
    return (
      <div className={isY2K ? "theme-y2k" : "theme-editorial"}>
        <GuestExperience event={event} customFrames={customFrames} initialEntry="wall" />
      </div>
    );
  }

  if (entryTarget !== "none") {
    return (
      <div className={isY2K ? "theme-y2k" : "theme-editorial"}>
        <GuestExperience
          event={event}
          customFrames={customFrames}
          initialEntry={entryTarget}
        />
      </div>
    );
  }

  const hasBgPhoto = Boolean(event.bg_photo_url);

  /* =========================================================================
     TEMA 2: Y2K NEO-BRUTALISM STUDIO ("Changa One")
     ========================================================================= */
  if (isY2K) {
    return (
      <main className="theme-y2k relative h-[100dvh] w-screen y2k-lime-shell p-2.5 sm:p-4 flex items-center justify-center overflow-hidden select-none">
        <div className="relative w-full h-full rounded-[26px] border-[2.5px] border-[#141414] y2k-grid-paper flex flex-col justify-between overflow-hidden shadow-[0_8px_0_#141414]">
          <div
            aria-hidden="true"
            className="absolute top-0 right-0 w-36 sm:w-56 h-12 sm:h-16 y2k-checkerboard border-b-2 border-l-2 border-[#141414] rounded-bl-2xl pointer-events-none z-10"
          />
          <div
            aria-hidden="true"
            className="absolute bottom-0 left-0 w-28 sm:w-44 h-8 sm:h-11 y2k-checkerboard border-t-2 border-r-2 border-[#141414] rounded-tr-2xl pointer-events-none z-10"
          />

          <header className="relative z-20 flex items-center justify-between gap-2 px-4 sm:px-7 pt-3.5 sm:pt-5">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border-2 border-[#141414] shadow-[2px_2px_0_#141414]">
              <span className="w-2.5 h-2.5 rounded-full bg-[#E84C88] border border-[#141414]" />
              <span className="text-[11px] sm:text-xs uppercase tracking-wider text-[#141414] truncate max-w-[190px] sm:max-w-xs">
                {event.event_date}
              </span>
            </div>

            {event.venue && (
              <div className="hidden sm:inline-flex items-center px-3.5 py-1.5 rounded-full bg-[#FCE94F] border-2 border-[#141414] shadow-[2px_2px_0_#141414] text-xs text-[#141414] truncate max-w-[220px]">
                {event.venue}
              </div>
            )}
          </header>

          <section className="relative z-20 flex-1 flex flex-col items-center justify-center px-4 sm:px-8 text-center max-w-xl w-full mx-auto space-y-3.5 sm:space-y-4 animate-enter">
            <div className="relative inline-flex items-center justify-center">
              <span className="absolute -top-3.5 -left-5 -rotate-12 px-2.5 py-0.5 rounded-full bg-[#B8F83B] border-2 border-[#141414] text-[10px] sm:text-xs text-[#141414] shadow-[2px_2px_0_#141414]">
                SNAP!
              </span>
              <div className="px-5 py-1.5 rounded-2xl bg-white border-2 border-[#141414] shadow-[3px_3px_0_#141414]">
                <p className="text-sm sm:text-base italic tracking-wider uppercase text-[#E84C88]">
                  {event.welcome_title || "WELCOME TO OUR WEDDING"}
                </p>
              </div>
              <IconSparkle className="w-6 h-6 text-[#141414] -ml-2 -mt-4 shrink-0" />
            </div>

            <div className="w-full y2k-card rounded-[26px] p-4 sm:p-6 space-y-3 bg-white relative">
              {hasBgPhoto && event.bg_photo_url && (
                <div className="relative w-full h-36 sm:h-44 rounded-2xl overflow-hidden border-2 border-[#141414] bg-[#B8F83B]">
                  <img
                    src={event.bg_photo_url}
                    alt={event.couple_name}
                    decoding="async"
                    fetchPriority="high"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-full bg-[#E84C88] text-white text-[10px] uppercase border-2 border-[#141414] shadow-[2px_2px_0_#141414]">
                    LIVE BOOTH
                  </span>
                </div>
              )}

              <h1
                className="text-3xl sm:text-5xl italic tracking-wide leading-none text-[#141414] break-words"
                style={{ textShadow: "2px 2px 0px #B8F83B" }}
              >
                {event.couple_name}
              </h1>

              {event.venue && (
                <p className="sm:hidden text-[11px] text-[#3B49DF] uppercase tracking-wider">
                  @ {event.venue}
                </p>
              )}

              <div className="px-3.5 py-2 rounded-xl bg-[#FCE94F] border-2 border-[#141414] text-xs sm:text-sm text-[#141414] leading-snug break-words">
                {event.welcome_subtitle ||
                  "Abadikan momen seru di photobooth & tinggalkan pesan suara untuk kedua mempelai!"}
              </div>
            </div>

            <p className="text-xs sm:text-sm uppercase tracking-[0.14em] text-[#141414] pt-0.5">
              WHAT DO YOU WANT TO DO?
            </p>

            <div className="w-full max-w-md flex flex-col sm:flex-row items-center justify-center gap-3 pb-2">
              <button
                type="button"
                onClick={() => handleEnterExperience("booth")}
                className="w-full sm:flex-1 btn-y2k-coral rounded-full py-2.5 pl-4 pr-2.5 flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 text-xs sm:text-sm uppercase tracking-wider">
                  <IconCamera className="w-5 h-5 text-[#141414] shrink-0" />
                  <span>Mulai Photobooth</span>
                </span>
                <span className="w-8 h-8 rounded-full bg-white text-[#141414] border-2 border-[#141414] flex items-center justify-center shrink-0">
                  <IconArrowRight className="w-4 h-4" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleEnterExperience("wall")}
                className="w-full sm:flex-1 btn-y2k-indigo rounded-full py-2.5 pl-4 pr-2.5 flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 text-xs sm:text-sm uppercase tracking-wider">
                  <IconFrame className="w-5 h-5 text-[#141414] shrink-0" />
                  <span>Dinding Kenangan</span>
                </span>
                <span className="w-8 h-8 rounded-full bg-white text-[#141414] border-2 border-[#141414] flex items-center justify-center shrink-0">
                  <IconArrowRight className="w-4 h-4" />
                </span>
              </button>
            </div>
          </section>

          <div className="h-5 sm:h-7 shrink-0" aria-hidden="true" />
        </div>
      </main>
    );
  }

  /* =========================================================================
     TEMA 1: CLASSIC EDITORIAL / LUXURY WEDDING ("Shantell Sans")
     ========================================================================= */
  return (
    <main className="theme-editorial relative h-[100dvh] w-screen paper-grain flex flex-col items-center justify-between px-5 py-7 sm:p-10 overflow-hidden select-none">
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
        className={`relative z-10 text-center max-w-lg w-full mx-auto space-y-5 px-4 animate-enter ${
          hasBgPhoto
            ? "text-white drop-shadow-[0_2px_14px_rgba(0,0,0,0.9)]"
            : "text-[#1C1917]"
        }`}
      >
        <p className="text-[10px] sm:text-xs uppercase tracking-[0.32em]">
          {event.welcome_title || "WELCOME TO OUR WEDDING"}
        </p>
        <h1 className="text-4xl sm:text-6xl font-semibold tracking-tight leading-tight break-words">
          {event.couple_name}
        </h1>
        <div
          className={`w-16 h-px mx-auto ${
            hasBgPhoto ? "bg-white/75 shadow" : "bg-[#B59A72]/70"
          }`}
        />
        <p className="text-xs sm:text-sm max-w-sm mx-auto leading-relaxed break-words">
          {event.welcome_subtitle ||
            "Abadikan momen spesial Anda di photobooth dan tinggalkan pesan terbaik untuk kedua mempelai."}
        </p>

        <div className="pt-3 flex flex-col sm:flex-row items-center justify-center gap-3 max-w-sm mx-auto drop-shadow-none">
          <button
            type="button"
            onClick={() => handleEnterExperience("booth")}
            className={`w-full sm:flex-1 py-4 px-6 rounded-none text-xs font-bold tracking-[0.2em] uppercase shadow-[0_16px_40px_rgba(0,0,0,0.35)] transition-transform duration-200 cursor-pointer active:scale-95 ${
              hasBgPhoto
                ? "bg-white text-[#1C1917] hover:bg-white/95"
                : "bg-[#1C1917] text-[#FAF8F4] hover:opacity-90"
            }`}
          >
            Mulai Photobooth
          </button>

          <button
            type="button"
            onClick={() => handleEnterExperience("wall")}
            className={`w-full sm:flex-1 py-4 px-6 rounded-none text-xs font-semibold tracking-[0.18em] uppercase border backdrop-blur-md shadow-lg transition-transform duration-200 cursor-pointer active:scale-95 ${
              hasBgPhoto
                ? "bg-black/35 text-white border-white/60 hover:bg-black/50"
                : "bg-white/70 text-[#1C1917] border-[#1C1917]/35 hover:bg-white"
            }`}
          >
            Dinding Kenangan
          </button>
        </div>
      </section>

      <div className="h-4 shrink-0" aria-hidden="true" />
    </main>
  );
}

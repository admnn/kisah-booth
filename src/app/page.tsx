"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { collection, query, where, getDocs, limit } from "firebase/firestore";
import { db, EventData } from "@/lib/firebase";
import { IconCamera, IconArrowRight } from "@/components/LuxuryIcons";

export default function HomePage() {
  const [featuredEvent, setFeaturedEvent] = useState<EventData | null>(null);
  const [customPrewedBg, setCustomPrewedBg] = useState<string | null>(null);
  const [isDarkBg, setIsDarkBg] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      const savedBg = localStorage.getItem("kisah_home_prewed_bg");
      if (savedBg) setCustomPrewedBg(savedBg);
    } catch {
      // ignore
    }

    const fetchFeatured = async () => {
      try {
        const qFeatured = query(
          collection(db, "events"),
          where("is_featured", "==", true),
          limit(1)
        );
        const snap = await getDocs(qFeatured);
        if (!snap.empty) {
          const d = snap.docs[0];
          setFeaturedEvent({ id: d.id, ...(d.data() as Omit<EventData, "id">) });
          return;
        }

        const qAny = query(
          collection(db, "events"),
          where("is_active", "==", true),
          limit(1)
        );
        const anySnap = await getDocs(qAny);
        if (!anySnap.empty) {
          const d = anySnap.docs[0];
          setFeaturedEvent({ id: d.id, ...(d.data() as Omit<EventData, "id">) });
        }
      } catch {
        // ignore
      }
    };

    fetchFeatured();
  }, []);

  const activeBgUrl = customPrewedBg || featuredEvent?.bg_photo_url || null;

  // Hitung tingkat kecerahan gambar otomatis untuk menyesuaikan kontras semua teks
  useEffect(() => {
    if (!activeBgUrl) {
      setIsDarkBg(false);
      return;
    }

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 24;
        canvas.height = 24;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, 24, 24);
        const data = ctx.getImageData(0, 0, 24, 24).data;
        let totalLum = 0;
        for (let i = 0; i < data.length; i += 4) {
          totalLum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        }
        const avgLum = totalLum / (data.length / 4);
        setIsDarkBg(avgLum < 138);
      } catch {
        setIsDarkBg(featuredEvent?.bg_tone === "dark");
      }
    };
    img.src = activeBgUrl;
  }, [activeBgUrl, featuredEvent?.bg_tone]);

  const handleSelectPrewedFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 1440;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
        const compressed = canvas.toDataURL("image/jpeg", 0.82);
        setCustomPrewedBg(compressed);
        try {
          localStorage.setItem("kisah_home_prewed_bg", compressed);
        } catch {
          // ignore
        }
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleClearPrewedBg = () => {
    setCustomPrewedBg(null);
    localStorage.removeItem("kisah_home_prewed_bg");
  };

  return (
    <div className="relative min-h-screen paper-grain overflow-hidden">
      {/* Background Foto Prewedding */}
      {activeBgUrl && (
        <div className="fixed inset-0 z-0 pointer-events-none">
          <img
            src={activeBgUrl}
            alt="Prewedding Background"
            className="w-full h-full object-cover transition-all duration-700"
          />
          <div
            className={`absolute inset-0 transition-colors duration-700 ${
              isDarkBg
                ? "bg-black/48 backdrop-blur-[1.5px]"
                : "bg-[#F9F7F3]/72 backdrop-blur-[1.5px]"
            }`}
          />
        </div>
      )}

      <main
        className={`relative z-10 min-h-screen flex flex-col justify-between px-6 py-8 max-w-5xl mx-auto transition-colors duration-500 ${
          isDarkBg ? "text-[#FAF8F4]" : "text-[#1C1917]"
        }`}
      >
        {/* Header + Kontrol Foto Prewedding */}
        <header className="flex flex-wrap justify-between items-center gap-3">
          <span
            className={`text-sm font-semibold tracking-tight ${
              isDarkBg
                ? "text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]"
                : "text-[#1C1917] drop-shadow-[0_1px_4px_rgba(255,255,255,0.95)]"
            }`}
          >
            Kisah Booth
          </span>

          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleSelectPrewedFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs backdrop-blur-md transition cursor-pointer ${
                isDarkBg
                  ? "bg-black/45 text-white border border-white/30 hover:bg-black/65"
                  : "bg-white/85 text-[#1C1917] border border-[#C6B18E]/50 hover:bg-white"
              }`}
            >
              <IconCamera className="w-3.5 h-3.5" />
              <span>{activeBgUrl ? "Ganti Foto Prewedding" : "Pasang Foto Prewedding"}</span>
            </button>

            {customPrewedBg && (
              <button
                type="button"
                onClick={handleClearPrewedBg}
                className={`px-3 py-1.5 rounded-full text-xs backdrop-blur-md transition cursor-pointer ${
                  isDarkBg
                    ? "bg-white/15 text-white hover:bg-white/25"
                    : "bg-black/10 text-[#1C1917] hover:bg-black/15"
                }`}
              >
                Reset
              </button>
            )}
          </div>
        </header>

        {/* Konten Utama di Tengah Layar */}
        <section className="my-auto text-center max-w-xl mx-auto space-y-6 animate-enter py-10">
          {featuredEvent ? (
            <>
              <p
                className={`text-[10px] sm:text-[11px] uppercase tracking-[0.28em] ${
                  isDarkBg
                    ? "text-white/85 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]"
                    : "text-[#786D5F] drop-shadow-[0_1px_2px_rgba(255,255,255,0.95)]"
                }`}
              >
                {featuredEvent.event_date} — {featuredEvent.venue}
              </p>

              <h1
                className={`text-4xl sm:text-6xl font-semibold tracking-tight leading-tight ${
                  isDarkBg
                    ? "text-white drop-shadow-[0_2px_14px_rgba(0,0,0,0.85)]"
                    : "text-[#1C1917] drop-shadow-[0_1px_8px_rgba(255,255,255,0.95)]"
                }`}
              >
                {featuredEvent.couple_name}
              </h1>

              <p
                className={`text-sm sm:text-base max-w-md mx-auto leading-relaxed ${
                  isDarkBg
                    ? "text-white/90 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]"
                    : "text-[#443D36] drop-shadow-[0_1px_4px_rgba(255,255,255,0.95)]"
                }`}
              >
                Abadikan momen bahagia, rekam pesan suara hangat, dan tempelkan kenangan Anda di dinding pernikahan.
              </p>

              <div className="pt-2 flex flex-wrap justify-center gap-3">
                <Link
                  href={`/${featuredEvent.slug}`}
                  className={`inline-flex items-center gap-2 px-7 py-3.5 rounded-full text-xs sm:text-sm font-medium shadow-xl transition hover:scale-[1.02] ${
                    isDarkBg
                      ? "bg-white text-[#1C1917] hover:bg-white/90"
                      : "bg-[#1C1917] text-[#FAF8F4] hover:opacity-90"
                  }`}
                >
                  <span>Buka Dinding Kenangan</span>
                  <IconArrowRight className="w-4 h-4" />
                </Link>

                <Link
                  href={`/${featuredEvent.slug}/live`}
                  className={`inline-flex items-center gap-2 px-6 py-3.5 rounded-full text-xs sm:text-sm font-medium backdrop-blur-md transition ${
                    isDarkBg
                      ? "bg-black/50 text-white border border-white/35 hover:bg-black/70"
                      : "bg-white/90 text-[#1C1917] border border-[#C6B18E]/60 hover:bg-white"
                  }`}
                >
                  <span>Layar Live Venue</span>
                </Link>
              </div>
            </>
          ) : (
            <>
              <p
                className={`text-[10px] sm:text-[11px] uppercase tracking-[0.28em] ${
                  isDarkBg ? "text-white/80" : "text-[#786D5F]"
                }`}
              >
                Interactive Digital Guestbook
              </p>
              <h1
                className={`text-4xl sm:text-6xl font-semibold tracking-tight leading-tight ${
                  isDarkBg
                    ? "text-white drop-shadow-[0_2px_14px_rgba(0,0,0,0.85)]"
                    : "text-[#1C1917]"
                }`}
              >
                Kisah Booth
              </h1>
              <p
                className={`text-sm sm:text-base max-w-md mx-auto ${
                  isDarkBg ? "text-white/85" : "text-[#5C5349]"
                }`}
              >
                Pindai QR Code acara dari panitia atau buka tautan undangan untuk mulai berfoto.
              </p>
            </>
          )}
        </section>

        <footer
          className={`text-center pt-5 border-t ${
            isDarkBg ? "border-white/20" : "border-[#C6B18E]/35"
          }`}
        >
          <p
            className={`text-[10px] uppercase tracking-[0.3em] ${
              isDarkBg ? "text-white/75" : "text-[#8C7A63]"
            }`}
          >
            Kisah Booth
          </p>
        </footer>
      </main>
    </div>
  );
}

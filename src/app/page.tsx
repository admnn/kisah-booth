import React from "react";
import { IconCamera, IconFrame, IconMic, IconArrowRight } from "@/components/LuxuryIcons";

const WA_NUMBER = "628211873266";
const WA_MESSAGE = encodeURIComponent(
  "Halo Kisah Booth! Saya tertarik dan ingin tanya informasi paket / pemesanan Kisah Booth untuk acara saya."
);
const WA_LINK = `https://wa.me/${WA_NUMBER}?text=${WA_MESSAGE}`;

export default function ProductLandingPage() {
  return (
    <main className="min-h-screen paper-grain text-[#1C1917] flex flex-col justify-between px-5 py-8 sm:px-10 sm:py-12 selection:bg-[#C6B18E]/30">
      {/* Header Brand */}
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between gap-4">
        <div>
          <p className="text-[10px] uppercase tracking-[0.28em] text-[#8C7A63]">
            Interactive Event Experience
          </p>
          <span className="text-xl sm:text-2xl font-semibold tracking-tight text-[#1C1917]">
            Kisah Booth
          </span>
        </div>

        <a
          href={WA_LINK}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-4 py-2.5 sm:px-5 rounded-full bg-[#1C1917] text-[#FAF8F4] text-xs font-semibold shadow-lg hover:opacity-90 transition"
        >
          <span>Hubungi WhatsApp</span>
          <IconArrowRight className="w-3.5 h-3.5" />
        </a>
      </header>

      {/* Hero Section */}
      <section className="max-w-4xl w-full mx-auto text-center space-y-6 my-12 sm:my-16 animate-enter">
        <span className="inline-block px-4 py-1.5 rounded-full bg-white/75 backdrop-blur-md border border-[#C6B18E]/50 text-[10px] sm:text-xs uppercase tracking-[0.25em] text-[#786D5F]">
          Digital Memory Wall &amp; Live Photobooth
        </span>

        <h1 className="text-3xl sm:text-5xl lg:text-6xl font-semibold tracking-tight leading-tight text-[#1C1917]">
          Abadikan Setiap Momen Tamu, Tampil Langsung di Layar Acara
        </h1>

        <p className="text-sm sm:text-base text-[#57534E] max-w-2xl mx-auto leading-relaxed">
          Hadirkan pengalaman interaktif modern untuk pernikahan, pertunangan, dan acara spesial Anda. Tamu cukup memindai QR Code dari ponsel mereka untuk berfoto dengan bingkai eksklusif, mengirim ucapan &amp; pesan suara, lalu melihatnya melayang langsung ke Dinding Kenangan dan layar Live Venue.
        </p>

        <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
          <a
            href={WA_LINK}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-8 py-4 rounded-full bg-[#1C1917] text-[#FAF8F4] text-xs sm:text-sm font-semibold uppercase tracking-wider shadow-[0_20px_50px_rgba(0,0,0,0.22)] hover:-translate-y-0.5 transition"
          >
            <span>Tanya &amp; Pesan via WhatsApp</span>
            <IconArrowRight className="w-4 h-4" />
          </a>
        </div>
      </section>

      {/* Keunggulan Produk */}
      <section className="max-w-5xl w-full mx-auto grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6 mb-12">
        <div className="bg-white/75 backdrop-blur-xl p-6 rounded-[28px] border border-[#C6B18E]/45 shadow-sm space-y-2.5">
          <div className="w-10 h-10 rounded-full bg-[#1C1917] text-[#FAF8F4] flex items-center justify-center">
            <IconFrame className="w-4 h-4" />
          </div>
          <h2 className="text-base font-semibold text-[#1C1917]">
            Custom Photobooth Frame
          </h2>
          <p className="text-xs text-[#57534E] leading-relaxed">
            Desain bingkai eksklusif sesuai tema acara Anda dengan panduan pose otomatis dan hasil siap unduh serta dibagikan tamu.
          </p>
        </div>

        <div className="bg-white/75 backdrop-blur-xl p-6 rounded-[28px] border border-[#C6B18E]/45 shadow-sm space-y-2.5">
          <div className="w-10 h-10 rounded-full bg-[#C6B18E] text-[#1C1917] flex items-center justify-center">
            <IconCamera className="w-4 h-4" />
          </div>
          <h2 className="text-base font-semibold text-[#1C1917]">
            Live Venue &amp; Tethered Sync
          </h2>
          <p className="text-xs text-[#57534E] leading-relaxed">
            Setiap foto tamu dan jepretan fotografer otomatis tampil real-time di layar besar gedung maupun di ponsel seluruh tamu.
          </p>
        </div>

        <div className="bg-white/75 backdrop-blur-xl p-6 rounded-[28px] border border-[#C6B18E]/45 shadow-sm space-y-2.5">
          <div className="w-10 h-10 rounded-full bg-[#1C1917] text-[#FAF8F4] flex items-center justify-center">
            <IconMic className="w-4 h-4" />
          </div>
          <h2 className="text-base font-semibold text-[#1C1917]">
            Ucapan &amp; Pesan Suara Tamu
          </h2>
          <p className="text-xs text-[#57534E] leading-relaxed">
            Lebih dari sekadar foto—tamu dapat meninggalkan pesan kesan tertulis maupun rekaman suara kenangan yang tersimpan rapi.
          </p>
        </div>
      </section>

      {/* Footer CTA WhatsApp */}
      <footer className="max-w-5xl w-full mx-auto pt-4 border-t border-[#C6B18E]/35 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#786D5F]">
        <p>© 2026 Kisah Booth • Digital Memory Wall &amp; Photobooth</p>
        <a
          href={WA_LINK}
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-[#1C1917] underline hover:opacity-80"
        >
          WhatsApp: 0821-1873-266
        </a>
      </footer>
    </main>
  );
}

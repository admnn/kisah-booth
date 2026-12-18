"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { doc, getDoc } from "firebase/firestore";
import { db, StudioSession } from "@/lib/firebase";

export default function StudioSessionDownloadPage() {
  const params = useParams<{ slug: string; sessionId: string }>();
  const sessionId = params.sessionId;

  const [session, setSession] = useState<StudioSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!sessionId) return;
    (async () => {
      try {
        const snap = await getDoc(doc(db, "studio_sessions", sessionId));
        if (!snap.exists()) {
          setNotFound(true);
        } else {
          setSession({ id: snap.id, ...(snap.data() as Omit<StudioSession, "id">) });
        }
      } catch {
        setNotFound(true);
      } finally {
        setLoading(false);
      }
    })();
  }, [sessionId]);

  const handleDownload = async (url: string, filename: string) => {
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
    } catch {
      window.open(url, "_blank");
    }
  };

  if (loading) {
    return (
      <main className="min-h-[100dvh] w-screen paper-grain flex items-center justify-center p-6">
        <div className="w-7 h-7 rounded-full border-2 border-[#C6B18E] border-t-[#1C1917] animate-spin" />
      </main>
    );
  }

  if (notFound || !session) {
    return (
      <main className="min-h-[100dvh] w-screen paper-grain flex items-center justify-center p-6 text-center">
        <div className="max-w-sm space-y-2">
          <p className="text-xs uppercase tracking-[0.26em] text-[#8C7A63]">404</p>
          <h1 className="text-xl font-semibold text-[#1C1917]">Sesi Tidak Ditemukan</h1>
          <p className="text-xs text-[#786D5F]">
            Pastikan Anda memindai QR Code terbaru dari layar Photobooth.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-[100dvh] w-full paper-grain px-4 py-7 sm:py-10 text-[#1C1917]">
      <div className="max-w-md mx-auto space-y-6">
        <header className="text-center space-y-1">
          <span className="inline-block px-3 py-0.5 rounded-full bg-[#1C1917] text-[#FAF8F4] text-[10px] font-semibold uppercase tracking-[0.2em]">
            Kode Sesi • {session.session_code}
          </span>
          <h1 className="text-2xl font-semibold tracking-tight pt-1">
            {session.frame_name}
          </h1>
          <p className="text-xs text-[#786D5F]">
            Simpan foto dengan frame resolusi cetak (HD) atau foto satuan di bawah.
          </p>
        </header>

        <section className="bg-white p-3 rounded-2xl border border-[#1C1917]/10 shadow-[0_18px_45px_rgba(0,0,0,0.08)] space-y-3">
          <div className="overflow-hidden rounded-xl bg-[#FAF8F4] flex items-center justify-center">
            <img
              src={session.preview_url || session.framed_url}
              alt={session.frame_name}
              className="w-full h-auto max-h-[60vh] object-contain block"
            />
          </div>

          <button
            type="button"
            onClick={() =>
              handleDownload(
                session.framed_url,
                `${session.session_code}_framed_HD.png`
              )
            }
            className="w-full py-3.5 px-5 rounded-xl bg-[#1C1917] text-[#FAF8F4] text-xs font-semibold uppercase tracking-[0.18em] shadow-md hover:opacity-95 active:scale-[0.99] transition cursor-pointer"
          >
            Download Foto dengan Frame (HD)
          </button>
        </section>

        {session.raw_urls?.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-[#786D5F]">
                Foto Satuan ({session.raw_urls.length})
              </h2>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {session.raw_urls.map((rawUrl, idx) => (
                <div
                  key={idx}
                  className="bg-white p-2 rounded-xl border border-[#1C1917]/10 shadow-sm space-y-2"
                >
                  <img
                    src={rawUrl}
                    alt={`Pose ${idx + 1}`}
                    className="w-full aspect-[4/3] object-cover rounded-lg block bg-[#FAF8F4]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      handleDownload(
                        rawUrl,
                        `${session.session_code}_pose_${String(idx + 1).padStart(2, "0")}.jpg`
                      )
                    }
                    className="w-full py-1.5 rounded-lg border border-[#1C1917]/20 text-[11px] font-semibold hover:bg-[#1C1917]/5 cursor-pointer"
                  >
                    Simpan #{idx + 1}
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}

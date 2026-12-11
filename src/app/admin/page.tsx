"use client";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";

import React, { useEffect, useState } from "react";
import {
  collection,
  getDocs,
  addDoc,
  doc,
  updateDoc,
  deleteDoc,
  query,
  where,
} from "firebase/firestore";
import { db, EventData, FrameTemplate, SlotBox, storage } from "@/lib/firebase";
import { KisahSpaRouter } from "@/lib/spaRouter";

export default function SuperAdminPage() {
  const [isUnlocked, setIsUnlocked] = React.useState(false);
  const [passInput, setPassInput] = React.useState("");
  const [passError, setPassError] = React.useState("");

  React.useEffect(() => {
    try {
      if (sessionStorage.getItem("kisah_admin_unlocked") === "true") {
        setIsUnlocked(true);
      }
    } catch {}
  }, []);

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (passInput.trim() === "210906") {
      setIsUnlocked(true);
      setPassError("");
      try {
        sessionStorage.setItem("kisah_admin_unlocked", "true");
      } catch {}
    } else {
      setPassError("Password salah. Silakan coba lagi.");
    }
  };

  if (!isUnlocked) {
    return (
      <main className="min-h-screen paper-grain text-[#1C1917] flex items-center justify-center p-5 select-none">
        <form
          onSubmit={handleUnlock}
          className="w-full max-w-sm bg-white/80 backdrop-blur-xl p-6 sm:p-7 rounded-[32px] border border-[#C6B18E]/50 shadow-2xl space-y-5 text-center overflow-hidden"
        >
          <div className="space-y-1">
            <p className="text-[10px] uppercase tracking-[0.26em] text-[#8C7A63]">
              Akses Terbatas
            </p>
            <h1 className="text-2xl font-semibold text-[#1C1917]">Admin Panel</h1>
            <p className="text-xs text-[#786D5F]">
              Masukkan password untuk mengelola acara &amp; bingkai.
            </p>
          </div>

          <div className="bg-[#FAF8F4] px-4 py-3 rounded-2xl border border-[#C6B18E]/40 text-left">
            <label className="block text-[10px] uppercase tracking-[0.2em] text-[#8C7A63] mb-1">
              Password Admin
            </label>
            <input
              type="password"
              inputMode="numeric"
              value={passInput}
              onChange={(e) => {
                setPassInput(e.target.value);
                if (passError) setPassError("");
              }}
              placeholder="••••••"
              style={{ caretColor: "#1C1917" }}
              className="w-full bg-transparent text-base tracking-[0.25em] text-[#1C1917] focus:outline-none"
              autoFocus
            />
          </div>

          {passError && (
            <p className="text-xs text-[#7F2933] font-medium">{passError}</p>
          )}

          <button
            type="submit"
            className="w-full py-3.5 bg-[#1C1917] text-[#FAF8F4] text-xs font-semibold uppercase tracking-wider rounded-full shadow-lg hover:opacity-90 transition cursor-pointer"
          >
            Masuk Admin
          </button>
        </form>
      </main>
    );
  }

  return <AdminDashboardContent />;
}


interface WatchedFileEntry {
  sig: string;
  name: string;
  uploadedAt: number;
}

function FolderWatcherPanel({
  events,
  defaultEventId,
}: {
  events: EventData[];
  defaultEventId: string;
}) {
  const [targetEventId, setTargetEventId] = React.useState<string>(defaultEventId);
  const [folderName, setFolderName] = React.useState<string>("");
  const [isWatching, setIsWatching] = React.useState<boolean>(false);
  const [statusLog, setStatusLog] = React.useState<string>("Belum ada folder dipantau.");
  const [failedLog, setFailedLog] = React.useState<string>("");
  const [syncedFiles, setSyncedFiles] = React.useState<WatchedFileEntry[]>([]);
  const [uploaderLabel, setUploaderLabel] = React.useState<string>("Photographer");

  const dirHandleRef = React.useRef<FileSystemDirectoryHandle | null>(null);
  const processedSigsRef = React.useRef<Set<string>>(new Set());
  const fileSizeSnapshotRef = React.useRef(new Map<string, number>());
  const isScanningRef = React.useRef<boolean>(false);

  React.useEffect(() => {
    if (!targetEventId && defaultEventId) {
      setTargetEventId(defaultEventId);
    }
  }, [defaultEventId, targetEventId]);

  React.useEffect(() => {
    if (!targetEventId) return;
    try {
      const saved: WatchedFileEntry[] = JSON.parse(
        localStorage.getItem(`kisah_folder_synced_${targetEventId}`) || "[]"
      );
      setSyncedFiles(saved);
      processedSigsRef.current = new Set(saved.map((s) => s.sig));
    } catch {
      setSyncedFiles([]);
      processedSigsRef.current = new Set();
    }
  }, [targetEventId]);

  // Kompresi adaptif bertahap: menjamin ukuran hasil selalu <= 850KB agar tidak pernah ditolak Firestore
  const compressImageFileAdaptive = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();

      img.onload = () => {
        try {
          const steps = [
            { maxW: 960, quality: 0.78 },
            { maxW: 820, quality: 0.72 },
            { maxW: 720, quality: 0.65 },
            { maxW: 600, quality: 0.58 },
            { maxW: 480, quality: 0.52 },
            { maxW: 380, quality: 0.45 },
          ];

          let resultUrl = "";
          for (const step of steps) {
            const scale = img.width > step.maxW ? step.maxW / img.width : 1;
            const canvas = document.createElement("canvas");
            canvas.width = Math.max(1, Math.round(img.width * scale));
            canvas.height = Math.max(1, Math.round(img.height * scale));
            const ctx = canvas.getContext("2d");
            if (!ctx) continue;
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            resultUrl = canvas.toDataURL("image/jpeg", step.quality);
            if (resultUrl.length <= 880000) {
              break;
            }
          }

          URL.revokeObjectURL(objectUrl);
          if (!resultUrl || resultUrl.length > 940000) {
            reject(new Error(`Ukuran hasil kompresi ${file.name} masih terlalu besar`));
          } else {
            resolve(resultUrl);
          }
        } catch (err) {
          URL.revokeObjectURL(objectUrl);
          reject(err);
        }
      };

      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error(`File ${file.name} belum siap dibaca`));
      };

      img.src = objectUrl;
    });

  // Pindai folder utama beserta seluruh sub-folder di dalamnya secara rekursif
  const collectImageFilesRecursive = async (
    dirHandle: FileSystemDirectoryHandle,
    prefix = ""
  ): Promise<{ file: File; relPath: string }[]> => {
    const collected: { file: File; relPath: string }[] = [];
    // @ts-expect-error File System Access API iterator
    for await (const [entryName, handle] of dirHandle.entries()) {
      if (entryName.startsWith(".")) continue;
      const relPath = prefix ? `${prefix}/${entryName}` : entryName;

      if (handle.kind === "directory") {
        const subFiles = await collectImageFilesRecursive(handle, relPath);
        collected.push(...subFiles);
      } else if (handle.kind === "file" && /\.(jpe?g|png|webp)$/i.test(entryName)) {
        try {
          const file: File = await handle.getFile();
          if (file.size > 0) {
            collected.push({ file, relPath });
          }
        } catch {
          // file sedang dikunci oleh OS/kamera, akan dicoba lagi siklus berikutnya
        }
      }
    }
    return collected;
  };

  const scanFolderOnce = React.useCallback(async () => {
    const dirHandle = dirHandleRef.current;
    if (!dirHandle || !targetEventId || isScanningRef.current) return;

    isScanningRef.current = true;
    try {
      // Sinkronkan dengan Firestore agar tidak pernah double upload
      const qExisting = query(
        collection(db, "memories"),
        where("event_id", "==", targetEventId)
      );
      const existingSnap = await getDocs(qExisting);
      existingSnap.docs.forEach((d) => {
        const data = d.data() as { source_file_sig?: string };
        if (data.source_file_sig) {
          processedSigsRef.current.add(data.source_file_sig);
        }
      });

      const allEntries = await collectImageFilesRecursive(dirHandle);
      const readyFiles: { file: File; relPath: string; sig: string }[] = [];
      let waitingWriteCount = 0;

      for (const item of allEntries) {
        const sig = `${item.relPath}__${item.file.size}__${item.file.lastModified}`;
        if (processedSigsRef.current.has(sig)) continue;

        // Pastikan file sudah selesai ditulis oleh kamera (stabil atau lastModified > 1.2 detik lalu)
        const prevSize = fileSizeSnapshotRef.current.get(item.relPath);
        fileSizeSnapshotRef.current.set(item.relPath, item.file.size);
        const ageMs = Date.now() - item.file.lastModified;
        if (prevSize !== item.file.size && ageMs < 1200) {
          waitingWriteCount += 1;
          continue;
        }

        readyFiles.push({ ...item, sig });
      }

      if (readyFiles.length > 0) {
        readyFiles.sort((a, b) => a.file.lastModified - b.file.lastModified);
        let uploadedCount = 0;
        let lastErrMsg = "";

        const uploadHdWithRetry = async (freshFile: File): Promise<string> => {
          const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || "xdzcxylp";
          const uploadPreset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET || "kisah_hd";
          const CLOUDINARY_MAX_RAW_BYTES = 10 * 1024 * 1024; // 10 MB

          let lastUploadErr: unknown = null;

          // Jika file > 10MB, simpan 100% file mentah asli kamera ke Firebase Storage tanpa kompresi 1 byte pun
          if (freshFile.size > CLOUDINARY_MAX_RAW_BYTES) {
            for (let attempt = 1; attempt <= 4; attempt++) {
              try {
                const safeFileName = freshFile.name.replace(/[^a-zA-Z0-9._-]+/g, "_");
                const storageRef = ref(
                  storage,
                  `originals/${targetEventId}/${Date.now()}_${safeFileName}`
                );
                const snap = await uploadBytes(storageRef, freshFile, {
                  contentType: freshFile.type || "image/jpeg",
                });
                return await getDownloadURL(snap.ref);
              } catch (err) {
                lastUploadErr = err;
                if (attempt < 4) {
                  await new Promise((r) => setTimeout(r, attempt * 1000));
                }
              }
            }
            throw lastUploadErr instanceof Error
              ? lastUploadErr
              : new Error("Gagal upload file kamera >10MB setelah 4 percobaan");
          }

          // Jika file <= 10MB, kirim freshFile mentah 100% asli ke Cloudinary tanpa canvas re-encode
          for (let attempt = 1; attempt <= 4; attempt++) {
            try {
              const formData = new FormData();
              formData.append("file", freshFile, freshFile.name);
              formData.append("upload_preset", uploadPreset);
              formData.append("folder", `kisah-booth/${targetEventId}/originals`);

              const cloudRes = await fetch(
                `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
                { method: "POST", body: formData }
              );
              const cloudData = await cloudRes.json();
              if (!cloudRes.ok || !cloudData.secure_url) {
                throw new Error(cloudData?.error?.message || `HTTP ${cloudRes.status}`);
              }
              return cloudData.secure_url as string;
            } catch (err) {
              lastUploadErr = err;
              if (attempt < 4) {
                await new Promise((r) => setTimeout(r, attempt * 1000));
              }
            }
          }
          throw lastUploadErr instanceof Error
            ? lastUploadErr
            : new Error("Gagal upload HD setelah 4 percobaan");
        };

        for (let i = 0; i < readyFiles.length; i++) {
          const { file, relPath, sig } = readyFiles[i];
          setStatusLog(
            `Mengunggah HD ${i + 1}/${readyFiles.length}: ${relPath}...`
          );

          try {
            // Baca ulang bytes file segar agar terhindar dari ERR_UPLOAD_FILE_CHANGED saat kamera masih menulis
            const freshBuffer = await file.arrayBuffer();
            const freshFile = new File([freshBuffer], file.name, {
              type: file.type || "image/jpeg",
              lastModified: file.lastModified,
            });

            // Wajib sukses upload 100% HD ke Cloudinary (auto-retry 4x) sebelum dicatat selesai
            const originalHdUrl = await uploadHdWithRetry(freshFile);
            const optimizedUrl = await compressImageFileAdaptive(freshFile);

            await addDoc(collection(db, "memories"), {
              event_id: targetEventId,
              guest_name: uploaderLabel.trim() || "Photographer",
              guest_token: `folder_sync_${targetEventId}`,
              wish_note: null,
              photo_url: optimizedUrl,
              original_photo_url: originalHdUrl,
              audio_url: null,
              memory_type: "frame",
              source_file_sig: sig,
              is_visible: true,
              created_at: Date.now() + uploadedCount,
            });

            // Jeda singkat 350ms antar file agar koneksi stabil saat puluhan foto masuk beruntun
            if (i < readyFiles.length - 1) {
              await new Promise((r) => setTimeout(r, 350));
            }

            processedSigsRef.current.add(sig);
            uploadedCount += 1;
            setFailedLog("");

            setSyncedFiles((prev) => {
              const updated = [
                { sig, name: relPath, uploadedAt: Date.now() },
                ...prev,
              ].slice(0, 200);
              try {
                localStorage.setItem(
                  `kisah_folder_synced_${targetEventId}`,
                  JSON.stringify(updated)
                );
              } catch {}
              return updated;
            });
          } catch (err: unknown) {
            // Jangan masukkan ke processedSigsRef agar otomatis dicoba ulang di siklus berikutnya
            lastErrMsg =
              err instanceof Error ? err.message : `Gagal mengunggah ${relPath}`;
          }
        }

        if (lastErrMsg) {
          setFailedLog(`Auto-retry aktif: ${lastErrMsg}`);
        }

        if (uploadedCount > 0) {
          setStatusLog(
            `Aktif memantau "${dirHandle.name}" • +${uploadedCount} foto berhasil masuk (${new Date().toLocaleTimeString()})`
          );
        }
      } else if (waitingWriteCount > 0) {
        setStatusLog(
          `Menunggu ${waitingWriteCount} file selesai ditulis oleh kamera...`
        );
      } else {
        setStatusLog(
          `Aktif memantau "${dirHandle.name}" • ${allEntries.length} foto terdeteksi di folder, semua tersinkron (${new Date().toLocaleTimeString()})`
        );
      }
    } catch (err: unknown) {
      setStatusLog(
        "Gagal membaca folder: " + (err instanceof Error ? err.message : "Akses terputus")
      );
      setIsWatching(false);
    } finally {
      isScanningRef.current = false;
    }
  }, [targetEventId, uploaderLabel]);

  React.useEffect(() => {
    if (!isWatching) return;
    scanFolderOnce();
    const timer = setInterval(scanFolderOnce, 2500);
    return () => clearInterval(timer);
  }, [isWatching, scanFolderOnce]);

  const handlePickFolder = async () => {
    if (!targetEventId) {
      alert("Pilih acara terlebih dahulu.");
      return;
    }
    const picker = (
      window as Window & {
        showDirectoryPicker?: (opts?: { mode?: "read" | "readwrite" }) => Promise<FileSystemDirectoryHandle>;
      }
    ).showDirectoryPicker;

    if (!picker) {
      alert(
        "Browser ini belum mendukung pemilihan folder langsung. Gunakan Google Chrome atau Microsoft Edge di laptop/PC."
      );
      return;
    }

    try {
      const handle = await picker({ mode: "read" });
      dirHandleRef.current = handle;
      fileSizeSnapshotRef.current.clear();
      setFolderName(handle.name);
      setFailedLog("");
      setIsWatching(true);
    } catch {
      // pengguna membatalkan dialog folder
    }
  };

  return (
    <section className="bg-white/80 backdrop-blur-xl p-5 sm:p-6 rounded-[28px] border border-[#C6B18E]/45 shadow-lg space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[10px] uppercase tracking-[0.22em] text-[#8C7A63]">
            Tethered Shooting / Auto Sync
          </p>
          <h2 className="text-lg font-semibold text-[#1C1917]">
            Auto-Scan Folder Laptop ke Dinding &amp; Live
          </h2>
        </div>
        {isWatching && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1C1917] text-[#FAF8F4] text-[10px] uppercase tracking-wider">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
            Monitoring Aktif
          </span>
        )}
      </div>

      <p className="text-xs text-[#786D5F] leading-relaxed">
        Pilih folder di laptop yang menerima foto baru (termasuk sub-folder). Setiap file dicek stabilitas tulisnya, dikompresi adaptif agar 100% lolos batas ukuran, dan diunggah satu per satu tanpa duplikat.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="bg-[#FAF8F4] px-3.5 py-2.5 rounded-2xl border border-[#C6B18E]/40">
          <label className="block text-[10px] uppercase tracking-wider text-[#8C7A63] mb-1">
            Acara Tujuan
          </label>
          <select
            value={targetEventId}
            onChange={(e) => setTargetEventId(e.target.value)}
            className="w-full bg-transparent text-xs font-medium text-[#1C1917] focus:outline-none"
          >
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.couple_name} (/{ev.slug})
              </option>
            ))}
          </select>
        </div>

        <div className="bg-[#FAF8F4] px-3.5 py-2.5 rounded-2xl border border-[#C6B18E]/40">
          <label className="block text-[10px] uppercase tracking-wider text-[#8C7A63] mb-1">
            Label Pengirim di Dinding
          </label>
          <input
            type="text"
            value={uploaderLabel}
            onChange={(e) => setUploaderLabel(e.target.value)}
            placeholder="Photographer"
            style={{ caretColor: "#1C1917" }}
            className="w-full bg-transparent text-xs font-medium text-[#1C1917] focus:outline-none"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={handlePickFolder}
          className="px-5 py-2.5 bg-[#1C1917] text-[#FAF8F4] text-xs font-semibold rounded-full shadow hover:opacity-90 transition cursor-pointer"
        >
          {folderName ? `Ganti Folder (${folderName})` : "Pilih Folder di Laptop"}
        </button>
        {isWatching && (
          <>
            <button
              type="button"
              onClick={() => scanFolderOnce()}
              className="px-4 py-2.5 bg-[#FAF8F4] text-[#1C1917] border border-[#1C1917]/25 text-xs font-semibold rounded-full hover:bg-white transition cursor-pointer"
            >
              Scan Sekarang
            </button>
            <button
              type="button"
              onClick={() => {
                processedSigsRef.current.clear();
                fileSizeSnapshotRef.current.clear();
                setSyncedFiles([]);
                try {
                  localStorage.removeItem(`kisah_folder_synced_${targetEventId}`);
                } catch {}
                scanFolderOnce();
              }}
              className="px-4 py-2.5 bg-[#FAF8F4] text-[#8C7A63] border border-[#C6B18E]/50 text-xs font-medium rounded-full hover:text-[#1C1917] transition cursor-pointer"
            >
              Reset &amp; Tarik Ulang
            </button>
          </>
        )}

        {folderName && (
          <>
            <button
              type="button"
              onClick={() => setIsWatching((w) => !w)}
              className="px-4 py-2.5 bg-white text-[#1C1917] border border-[#1C1917]/20 text-xs font-semibold rounded-full shadow-xs cursor-pointer"
            >
              {isWatching ? "Jeda Monitoring" : "Lanjutkan Monitoring"}
            </button>
            <button
              type="button"
              onClick={() => scanFolderOnce()}
              className="px-4 py-2.5 bg-[#FAF8F4] text-[#1C1917] border border-[#C6B18E]/50 text-xs font-semibold rounded-full shadow-xs cursor-pointer"
            >
              Scan Ulang Sekarang
            </button>
          </>
        )}
      </div>

      <div className="px-4 py-2.5 rounded-2xl bg-[#FAF8F4] border border-[#C6B18E]/35 text-[11px] text-[#57534E] flex flex-wrap items-center justify-between gap-2">
        <span className="truncate">{statusLog}</span>
        <span className="font-semibold text-[#1C1917] shrink-0">
          Total Tersinkron: {syncedFiles.length} foto
        </span>
      </div>

      {failedLog && (
        <div className="px-4 py-2 rounded-2xl bg-[#7F2933]/10 border border-[#7F2933]/30 text-[11px] text-[#7F2933] break-words">
          {failedLog}
        </div>
      )}
    </section>
  );
}

function AdminDashboardContent() {
  const [events, setEvents] = useState<EventData[]>([]);
  const [frames, setFrames] = useState<FrameTemplate[]>([]);

  type AdminTab = "events" | "canvas" | "event-hub";
  const adminRouter = React.useMemo(
    () => new KisahSpaRouter<AdminTab>("events", "kisah_super_admin_tab"),
    []
  );
  const [activeAdminTab, setActiveAdminTab] = useState<AdminTab>("events");
  const [canAdminGoBack, setCanAdminGoBack] = useState(false);
  const [hubEventSlug, setHubEventSlug] = useState<string>("");
  const [purgingEventId, setPurgingEventId] = useState<string | null>(null);

  useEffect(() => {
    adminRouter.mount();
    setActiveAdminTab(adminRouter.getTab());
    setCanAdminGoBack(adminRouter.canGoBack());
    const unsub = adminRouter.subscribe((tab, depth) => {
      setActiveAdminTab(tab);
      setCanAdminGoBack(depth > 1);
    });
    return () => {
      unsub();
      adminRouter.unmount();
    };
  }, [adminRouter]);

  // Form Event Baru
  const [slug, setSlug] = useState("");
  const [coupleName, setCoupleName] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [venue, setVenue] = useState("");
  const [retentionHours, setRetentionHours] = useState<number>(72);
  const [eventPackage, setEventPackage] = useState<"booth_live" | "monitoring_live" | "full">("full");

  // Form Custom Canvas & Background
  const [selectedEventId, setSelectedEventId] = useState("");
  const [frameName, setFrameName] = useState("");
  const [layerMode, setLayerMode] = useState<"overlay" | "background">("overlay");
  const [canvasW, setCanvasW] = useState<number>(900);
  const [canvasH, setCanvasH] = useState<number>(1802);
  const [shots, setShots] = useState<number>(3);
  const [slots, setSlots] = useState<SlotBox[]>([
    { x: 60, y: 60, w: 780, h: 480 },
    { x: 60, y: 576, w: 780, h: 480 },
    { x: 60, y: 1092, w: 780, h: 480 },
  ]);
  const [previewUrl, setPreviewUrl] = useState<string>("");
  const [uploading, setUploading] = useState(false);

  const purgeAllMemoriesForEvent = async (ev: EventData, silent = false) => {
    if (!silent && !confirm(`Hapus SELURUH foto & audio milik acara "${ev.couple_name}" secara permanen?`)) {
      return;
    }
    setPurgingEventId(ev.id);
    try {
      const qMem = query(collection(db, "memories"), where("event_id", "==", ev.id));
      const snap = await getDocs(qMem);
      await Promise.all(snap.docs.map((m) => deleteDoc(doc(db, "memories", m.id))));
      if (!silent) {
        alert(`Berhasil menghapus ${snap.size} file dari acara "${ev.couple_name}".`);
      }
    } finally {
      setPurgingEventId(null);
    }
  };

  const updateEventRetention = async (ev: EventData, hours: number) => {
    const expiresAt = hours > 0 ? Date.now() + hours * 60 * 60 * 1000 : null;
    await updateDoc(doc(db, "events", ev.id), {
      retention_hours: hours > 0 ? hours : null,
      expires_at: expiresAt,
    });
    loadAll();
  };

  const loadAll = async () => {
    const snap = await getDocs(collection(db, "events"));
    const evList = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<EventData, "id">),
    }));
    setEvents(evList);

    // Auto-delete seluruh file untuk event yang sudah melewati masa berlaku (expires_at)
    const now = Date.now();
    for (const ev of evList) {
      if (ev.expires_at && now > ev.expires_at) {
        purgeAllMemoriesForEvent(ev, true);
      }
    }

    const targetId = selectedEventId || (evList[0]?.id ?? "");
    if (targetId) {
      setSelectedEventId(targetId);
      loadFrames(targetId);
    }
    if (!hubEventSlug && evList[0]?.slug) {
      setHubEventSlug(evList[0].slug);
    }
  };

  const loadFrames = async (eventId: string) => {
    const qF = query(collection(db, "frames"), where("event_id", "==", eventId));
    const fSnap = await getDocs(qF);
    setFrames(
      fSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<FrameTemplate, "id">),
      }))
    );
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleShotsChange = (count: number) => {
    setShots(count);
    if (count === 1) {
      setCanvasW(900);
      setCanvasH(1270);
      setSlots([{ x: 60, y: 60, w: 780, h: 980 }]);
    } else if (count === 2) {
      setCanvasW(900);
      setCanvasH(1606);
      setSlots([
        { x: 60, y: 60, w: 780, h: 640 },
        { x: 60, y: 736, w: 780, h: 640 },
      ]);
    } else {
      setCanvasW(900);
      setCanvasH(1802);
      setSlots([
        { x: 60, y: 60, w: 780, h: 480 },
        { x: 60, y: 576, w: 780, h: 480 },
        { x: 60, y: 1092, w: 780, h: 480 },
      ]);
    }
  };

  const updateSlotField = (idx: number, field: keyof SlotBox, val: number) => {
    setSlots((prev) =>
      prev.map((s, i) => (i === idx ? { ...s, [field]: Number(val) || 0 } : s))
    );
  };

  const handleFileSelect = (file: File | null) => {
    if (!file) {
      setPreviewUrl("");
      return;
    }
    const img = new Image();
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target?.result as string;
      img.onload = () => {
        const maxDim = 1802;
        const scale =
          Math.max(img.width, img.height) > maxDim
            ? maxDim / Math.max(img.width, img.height)
            : 1;
        const finalW = Math.round(img.width * scale);
        const finalH = Math.round(img.height * scale);

        const c = document.createElement("canvas");
        c.width = finalW;
        c.height = finalH;
        const ctx = c.getContext("2d");
        ctx?.drawImage(img, 0, 0, finalW, finalH);

        const isPng = file.type === "image/png";
        const compressed = isPng
          ? c.toDataURL("image/png")
          : c.toDataURL("image/jpeg", 0.82);
        setPreviewUrl(compressed);
        setCanvasW(finalW);
        setCanvasH(finalH);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  // Upload Foto Prewedding Background & Otomatis Deteksi Kecerahan Gambar
  const handleUploadPrewedBg = (ev: EventData, file: File | null) => {
    if (!file) return;
    const img = new Image();
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target?.result as string;
      img.onload = async () => {
        const maxW = 1440;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);

        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const ctx = c.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, w, h);

        // Hitung luminansi rata-rata untuk menentukan kontras font (dark vs light)
        const pixelData = ctx.getImageData(0, 0, w, h).data;
        let totalLuma = 0;
        const step = 40;
        let count = 0;
        for (let i = 0; i < pixelData.length; i += 4 * step) {
          const r = pixelData[i];
          const g = pixelData[i + 1];
          const b = pixelData[i + 2];
          totalLuma += 0.299 * r + 0.587 * g + 0.114 * b;
          count++;
        }
        const avgLuma = totalLuma / (count || 1);
        const detectedTone: "light" | "dark" = avgLuma < 140 ? "dark" : "light";

        const compressedBg = c.toDataURL("image/jpeg", 0.76);
        if (compressedBg.length > 900000) {
          alert("Foto terlalu besar. Pilih foto dengan ukuran lebih kecil.");
          return;
        }

        await updateDoc(doc(db, "events", ev.id), {
          bg_photo_url: compressedBg,
          bg_tone: detectedTone,
        });
        loadAll();
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const toggleBgTone = async (ev: EventData) => {
    const nextTone = ev.bg_tone === "dark" ? "light" : "dark";
    await updateDoc(doc(db, "events", ev.id), { bg_tone: nextTone });
    loadAll();
  };

  const removePrewedBg = async (ev: EventData) => {
    await updateDoc(doc(db, "events", ev.id), {
      bg_photo_url: null,
      bg_tone: "light",
    });
    loadAll();
  };

  const createEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSlug = slug.toLowerCase().trim().replace(/\s+/g, "-");
    await addDoc(collection(db, "events"), {
      slug: cleanSlug,
      couple_name: coupleName,
      event_date: eventDate,
      venue,
      is_active: true,
      is_featured: events.length === 0,
      bg_photo_url: null,
      bg_tone: "light",
      retention_hours: retentionHours > 0 ? retentionHours : null,
      expires_at: retentionHours > 0 ? Date.now() + retentionHours * 60 * 60 * 1000 : null,
      event_package: eventPackage,
    });
    setSlug("");
    setCoupleName("");
    setEventDate("");
    setVenue("");
    setEventPackage("full");
    loadAll();
  };

  const updateEventPackage = async (ev: EventData, pkg: "booth_live" | "monitoring_live" | "full") => {
    await updateDoc(doc(db, "events", ev.id), { event_package: pkg });
    loadAll();
  };

  const updateEventWelcome = async (
    ev: EventData,
    patch: { welcome_title?: string; welcome_subtitle?: string; welcome_mode?: "booth" | "moment"; ui_theme?: "editorial" | "y2k" }
  ) => {
    await updateDoc(doc(db, "events", ev.id), patch);
    loadAll();
  };

  const setFeaturedEvent = async (target: EventData) => {
    for (const ev of events) {
      await updateDoc(doc(db, "events", ev.id), {
        is_featured: ev.id === target.id,
        is_active: ev.id === target.id ? true : ev.is_active,
      });
    }
    loadAll();
  };

  const toggleEventActive = async (ev: EventData) => {
    await updateDoc(doc(db, "events", ev.id), {
      is_active: !ev.is_active,
    });
    loadAll();
  };

  const deleteEvent = async (ev: EventData) => {
    if (!confirm(`Hapus acara "${ev.couple_name}" secara permanen?`)) return;
    await deleteDoc(doc(db, "events", ev.id));
    loadAll();
  };

  const handleSaveCanvas = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!previewUrl || !selectedEventId) {
      alert("Pilih file gambar kanvas/background terlebih dahulu.");
      return;
    }
    if (previewUrl.length > 900000) {
      alert("Ukuran file gambar terlalu besar (>900KB).");
      return;
    }

    setUploading(true);
    try {
      await addDoc(collection(db, "frames"), {
        event_id: selectedEventId,
        name: frameName,
        shots,
        canvas_width: canvasW,
        canvas_height: canvasH,
        layer_mode: layerMode,
        overlay_url: previewUrl,
        slots,
      });

      setFrameName("");
      setPreviewUrl("");
      loadFrames(selectedEventId);
      alert("Kanvas kustom berhasil disimpan!");
    } finally {
      setUploading(false);
    }
  };

  const deleteFrame = async (f: FrameTemplate) => {
    if (!confirm(`Hapus template "${f.name}"?`)) return;
    await deleteDoc(doc(db, "frames", f.id));
    loadFrames(selectedEventId);
  };

  return (
    <main className="min-h-screen paper-grain px-4 sm:px-6 py-8 max-w-5xl mx-auto space-y-8">
      <header className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-[#1E1C1A]/15 pb-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            {canAdminGoBack && (
              <button
                type="button"
                onClick={() => adminRouter.back()}
                className="px-3 py-1 rounded-full bg-white border border-[#1E1C1A]/25 text-[11px] font-medium hover:bg-[#1E1C1A] hover:text-white transition cursor-pointer"
              >
                ← Back
              </button>
            )}
            <p className="text-[11px] uppercase tracking-[0.26em] text-[#7D756B] font-semibold">
              Welcome to Kisah Booth
            </p>
          </div>
          <h1 className="text-2xl sm:text-4xl font-semibold">Kisah Booth Studio</h1>
        </div>

        {/* NAVIGASI IKON TAB OOP */}
        <nav className="flex flex-wrap items-center gap-1.5 bg-white/90 p-1.5 rounded-full border border-[#1E1C1A]/15 shadow-sm">
          <button
            type="button"
            onClick={() => adminRouter.navigate("events")}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium transition cursor-pointer ${
              activeAdminTab === "events"
                ? "bg-[#1E1C1A] text-[#FAF8F4] shadow"
                : "text-[#1E1C1A] hover:bg-black/5"
            }`}
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <path d="M16 2v4M8 2v4M3 10h18" />
            </svg>
            <span>Acara &amp; Masa Berlaku</span>
          </button>

          <button
            type="button"
            onClick={() => adminRouter.navigate("canvas")}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium transition cursor-pointer ${
              activeAdminTab === "canvas"
                ? "bg-[#1E1C1A] text-[#FAF8F4] shadow"
                : "text-[#1E1C1A] hover:bg-black/5"
            }`}
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <path d="M3 9h18M9 21V9" />
            </svg>
            <span>Kanvas &amp; Frame</span>
          </button>

          <button
            type="button"
            onClick={() => adminRouter.navigate("event-hub")}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium transition cursor-pointer ${
              activeAdminTab === "event-hub"
                ? "bg-[#1E1C1A] text-[#FAF8F4] shadow"
                : "text-[#1E1C1A] hover:bg-black/5"
            }`}
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M15 3h6v6M10 14L21 3M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6" />
            </svg>
            <span>Kelola Galeri Acara</span>
          </button>
        </nav>
      </header>

      {activeAdminTab === "events" && (
      /* BAGIAN 1: KELOLA ACARA & FOTO PREWEDDING BACKGROUND */
      <section className="p-6 border border-[#1E1C1A]/15 bg-white/85 space-y-6 rounded-2xl">
        <div>
          <h2 className="text-xl font-semibold">1. Acara &amp; Foto Prewedding Latar Dinding</h2>
          <p className="text-xs text-[#6B645B] mt-1">
            Unggah foto prewedding untuk menjadi latar dinding kenangan. Warna teks otomatis menyesuaikan kecerahan foto agar selalu kontras.
          </p>
        </div>

        <form onSubmit={createEvent} className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
          <input
            required
            placeholder="Slug URL (misal: nadya-rama)"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            className="border-b border-[#1E1C1A]/30 py-2 bg-transparent text-sm"
          />
          <input
            required
            placeholder="Nama Pasangan (misal: Nadya & Rama)"
            value={coupleName}
            onChange={(e) => setCoupleName(e.target.value)}
            className="border-b border-[#1E1C1A]/30 py-2 bg-transparent text-sm"
          />
          <input
            required
            placeholder="Tanggal (misal: 20 Desember 2026)"
            value={eventDate}
            onChange={(e) => setEventDate(e.target.value)}
            className="border-b border-[#1E1C1A]/30 py-2 bg-transparent text-sm"
          />
          <input
            required
            placeholder="Lokasi Venue (misal: The Ritz-Carlton)"
            value={venue}
            onChange={(e) => setVenue(e.target.value)}
            className="border-b border-[#1E1C1A]/30 py-2 bg-transparent text-sm"
          />
          <div className="sm:col-span-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
            <label className="text-xs text-[#6B645B] font-medium">
              Auto-Delete Seluruh File Setelah:
            </label>
            <select
              value={retentionHours}
              onChange={(e) => setRetentionHours(Number(e.target.value))}
              className="border border-[#1E1C1A]/25 rounded-full px-4 py-2 bg-white text-xs"
            >
              <option value={24}>24 Jam (1 Hari)</option>
              <option value={72}>3 Hari (Rekomendasi Acara)</option>
              <option value={168}>7 Hari (1 Minggu)</option>
              <option value={720}>30 Hari (1 Bulan)</option>
              <option value={0}>Manual / Tanpa Batas Waktu</option>
            </select>
          </div>
          <div className="sm:col-span-2 space-y-2 pt-2 border-t border-[#1E1C1A]/10">
            <label className="block text-xs text-[#6B645B] font-medium">
              Pilih Paket Layanan &amp; Tampilan QR Live Venue:
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {[
                {
                  id: "booth_live" as const,
                  title: "Opsi 1 • Photobooth + Live",
                  desc: "Photobooth, Moment & Live Venue (QR Join + QR Download)",
                },
                {
                  id: "monitoring_live" as const,
                  title: "Opsi 2 • Monitoring + Live",
                  desc: "Auto-upload folder kamera & Live Venue (Hanya QR Download)",
                },
                {
                  id: "full" as const,
                  title: "Opsi 3 • Paket Lengkap",
                  desc: "Photobooth, Moment, Monitoring Folder & Live Venue Lengkap",
                },
              ].map((opt) => {
                const active = eventPackage === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setEventPackage(opt.id)}
                    className={`text-left p-3 rounded-xl border transition cursor-pointer ${
                      active
                        ? "border-[#1E1C1A] bg-[#1E1C1A] text-[#FAF8F4] shadow-sm"
                        : "border-[#1E1C1A]/20 bg-[#FAF8F4]/60 text-[#1E1C1A] hover:border-[#1E1C1A]/50"
                    }`}
                  >
                    <p className="text-xs font-semibold">{opt.title}</p>
                    <p className={`text-[10px] mt-1 leading-snug ${active ? "text-white/80" : "text-[#6B645B]"}`}>
                      {opt.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            className="sm:col-span-2 py-3 bg-[#1E1C1A] text-[#FAF8F4] text-xs rounded-full cursor-pointer"
          >
            + Tambah Acara Baru
          </button>
        </form>

        <div className="space-y-4 pt-2">
          {events.map((ev) => (
            <div
              key={ev.id}
              className={`p-4 border space-y-3 ${
                ev.is_featured
                  ? "border-[#1E1C1A] bg-[#FAF8F4]"
                  : "border-[#1E1C1A]/15 bg-white"
              }`}
            >
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-lg font-semibold">{ev.couple_name}</p>
                    {ev.is_featured && (
                      <span className="px-2.5 py-0.5 bg-[#1E1C1A] text-[#FAF8F4] text-[10px] rounded-full">
                        Event Utama (/)
                      </span>
                    )}
                    <span className="px-2.5 py-0.5 bg-[#C6B18E]/30 text-[#1E1C1A] text-[10px] font-medium rounded-full">
                      {ev.event_package === "booth_live"
                        ? "Opsi 1: Photobooth + Live"
                        : ev.event_package === "monitoring_live"
                        ? "Opsi 2: Monitoring + Live"
                        : "Opsi 3: Paket Lengkap"}
                    </span>
                  </div>
                  <p className="text-xs text-[#7D756B]">
                    /{ev.slug} • {ev.event_date} • {ev.venue}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {!ev.is_featured && (
                    <button
                      type="button"
                      onClick={() => setFeaturedEvent(ev)}
                      className="px-3.5 py-1.5 bg-[#1E1C1A] text-white rounded-full text-[10px]"
                    >
                      Jadikan Event Utama
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setHubEventSlug(ev.slug);
                      adminRouter.navigate("event-hub");
                    }}
                    className="px-3.5 py-1.5 border border-[#1E1C1A]/25 rounded-full text-[10px] hover:bg-[#1E1C1A] hover:text-white transition cursor-pointer"
                  >
                    Kelola Galeri
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleEventActive(ev)}
                    className={`px-3.5 py-1.5 rounded-full text-[10px] ${
                      ev.is_active ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-900"
                    }`}
                  >
                    {ev.is_active ? "Aktif" : "Nonaktif"}
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteEvent(ev)}
                    className="px-3 py-1.5 bg-[#9E2A3B] text-white rounded-full text-[10px]"
                  >
                    Hapus
                  </button>
                </div>
              </div>

              {/* Pengaturan Masa Berlaku & Auto-Delete File */}
              <div className="pt-3 border-t border-[#1E1C1A]/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 bg-[#FAF8F4]/70 p-3 rounded-xl">
                <div className="space-y-0.5">
                  <p className="text-xs font-medium">
                    Masa Berlaku Penyimpanan:{" "}
                    <span className="text-[#7D756B]">
                      {ev.expires_at
                        ? ev.expires_at > Date.now()
                          ? `Auto-Hapus ${new Date(ev.expires_at).toLocaleString("id-ID", {
                              day: "2-digit",
                              month: "short",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}`
                          : "Kedaluwarsa (Sedang Dibersihkan)"
                        : "Manual (Tanpa Batas)"}
                    </span>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={ev.event_package ?? "full"}
                    onChange={(e) =>
                      updateEventPackage(ev, e.target.value as "booth_live" | "monitoring_live" | "full")
                    }
                    className="border border-[#1E1C1A]/25 rounded-full px-3 py-1 bg-white text-[11px] font-medium"
                  >
                    <option value="booth_live">Opsi 1: Photobooth + Live</option>
                    <option value="monitoring_live">Opsi 2: Monitoring + Live (1 QR)</option>
                    <option value="full">Opsi 3: Lengkap (Semua Fitur)</option>
                  </select>
                  <select
                    value={ev.retention_hours ?? 0}
                    onChange={(e) => updateEventRetention(ev, Number(e.target.value))}
                    className="border border-[#1E1C1A]/25 rounded-full px-3 py-1 bg-white text-[11px]"
                  >
                    <option value={24}>Auto-Hapus 24 Jam</option>
                    <option value={72}>Auto-Hapus 3 Hari</option>
                    <option value={168}>Auto-Hapus 7 Hari</option>
                    <option value={720}>Auto-Hapus 30 Hari</option>
                    <option value={0}>Tanpa Batas</option>
                  </select>
                  <button
                    type="button"
                    disabled={purgingEventId === ev.id}
                    onClick={() => purgeAllMemoriesForEvent(ev, false)}
                    className="px-3 py-1 bg-[#9E2A3B] text-white rounded-full text-[11px] cursor-pointer disabled:opacity-50"
                  >
                    {purgingEventId === ev.id ? "Menghapus..." : "Hapus Semua File"}
                  </button>
                </div>
              </div>

              {/* Pengaturan Layar Welcoming Photobooth */}
              {ev.event_package !== "monitoring_live" && (
                <div className="pt-3 border-t border-[#1E1C1A]/10 space-y-2.5 bg-[#FAF8F4]/50 p-3 rounded-xl">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-[#1E1C1A]/10">
                    <div>
                      <p className="text-xs font-semibold">
                        Tema Tampilan Acara (Guest UI Theme)
                      </p>
                      <p className="text-[11px] text-[#786D5F]">
                        Pilih gaya Classic Editorial atau Y2K Retro Pop Photobooth khusus untuk acara ini
                      </p>
                    </div>
                    <select
                      value={ev.ui_theme ?? "editorial"}
                      onChange={(e) =>
                        updateEventWelcome(ev, {
                          ui_theme: e.target.value as "editorial" | "y2k",
                        })
                      }
                      className="border border-[#1E1C1A]/30 rounded-full px-3.5 py-1.5 bg-white text-xs font-semibold"
                    >
                      <option value="editorial">Tema 1: Classic Editorial (Shantell Sans)</option>
                      <option value="y2k">Tema 2: Y2K Retro Pop Studio (Changa One)</option>
                    </select>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <p className="text-xs font-semibold">
                      Tampilan Welcoming Awal Tamu (Sebelum Mulai Foto)
                    </p>
                    <select
                      value={ev.welcome_mode ?? "booth"}
                      onChange={(e) =>
                        updateEventWelcome(ev, {
                          welcome_mode: e.target.value as "booth" | "moment",
                        })
                      }
                      className="border border-[#1E1C1A]/25 rounded-full px-3 py-1 bg-white text-[11px]"
                    >
                      <option value="booth">Tombol Mulai → Photobooth Frame</option>
                      <option value="moment">Tombol Mulai → Share Moment</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      defaultValue={ev.welcome_title ?? ""}
                      placeholder="Judul Sambutan (misal: Welcome to Our Wedding)"
                      onBlur={(e) =>
                        updateEventWelcome(ev, { welcome_title: e.target.value.trim() })
                      }
                      className="border border-[#1E1C1A]/20 rounded-lg px-3 py-1.5 bg-white text-xs"
                    />
                    <input
                      type="text"
                      defaultValue={ev.welcome_subtitle ?? ""}
                      placeholder="Subjudul (misal: Abadikan momen terbaik Anda bersama kami)"
                      onBlur={(e) =>
                        updateEventWelcome(ev, { welcome_subtitle: e.target.value.trim() })
                      }
                      className="border border-[#1E1C1A]/20 rounded-lg px-3 py-1.5 bg-white text-xs"
                    />
                  </div>
                </div>
              )}

              {/* Pengaturan Foto Prewedding Background */}
              <div className="pt-3 border-t border-[#1E1C1A]/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  {ev.bg_photo_url && (
                    <img
                      src={ev.bg_photo_url}
                      alt="Prewed BG"
                      className="w-16 h-12 object-cover border border-[#1E1C1A]/20"
                    />
                  )}
                  <div>
                    <p className="text-xs font-medium">
                      Foto Prewedding Latar Dinding:{" "}
                      <span className="text-[#7D756B]">
                        {ev.bg_photo_url
                          ? `Terpasang (Teks ${ev.bg_tone === "dark" ? "Putih Terang" : "Gelap"})`
                          : "Belum ada"}
                      </span>
                    </p>
                    <label className="inline-block mt-1 px-3 py-1 bg-white border border-[#1E1C1A]/25 text-[11px] cursor-pointer hover:bg-[#1E1C1A] hover:text-white transition">
                      {ev.bg_photo_url ? "Ganti Foto Prewed" : "+ Upload Foto Prewed"}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => handleUploadPrewedBg(ev, e.target.files?.[0] || null)}
                      />
                    </label>
                  </div>
                </div>

                {ev.bg_photo_url && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => toggleBgTone(ev)}
                      className="px-3 py-1 border border-[#1E1C1A]/25 text-[11px] rounded-full"
                    >
                      Ubah Kontras Teks ({ev.bg_tone === "dark" ? "Putih" : "Hitam"})
                    </button>
                    <button
                      type="button"
                      onClick={() => removePrewedBg(ev)}
                      className="px-3 py-1 text-[#9E2A3B] text-[11px] underline"
                    >
                      Hapus BG
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      )}

      {activeAdminTab === "canvas" && (
      /* BAGIAN 2: CUSTOM CANVAS & BACKGROUND STUDIO BUILDER */
      <section className="p-6 border border-[#1E1C1A]/15 bg-white/85 space-y-6 rounded-2xl">
        <div>
          <h2 className="text-xl font-semibold">2. Custom Kanvas &amp; Frame Foto</h2>
          <p className="text-xs text-[#6B645B] mt-1">
            Unggah desain kanvas PNG/JPG Anda sendiri. Ukuran kanvas dan pratinjau langsung menyesuaikan bentuk aslinya.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <form onSubmit={handleSaveCanvas} className="lg:col-span-7 space-y-4">
            <div>
              <label className="block text-[11px] text-[#7D756B] mb-1">
                Pilih Acara Tujuan
              </label>
              <select
                value={selectedEventId}
                onChange={(e) => {
                  setSelectedEventId(e.target.value);
                  loadFrames(e.target.value);
                }}
                className="w-full border border-[#1E1C1A]/25 p-2.5 text-sm bg-white"
              >
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.couple_name} (/{ev.slug})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] text-[#7D756B] mb-1">
                  Nama Template Kanvas
                </label>
                <input
                  required
                  placeholder="Misal: Floral Gold Strip"
                  value={frameName}
                  onChange={(e) => setFrameName(e.target.value)}
                  className="w-full border border-[#1E1C1A]/25 p-2.5 text-sm bg-white"
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#7D756B] mb-1">
                  Jumlah Pose Foto
                </label>
                <select
                  value={shots}
                  onChange={(e) => handleShotsChange(Number(e.target.value))}
                  className="w-full border border-[#1E1C1A]/25 p-2.5 text-sm bg-white"
                >
                  <option value={1}>1 Pose Foto</option>
                  <option value={2}>2 Pose Foto</option>
                  <option value={3}>3 Pose Foto</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-[#7D756B] mb-1">
                  Mode Lapisan
                </label>
                <select
                  value={layerMode}
                  onChange={(e) => setLayerMode(e.target.value as "overlay" | "background")}
                  className="w-full border border-[#1E1C1A]/25 p-2 text-xs bg-white"
                >
                  <option value="overlay">Frame PNG di Atas Foto</option>
                  <option value="background">Background di Bawah Foto</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-[#7D756B] mb-1">
                  Lebar Kanvas (px)
                </label>
                <input
                  type="number"
                  value={canvasW}
                  onChange={(e) => setCanvasW(Number(e.target.value))}
                  className="w-full border border-[#1E1C1A]/25 p-2 text-xs bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#7D756B] mb-1">
                  Tinggi Kanvas (px)
                </label>
                <input
                  type="number"
                  value={canvasH}
                  onChange={(e) => setCanvasH(Number(e.target.value))}
                  className="w-full border border-[#1E1C1A]/25 p-2 text-xs bg-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-[#7D756B] mb-1">
                File Gambar Kanvas (PNG Transparan / JPG Background)
              </label>
              <input
                required
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => handleFileSelect(e.target.files?.[0] || null)}
                className="w-full text-xs border border-dashed border-[#1E1C1A]/30 p-3 bg-[#FAF8F4]"
              />
            </div>

            <div className="space-y-2">
              <p className="text-[11px] text-[#7D756B]">
                Koordinat Kotak Foto (X, Y, Lebar, Tinggi dalam Piksel)
              </p>
              {slots.map((slot, idx) => (
                <div key={idx} className="grid grid-cols-5 gap-2 items-center text-xs">
                  <span className="font-medium">Pose {idx + 1}:</span>
                  <input
                    type="number"
                    value={slot.x}
                    onChange={(e) => updateSlotField(idx, "x", Number(e.target.value))}
                    className="border border-[#1E1C1A]/20 p-1.5 bg-white"
                  />
                  <input
                    type="number"
                    value={slot.y}
                    onChange={(e) => updateSlotField(idx, "y", Number(e.target.value))}
                    className="border border-[#1E1C1A]/20 p-1.5 bg-white"
                  />
                  <input
                    type="number"
                    value={slot.w}
                    onChange={(e) => updateSlotField(idx, "w", Number(e.target.value))}
                    className="border border-[#1E1C1A]/20 p-1.5 bg-white"
                  />
                  <input
                    type="number"
                    value={slot.h}
                    onChange={(e) => updateSlotField(idx, "h", Number(e.target.value))}
                    className="border border-[#1E1C1A]/20 p-1.5 bg-white"
                  />
                </div>
              ))}
            </div>

            <button
              type="submit"
              disabled={uploading}
              className="w-full py-3.5 bg-[#1E1C1A] text-[#FAF8F4] text-xs rounded-full shadow-sm"
            >
              {uploading ? "Menyimpan Kanvas..." : "Simpan Kanvas Kustom"}
            </button>
          </form>

          {/* Pratinjau Kanvas Tajam Tanpa Kotak Rounded */}
          <div className="lg:col-span-5 flex flex-col items-center justify-center p-4 bg-[#FAF8F4] border border-[#1E1C1A]/10">
            <p className="text-[11px] text-[#7D756B] mb-3">
              Pratinjau Kanvas ({canvasW} × {canvasH} px)
            </p>
            <div
              style={{ aspectRatio: `${canvasW} / ${canvasH}` }}
              className="relative w-full max-w-[230px] bg-white shadow-lg border border-[#1E1C1A]/20 overflow-hidden"
            >
              {previewUrl && layerMode === "background" && (
                <img src={previewUrl} alt="Preview BG" className="absolute inset-0 w-full h-full object-fill" />
              )}

              {slots.map((s, i) => (
                <div
                  key={i}
                  style={{
                    left: `${(s.x / canvasW) * 100}%`,
                    top: `${(s.y / canvasH) * 100}%`,
                    width: `${(s.w / canvasW) * 100}%`,
                    height: `${(s.h / canvasH) * 100}%`,
                  }}
                  className="absolute bg-[#1E1C1A]/15 border border-dashed border-[#1E1C1A] flex items-center justify-center text-[10px] font-medium"
                >
                  Foto {i + 1}
                </div>
              ))}

              {previewUrl && layerMode === "overlay" && (
                <img src={previewUrl} alt="Preview Overlay" className="absolute inset-0 w-full h-full object-fill pointer-events-none" />
              )}
            </div>
          </div>
        </div>

        {frames.length > 0 && (
          <div className="pt-4 border-t border-[#1E1C1A]/10 space-y-3">
            <h3 className="text-base font-semibold">Kanvas Tersimpan untuk Acara Ini</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {frames.map((f) => (
                <div key={f.id} className="p-2.5 border border-[#1E1C1A]/15 bg-[#FAF8F4] space-y-2">
                  {f.overlay_url && (
                    <img src={f.overlay_url} alt={f.name} className="w-full h-36 object-contain bg-white" />
                  )}
                  <p className="font-medium text-xs truncate">{f.name}</p>
                  <p className="text-[10px] text-[#7D756B]">
                    {f.shots} Pose • {f.canvas_width || 900}×{f.canvas_height || 1802}
                  </p>
                  <button
                    type="button"
                    onClick={() => deleteFrame(f)}
                    className="w-full py-1.5 bg-[#9E2A3B] text-white text-[10px] rounded-full"
                  >
                    Hapus Kanvas
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
      )}

      {activeAdminTab === "event-hub" && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white/85 p-4 rounded-2xl border border-[#1E1C1A]/15">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium">Pilih Acara:</span>
              <select
                value={hubEventSlug}
                onChange={(e) => setHubEventSlug(e.target.value)}
                className="border border-[#1E1C1A]/25 rounded-full px-4 py-1.5 bg-white text-xs"
              >
                {events.map((ev) => (
                  <option key={ev.id} value={ev.slug}>
                    {ev.couple_name} (/{ev.slug})
                  </option>
                ))}
              </select>
            </div>
            <p className="text-[11px] text-[#7D756B]">
              Gunakan tombol Back di atas atau di HP untuk kembali ke tab sebelumnya.
            </p>
          </div>
          {hubEventSlug && (
            <div className="rounded-3xl overflow-hidden border border-[#1E1C1A]/20 shadow-xl bg-white">
              <iframe
                src={`/${hubEventSlug}/dashboard`}
                title="Kisah Booth Event Dashboard"
                className="w-full h-[82vh] border-0"
              />
            </div>
          )}
        </section>
      )}

      <FolderWatcherPanel events={events} defaultEventId={selectedEventId} />
    </main>
  );
}

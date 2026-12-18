/**
 * Kisah Booth DSLR Bridge (Windows 10/11 • Nikon & Canon)
 * Menghubungkan digiCamControl (http://localhost:5513) + Silent Print 4R
 * ke halaman kiosk /[slug]/studio
 *
 * Cara jalan di laptop booth:
 *   1. Install & buka digiCamControl (colok DSLR Nikon/Canon via USB)
 *   2. Pastikan Webserver di digiCamControl aktif (port 5513)
 *   3. Jalankan: node booth-bridge/server.js
 */
const http = require("http");
const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");

const PORT = 5515;
const DCC_URL = "http://localhost:5513";
const TMP_DIR = path.join(__dirname, "tmp");
if (!fs.existsSync(TMP_DIR)) fs.mkdirSync(TMP_DIR, { recursive: true });

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

function sendJson(res, status, data) {
  setCors(res);
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
}

async function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function checkDcc() {
  try {
    const r = await fetch(`${DCC_URL}/?CMD=CaptureNoAf`, { method: "HEAD" });
    return r.ok || r.status < 500;
  } catch {
    try {
      const r2 = await fetch(`${DCC_URL}/liveview.jpg`);
      return r2.ok;
    } catch {
      return false;
    }
  }
}

const server = http.createServer(async (req, res) => {
  setCors(res);
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }

  // GET /status -> cek koneksi digiCamControl & OS
  if (req.url === "/status" && req.method === "GET") {
    const cameraConnected = await checkDcc();
    return sendJson(res, 200, {
      ok: true,
      cameraConnected,
      printerReady: process.platform === "win32",
      platform: process.platform,
    });
  }

  // GET /liveview -> proxy live view JPEG dari digiCamControl
  if (req.url.startsWith("/liveview") && req.method === "GET") {
    try {
      const r = await fetch(`${DCC_URL}/liveview.jpg?t=${Date.now()}`);
      if (!r.ok) throw new Error("Live view unavailable");
      const buf = Buffer.from(await r.arrayBuffer());
      res.writeHead(200, {
        "Content-Type": "image/jpeg",
        "Cache-Control": "no-store",
      });
      return res.end(buf);
    } catch {
      return sendJson(res, 503, { error: "Live view DSLR belum aktif" });
    }
  }

  // POST /capture -> trigger shutter DSLR via digiCamControl & kembalikan Data URL
  if (req.url === "/capture" && req.method === "POST") {
    try {
      await fetch(`${DCC_URL}/?CMD=Capture`);
      // Tunggu sebentar hingga file selesai ditulis oleh kamera ke laptop
      await new Promise((r) => setTimeout(r, 1200));
      const imgRes = await fetch(`${DCC_URL}/image/last.jpg?t=${Date.now()}`);
      if (!imgRes.ok) {
        return sendJson(res, 500, { error: "Gagal mengambil foto terakhir dari DSLR" });
      }
      const buf = Buffer.from(await imgRes.arrayBuffer());
      const dataUrl = `data:image/jpeg;base64,${buf.toString("base64")}`;
      return sendJson(res, 200, { ok: true, dataUrl });
    } catch (err) {
      return sendJson(res, 500, { error: String(err.message || err) });
    }
  }

  // POST /print -> silent print ke printer default Windows (copies)
  if (req.url === "/print" && req.method === "POST") {
    try {
      const raw = await readBody(req);
      const { imageDataUrl, copies = 1 } = JSON.parse(raw || "{}");
      if (!imageDataUrl) {
        return sendJson(res, 400, { error: "imageDataUrl kosong" });
      }
      const base64 = imageDataUrl.replace(/^data:image\/\w+;base64,/, "");
      const filePath = path.join(TMP_DIR, `print_${Date.now()}.png`);
      fs.writeFileSync(filePath, Buffer.from(base64, "base64"));

      if (process.platform !== "win32") {
        return sendJson(res, 200, {
          ok: true,
          simulated: true,
          message: "Disimpan di tmp/ (silent print aktif di Windows 10/11)",
          filePath,
        });
      }

      // Windows silent print via mspaint /pt (atau PowerShell default printer)
      const count = Math.max(1, Math.min(10, Number(copies) || 1));
      for (let i = 0; i < count; i++) {
        await new Promise((resolve) => {
          execFile("mspaint.exe", ["/p", filePath], () => resolve());
        });
      }

      return sendJson(res, 200, { ok: true, copies: count });
    } catch (err) {
      return sendJson(res, 500, { error: String(err.message || err) });
    }
  }

  sendJson(res, 404, { error: "Endpoint tidak ditemukan" });
});

server.listen(PORT, () => {
  console.log(`Kisah Booth DSLR Bridge aktif di http://localhost:${PORT}`);
  console.log(`Menghubungkan digiCamControl (${DCC_URL}) & Silent Print 4R`);
});

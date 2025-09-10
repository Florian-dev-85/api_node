import express from "express";
import serverless from "serverless-http";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const app = express();

// middlewares habituels
app.use(express.json());

// tes routes Express existantes
app.get("/download-video", async (req, res) => {
  const fileUri = String(req.query.fileUri || "");
  if (!fileUri) return res.status(400).send("❌ fileUri manquant");

  // Abort si le client coupe
  const controller = new AbortController();
  const onClose = () => controller.abort();

  try {
    const r = await fetch(fileUri, {
      headers: { "x-goog-api-key": "AIzaSyB_twD0lMZ2BPG1Nvf-CdyRI9K3Ujq6elc" },
      signal: controller.signal,
    });

    if (!r.ok || !r.body) {
      const msg = await r.text().catch(() => r.statusText);
      return res.status(r.status).send(`❌ Download failed: ${msg}`);
    }

    // Propager quelques en-têtes utiles (sans deviner la taille)
    const ct = r.headers.get("content-type") || "video/mp4";
    res.setHeader("Content-Type", ct);
    const len = r.headers.get("content-length");
    if (len) res.setHeader("Content-Length", len);
    res.setHeader("Content-Disposition", "inline; filename=video.mp4");
    res.setHeader("Cache-Control", "no-store");

    // Écouter l'abandon côté client
    res.on("close", onClose);

    // ⚠️ pipeline peut jeter ERR_STREAM_PREMATURE_CLOSE si le client coupe : on l’ignore
    try {
      await pipeline(Readable.fromWeb(r.body), res);
    } catch (err) {
      if (err?.code === "ERR_STREAM_PREMATURE_CLOSE" && res.headersSent) {
        console.warn("[/download-video] client aborted (ignored)");
      } else {
        throw err;
      }
    }
  } catch (err) {
    if (!res.headersSent) {
      console.error("[/download-video] ERROR", err);
      res.status(500).send("❌ Erreur serveur");
    } else {
      console.warn("[/download-video] late error after headers", err);
    }
  } finally {
    res.off("close", onClose);
  }
});

// IMPORTANT: export du handler Netlify
export const handler = serverless(app);
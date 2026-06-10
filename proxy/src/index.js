import "dotenv/config";
import express from "express";
import cors from "cors";
import { searchAll, triggerUnsplashDownload } from "./services/providers.js";
import {
  upsertImage,
  searchImages,
  findByPhash,
  uploadFile,
  directus,
} from "./lib/directus.js";
import { pHash } from "./lib/phash.js";

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static("public"));

const API_TOKEN = process.env.API_TOKEN || "";

// Simple shared-secret auth for write/internal routes.
function auth(req, res, next) {
  if (!API_TOKEN) return next();
  const token = (req.headers.authorization || "").replace("Bearer ", "");
  if (token !== API_TOKEN) return res.status(401).json({ error: "unauthorized" });
  next();
}

app.get("/health", (_req, res) => res.json({ ok: true }));

// 1) Live search across providers (does NOT save). Used to browse/preview.
app.get("/search/live", async (req, res) => {
  try {
    const { q, per_page } = req.query;
    if (!q) return res.status(400).json({ error: "q is required" });
    const results = await searchAll(q, Number(per_page) || 15);
    res.json({ count: results.length, results });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// 2) Search live AND cache all metadata into Directus in one shot.
app.post("/search/cache", auth, async (req, res) => {
  try {
    const { q, per_page } = req.body;
    if (!q) return res.status(400).json({ error: "q is required" });
    const results = await searchAll(q, Number(per_page) || 15);
    const saved = [];
    for (const r of results) {
      const rec = await upsertImage({
        ...r,
        tags: Array.isArray(r.tags) ? r.tags.join(",") : r.tags,
        download_location: r.download_location || null,
        query_used: q,
        downloaded: false,
      });
      saved.push(rec);
    }
    res.json({ cached: saved.length, items: saved });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// 3) Search the LOCAL database (cached metadata).
app.get("/images", async (req, res) => {
  try {
    const { q, source, downloaded, license, limit, offset } = req.query;
    const items = await searchImages({
      q,
      source,
      license,
      downloaded:
        downloaded === undefined ? undefined : downloaded === "true",
      limit: Number(limit) || 30,
      offset: Number(offset) || 0,
    });
    res.json({ count: items.length, items });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// 4) Download the original into Directus Files + mark downloaded + phash dedupe.
app.post("/images/:id/download", auth, async (req, res) => {
  try {
    const { id } = req.params;
    const { data: img } = await directus(`/items/images/${id}`);
    if (!img) return res.status(404).json({ error: "not found" });
    if (img.downloaded && img.directus_file_id) {
      return res.json({ already: true, image: img });
    }
    const bin = await fetch(img.download_url);
    if (!bin.ok) throw new Error(`download failed: ${bin.status}`);
    const buf = Buffer.from(await bin.arrayBuffer());
    const contentType = bin.headers.get("content-type") || "image/jpeg";

    // Unsplash API Guidelines: ping the download_location on real use.
    if (img.source === "unsplash" && img.download_location) {
      await triggerUnsplashDownload(img.download_location);
    }

    const phash = await pHash(buf);
    const dupe = phash ? await findByPhash(phash) : null;
    if (dupe && dupe.id !== img.id && dupe.directus_file_id) {
      // Point this record at the already-downloaded file instead of re-storing.
      const updated = await upsertImage({
        source: img.source,
        source_id: img.source_id,
        directus_file_id: dupe.directus_file_id,
        downloaded: true,
        phash,
      });
      return res.json({ deduped: true, image: updated });
    }

    const ext = contentType.includes("png") ? "png" : "jpg";
    const fileId = await uploadFile(buf, `${img.source}-${img.source_id}.${ext}`, contentType);
    const { data: updated } = await directus(`/items/images/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ directus_file_id: fileId, downloaded: true, phash }),
    });
    res.json({ downloaded: true, image: updated, file_url: `/assets/${fileId}` });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

const PORT = process.env.PORT || 3011;
app.listen(PORT, () => console.log(`bilddatabas-proxy listening on ${PORT}`));

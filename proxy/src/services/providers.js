// Each provider returns an array of normalized image records:
// { source, source_id, source_url, photographer, photographer_url,
//   license, attribution_required, title, description, tags,
//   width, height, color, preview_url, download_url, download_location }
//
// download_location is Unsplash-only: the API endpoint that MUST be pinged
// when an image is actually downloaded/used, per the Unsplash API Guidelines.

const UNSPLASH_KEY = process.env.UNSPLASH_ACCESS_KEY || "";
const PEXELS_KEY = process.env.PEXELS_API_KEY || "";
const PIXABAY_KEY = process.env.PIXABAY_API_KEY || "";

// ---------- Unsplash ----------
export async function searchUnsplash(query, perPage = 15) {
  if (!UNSPLASH_KEY) return [];
  const url = `https://api.unsplash.com/search/photos?query=${encodeURIComponent(
    query
  )}&per_page=${perPage}`;
  const res = await fetch(url, {
    headers: { Authorization: `Client-ID ${UNSPLASH_KEY}` },
  });
  if (!res.ok) throw new Error(`Unsplash ${res.status}: ${await res.text()}`);
  const json = await res.json();
  return (json.results || []).map((p) => ({
    source: "unsplash",
    source_id: p.id,
    source_url: p.links.html,
    photographer: p.user?.name,
    photographer_url: p.user?.links?.html,
    license: "Unsplash License",
    attribution_required: true,
    title: p.description || p.alt_description || "",
    description: p.alt_description || "",
    tags: (p.tags || []).map((t) => t.title),
    width: p.width,
    height: p.height,
    color: p.color,
    preview_url: p.urls.small,
    download_url: p.urls.full,
    download_location: p.links?.download_location || null,
  }));
}

// Unsplash requires triggering this endpoint when an image is actually
// downloaded/used, otherwise your app risks losing API access.
// Safe no-op for non-Unsplash images.
export async function triggerUnsplashDownload(downloadLocation) {
  if (!UNSPLASH_KEY || !downloadLocation) return false;
  try {
    const res = await fetch(downloadLocation, {
      headers: { Authorization: `Client-ID ${UNSPLASH_KEY}` },
    });
    return res.ok;
  } catch {
    return false;
  }
}

// ---------- Pexels ----------
export async function searchPexels(query, perPage = 15) {
  if (!PEXELS_KEY) return [];
  const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(
    query
  )}&per_page=${perPage}`;
  const res = await fetch(url, { headers: { Authorization: PEXELS_KEY } });
  if (!res.ok) throw new Error(`Pexels ${res.status}: ${await res.text()}`);
  const json = await res.json();
  return (json.photos || []).map((p) => ({
    source: "pexels",
    source_id: String(p.id),
    source_url: p.url,
    photographer: p.photographer,
    photographer_url: p.photographer_url,
    license: "Pexels License",
    attribution_required: false,
    title: p.alt || "",
    description: p.alt || "",
    tags: query.split(/\s+/),
    width: p.width,
    height: p.height,
    color: p.avg_color,
    preview_url: p.src.medium,
    download_url: p.src.original,
  }));
}

// ---------- Pixabay ----------
export async function searchPixabay(query, perPage = 15) {
  if (!PIXABAY_KEY) return [];
  const url = `https://pixabay.com/api/?key=${PIXABAY_KEY}&q=${encodeURIComponent(
    query
  )}&per_page=${perPage}&image_type=photo`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Pixabay ${res.status}: ${await res.text()}`);
  const json = await res.json();
  return (json.hits || []).map((p) => ({
    source: "pixabay",
    source_id: String(p.id),
    source_url: p.pageURL,
    photographer: p.user,
    photographer_url: `https://pixabay.com/users/${p.user}-${p.user_id}/`,
    license: "Pixabay Content License",
    attribution_required: false,
    title: (p.tags || "").split(",")[0]?.trim() || "",
    description: p.tags || "",
    tags: (p.tags || "").split(",").map((t) => t.trim()),
    width: p.imageWidth,
    height: p.imageHeight,
    color: null,
    preview_url: p.webformatURL,
    download_url: p.largeImageURL,
  }));
}

export async function searchAll(query, perPage = 15) {
  const results = await Promise.allSettled([
    searchUnsplash(query, perPage),
    searchPexels(query, perPage),
    searchPixabay(query, perPage),
  ]);
  return results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
}

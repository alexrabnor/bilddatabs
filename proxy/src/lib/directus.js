// Thin wrapper around the Directus REST API for the `images` collection.
// Uses a static admin/service token (DIRECTUS_TOKEN) for server-to-server calls.

const DIRECTUS_URL = process.env.DIRECTUS_URL || "http://databasen:8055";
const DIRECTUS_TOKEN = process.env.DIRECTUS_TOKEN || "";

async function directus(path, options = {}) {
  const res = await fetch(`${DIRECTUS_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${DIRECTUS_TOKEN}`,
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Directus ${res.status} on ${path}: ${body}`);
  }
  return res.status === 204 ? null : res.json();
}

// Find an existing image by its source + source_id (dedupe key).
export async function findBySource(source, sourceId) {
  const q = new URLSearchParams({
    "filter[source][_eq]": source,
    "filter[source_id][_eq]": String(sourceId),
    limit: "1",
  });
  const { data } = await directus(`/items/images?${q}`);
  return data?.[0] || null;
}

// Find by perceptual hash (cross-source dedupe).
export async function findByPhash(phash) {
  if (!phash) return null;
  const q = new URLSearchParams({
    "filter[phash][_eq]": phash,
    limit: "1",
  });
  const { data } = await directus(`/items/images?${q}`);
  return data?.[0] || null;
}

export async function upsertImage(record) {
  const existing = await findBySource(record.source, record.source_id);
  if (existing) {
    const { data } = await directus(`/items/images/${existing.id}`, {
      method: "PATCH",
      body: JSON.stringify(record),
    });
    return data;
  }
  const { data } = await directus(`/items/images`, {
    method: "POST",
    body: JSON.stringify(record),
  });
  return data;
}

export async function searchImages({ q, source, downloaded, license, limit = 30, offset = 0 }) {
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
    sort: "-date_created",
  });
  // Full-text-ish search across title/description/tags via Directus _contains.
  if (q) {
    params.set("filter[_or][0][title][_icontains]", q);
    params.set("filter[_or][1][description][_icontains]", q);
    params.set("filter[_or][2][tags][_icontains]", q);
  }
  if (source) params.set("filter[source][_eq]", source);
  if (typeof downloaded === "boolean") params.set("filter[downloaded][_eq]", String(downloaded));
  if (license) params.set("filter[license][_icontains]", license);
  const { data } = await directus(`/items/images?${params}`);
  return data || [];
}

// Upload a binary buffer to Directus Files, returns the file id.
export async function uploadFile(buffer, filename, contentType) {
  const form = new FormData();
  form.append("file", new Blob([buffer], { type: contentType }), filename);
  const res = await fetch(`${DIRECTUS_URL}/files`, {
    method: "POST",
    headers: { Authorization: `Bearer ${DIRECTUS_TOKEN}` },
    body: form,
  });
  if (!res.ok) throw new Error(`Directus file upload failed: ${await res.text()}`);
  const { data } = await res.json();
  return data.id;
}

export { directus };

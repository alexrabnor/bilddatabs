-- ============================================================
-- bilddatabas: Directus `images` collection
-- Run AFTER the collection exists, OR create the collection in the
-- Directus UI with these fields. SQL below adds FTS + indexes.
-- ============================================================

-- If you prefer raw SQL table creation (Directus will still need the
-- collection registered in directus_collections/directus_fields; easiest is
-- to create the fields in the UI, then run the index section below).

-- Recommended fields for the `images` collection:
--   id                   (auto PK)
--   source               string   (unsplash | pexels | pixabay)
--   source_id            string
--   source_url           string
--   photographer         string
--   photographer_url     string
--   license              string
--   attribution_required boolean  (default false)
--   title                string
--   description          text
--   tags                 text     (comma-separated; or a M2M tags collection)
--   width                integer
--   height               integer
--   color                string   (dominant hex)
--   preview_url          string
--   download_url         string
--   download_location    string   (Unsplash-only: ping endpoint on real use)
--   directus_file_id     uuid     (FK to directus_files when downloaded)
--   downloaded           boolean  (default false)
--   phash                string   (perceptual hash for dedupe)
--   query_used           string
--   date_created         timestamp (Directus special)

-- ---------- Dedupe constraints ----------
CREATE UNIQUE INDEX IF NOT EXISTS images_source_unique
  ON images (source, source_id);

CREATE INDEX IF NOT EXISTS images_phash_idx ON images (phash);
CREATE INDEX IF NOT EXISTS images_downloaded_idx ON images (downloaded);
CREATE INDEX IF NOT EXISTS images_source_idx ON images (source);

-- ---------- Full-text search (Postgres) ----------
-- Generated tsvector over title + description + tags, weighted.
ALTER TABLE images
  ADD COLUMN IF NOT EXISTS search_tsv tsvector
  GENERATED ALWAYS AS (
    setweight(to_tsvector('simple', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(tags, '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(description, '')), 'C')
  ) STORED;

CREATE INDEX IF NOT EXISTS images_search_idx ON images USING GIN (search_tsv);

-- Example FTS query (use from the proxy if you want ranked search instead of _icontains):
--   SELECT *, ts_rank(search_tsv, websearch_to_tsquery('simple', 'ishockey arena')) AS rank
--   FROM images
--   WHERE search_tsv @@ websearch_to_tsquery('simple', 'ishockey arena')
--   ORDER BY rank DESC LIMIT 30;

-- ---------- (Optional) Semantic search with pgvector ----------
-- CREATE EXTENSION IF NOT EXISTS vector;
-- ALTER TABLE images ADD COLUMN IF NOT EXISTS embedding vector(512);
-- CREATE INDEX IF NOT EXISTS images_embedding_idx
--   ON images USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);
-- Then populate `embedding` with CLIP/text embeddings and query with <=> .

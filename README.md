# Bilddatabas — fri bild-databas med MCP för Claude Code

Aggregerar gratis bilder från **Unsplash, Pexels och Pixabay**, cachar metadata i
din **Directus**-instans, laddar ner original till servern, och exponerar allt
för **Claude Code** via en MCP-server.

## Delar

```
proxy/        Express-tjänst (port 3011) – sök, cacha, lista, ladda ner
mcp-server/   MCP-server (stdio) – verktyg för Claude Code
directus/     schema.sql – fält, dedupe-index, full-text search
docker-compose.yml + Caddyfile.snippet
```

## 1. Skaffa API-nycklar (gratis)

- Unsplash: https://unsplash.com/developers → Access Key
- Pexels: https://www.pexels.com/api/ → API Key
- Pixabay: https://pixabay.com/api/docs/ → API Key

## 2. Directus

1. Skapa en collection `images` med fälten listade överst i `directus/schema.sql`.
2. Kör index- och FTS-delen av `schema.sql` mot din Postgres (`databasen`).
3. Skapa en **static token** på en service-användare → `DIRECTUS_TOKEN`.

## 3. Deploy (server, samma mönster som dina andra appar)

```bash
cp .env.example .env      # fyll i nycklar + tokens
docker compose up -d --build
```

Lägg `Caddyfile.snippet` i din Caddyfile och peka Cloudflare Tunnel
`bilder.alexcloud.se` → Caddy. Proxyn ligger på `caddy_net`, ingen host-port.

## 4. Endpoints

| Metod | Path | Vad |
|-------|------|-----|
| GET  | `/search/live?q=...` | Live-sök alla källor (sparar inget) |
| POST | `/search/cache` `{q}` | Sök + spara metadata i Directus |
| GET  | `/images?q=&source=&downloaded=&license=` | Sök lokala databasen |
| POST | `/images/:id/download` | Ladda ner original till Directus Files (+ pHash-dedupe) |

Skyddade rutter (`cache`, `download`) kräver `Authorization: Bearer $API_TOKEN`.

## 5. Koppla MCP-servern till Claude Code

```bash
cd mcp-server && npm install
```

Lägg till i `~/.claude/claude.json` (bredvid dina Filesystem/Postgres/Docker-servrar):

```json
{
  "mcpServers": {
    "image-search": {
      "command": "node",
      "args": ["/home/rabnoralex/bilddatabas/mcp-server/src/index.js"],
      "env": {
        "IMAGE_API_BASE": "https://bilder.alexcloud.se",
        "IMAGE_API_TOKEN": "samma_som_API_TOKEN"
      }
    }
  }
}
```

Verktyg Claude Code får: `search_live`, `cache_search`, `search_db`,
`download_image`, `get_attribution`.

Typiskt flöde i Claude Code:
> "Sök efter ishockey-bilder, spara dem, ladda ner de tre bästa och ge mig URL:erna + attribution."

## 6. Tips för att den ska bli riktigt bra

- **Attribution**: använd alltid `get_attribution` innan en bild publiceras —
  Unsplash kräver kredit, Pexels/Pixabay rekommenderar.
- **Dedupe**: pHash hindrar samma foto från två källor att lagras dubbelt.
- **Semantisk sökning**: aktivera pgvector-delen i `schema.sql` och fyll
  `embedding` med CLIP-embeddings för "hitta liknande bild".
- **Bulk**: lägg tunga nedladdningar i en n8n-kö så du inte slår i API-taken.
- **Thumbnails**: hämta via Directus `?width=` istället för att lagra flera storlekar.
- **CLAUDE.md**: notera att bilder hämtas från `bilder.alexcloud.se` och att
  attribution finns i metadatan.

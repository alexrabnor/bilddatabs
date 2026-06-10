#!/usr/bin/env node
// MCP server that lets Claude Code talk to the bilddatabas proxy.
// Tools: search_live, cache_search, search_db, download_image, get_attribution.
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

const BASE = process.env.IMAGE_API_BASE || "http://localhost:3011";
const TOKEN = process.env.IMAGE_API_TOKEN || "";

async function api(path, { method = "GET", body } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${res.status}: ${text}`);
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

const server = new Server(
  { name: "image-search", version: "1.0.0" },
  { capabilities: { tools: {} } }
);

const TOOLS = [
  {
    name: "search_live",
    description:
      "Search Unsplash, Pexels and Pixabay live for free images matching a query. Returns metadata + preview URLs. Does not save anything.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search terms, e.g. 'ishockey arena'" },
        per_page: { type: "number", description: "Results per source (default 15)" },
      },
      required: ["query"],
    },
  },
  {
    name: "cache_search",
    description:
      "Search providers AND save all results' metadata into the image database for later use.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        per_page: { type: "number" },
      },
      required: ["query"],
    },
  },
  {
    name: "search_db",
    description:
      "Search the local image database (already-cached images). Filter by source, license, and whether the file is downloaded to the server.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        source: { type: "string", enum: ["unsplash", "pexels", "pixabay"] },
        downloaded: { type: "boolean" },
        license: { type: "string" },
        limit: { type: "number" },
      },
    },
  },
  {
    name: "download_image",
    description:
      "Download an image's original file into the server (Directus Files) by its database id, so it can be served from the server. Returns the local file URL.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", description: "Image record id" } },
      required: ["id"],
    },
  },
  {
    name: "get_attribution",
    description:
      "Get the attribution/credit string and license info for an image id, to comply with the source license.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
    },
  },
];

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { name, arguments: args } = req.params;
  try {
    let result;
    switch (name) {
      case "search_live": {
        const p = new URLSearchParams({ q: args.query });
        if (args.per_page) p.set("per_page", String(args.per_page));
        result = await api(`/search/live?${p}`);
        break;
      }
      case "cache_search":
        result = await api(`/search/cache`, {
          method: "POST",
          body: { q: args.query, per_page: args.per_page },
        });
        break;
      case "search_db": {
        const p = new URLSearchParams();
        if (args.query) p.set("q", args.query);
        if (args.source) p.set("source", args.source);
        if (args.license) p.set("license", args.license);
        if (typeof args.downloaded === "boolean")
          p.set("downloaded", String(args.downloaded));
        if (args.limit) p.set("limit", String(args.limit));
        result = await api(`/images?${p}`);
        break;
      }
      case "download_image":
        result = await api(`/images/${args.id}/download`, { method: "POST" });
        break;
      case "get_attribution": {
        const { items } = await api(`/images?limit=1&q=`);
        const data = await api(`/images?limit=500`);
        const img = (data.items || []).find((i) => String(i.id) === String(args.id));
        if (!img) throw new Error("image not found");
        const credit = img.attribution_required
          ? `Photo by ${img.photographer} (${img.photographer_url}) on ${img.source} — ${img.license}`
          : `Source: ${img.source} — ${img.license} (attribution optional)`;
        result = { credit, ...img };
        break;
      }
      default:
        throw new Error(`Unknown tool: ${name}`);
    }
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
  } catch (e) {
    return { content: [{ type: "text", text: `Error: ${e.message}` }], isError: true };
  }
});

const transport = new StdioServerTransport();
await server.connect(transport);
console.error("image-search MCP server running on stdio");

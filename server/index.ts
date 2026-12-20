import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { handleApiRequest } from "./api.ts";
import { getDb } from "@/lib/db";

const PORT = Number(process.env.PORT ?? 3001);
const DIST_DIR = path.resolve(process.cwd(), "dist");
const PUBLIC_DIR = path.resolve(process.cwd(), "public");

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
};

function tryServeStaticFile(
  res: http.ServerResponse,
  filePath: string
): boolean {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    return false;
  }
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] ?? "application/octet-stream";
  res.writeHead(200, { "Content-Type": contentType });
  fs.createReadStream(filePath).pipe(res);
  return true;
}

// Initialize database schema & migrations on server startup
await getDb();

const server = http.createServer(async (req, res) => {
  const host = req.headers.host ?? `127.0.0.1:${PORT}`;
  const url = new URL(req.url ?? "/", `http://${host}`);

  const handledApi = await handleApiRequest(req, res, url);
  if (handledApi) return;

  // In production (when dist/ exists), serve built React SPA + static files
  if (fs.existsSync(DIST_DIR)) {
    const safePath = path.normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, "");
    const distCandidate = path.join(DIST_DIR, safePath);
    if (safePath !== "/" && tryServeStaticFile(res, distCandidate)) {
      return;
    }

    const publicCandidate = path.join(PUBLIC_DIR, safePath);
    if (safePath !== "/" && tryServeStaticFile(res, publicCandidate)) {
      return;
    }

    const indexHtml = path.join(DIST_DIR, "index.html");
    if (tryServeStaticFile(res, indexHtml)) {
      return;
    }
  }

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not found");
});

server.listen(PORT, () => {
  console.log(`OLIVER BEAUTY LOUNGE API server listening on http://127.0.0.1:${PORT}`);
});

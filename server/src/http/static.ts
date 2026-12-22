import type { IncomingMessage, ServerResponse } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve, sep } from "node:path";

/**
 * Serves the website from the same server as the API, so the browser sees one
 * origin and the HttpOnly session cookie just works. Optional: when the site
 * is hosted elsewhere (Vercel), that host forwards /v1/* here instead.
 */

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

export const PAGE_HEADERS: Record<string, string> = {
  "content-security-policy":
    "default-src 'self'; img-src 'self' data:; media-src 'self' https:; frame-src https://www.youtube-nocookie.com https://player.vimeo.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "same-origin",
};

export function createStaticHandler(dir: string) {
  const root = resolve(dir);
  return async function serve(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { allow: "GET, HEAD" }).end();
      return;
    }
    let path: string;
    try {
      path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }
    let file = normalize(join(root, path));
    if (file !== root && !file.startsWith(root + sep)) {
      res.writeHead(400).end();
      return;
    }
    const learning = path === "/learn" || path.startsWith("/learn/");
    let status = 200;
    try {
      if ((await stat(file)).isDirectory()) file = join(file, "index.html");
    } catch {
      // Unknown paths in the learning area are the app (its router reads the
      // #hash); anywhere else they are a real "not found".
      if (learning) file = join(root, "learn", "index.html");
      else {
        file = join(root, "404.html");
        status = 404;
      }
    }
    try {
      const body = await readFile(file);
      res.writeHead(status, {
        // The learning area is private: keep it out of search indexes.
        ...(learning || status === 404 ? { "x-robots-tag": "noindex" } : {}),
        "content-type": TYPES[extname(file)] ?? "application/octet-stream",
        "cache-control": extname(file) === ".woff2" ? "public, max-age=31536000, immutable" : "no-cache",
        ...PAGE_HEADERS,
      });
      res.end(req.method === "HEAD" ? undefined : body);
    } catch {
      res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
    }
  };
}

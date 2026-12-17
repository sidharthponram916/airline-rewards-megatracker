// Minimal static file server for the `out/` export (used by Playwright). Production hosting is
// Cloudflare Pages, which serves the same files.
//   node scripts/serve-static.mjs <dir> <port>
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(process.argv[2] ?? "out");
const port = Number(process.argv[3] ?? 3123);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".txt": "text/plain", ".woff2": "font/woff2", ".ico": "image/x-icon" };

async function resolveFile(urlPath) {
  const p = path.join(root, decodeURIComponent(urlPath));
  if (!p.startsWith(root)) return null;
  for (const candidate of [p, path.join(p, "index.html"), `${p}.html`]) {
    try {
      if ((await stat(candidate)).isFile()) return candidate;
    } catch {
      /* try next */
    }
  }
  return null;
}

createServer(async (req, res) => {
  const { pathname } = new URL(req.url ?? "/", "http://localhost");
  // Mirror Cloudflare's trailing-slash handling for directory routes.
  if (!pathname.endsWith("/") && !path.extname(pathname)) {
    try {
      if ((await stat(path.join(root, pathname, "index.html"))).isFile()) {
        res.writeHead(308, { Location: `${pathname}/` }).end();
        return;
      }
    } catch {
      /* not a directory route */
    }
  }
  const file = await resolveFile(pathname);
  if (!file) {
    const notFound = await readFile(path.join(root, "404.html")).catch(() => "Not found");
    res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" }).end(notFound);
    return;
  }
  res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream" }).end(await readFile(file));
}).listen(port, () => console.log(`Serving ${root} on http://localhost:${port}`));

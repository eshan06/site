// Serves a built `dist/` the way Vercel does with `cleanUrls` and no trailing slash,
// so the accessibility and performance checks see what production serves.
// Given the build's Build Output API directory (`.vercel/output`), `/agent` runs the function the
// build bundled for it, as Vercel does; without one, `/agent` is not found.
// Usage: node scripts/static-server.ts <dir> <port> [<vercel output dir>]
import { readFile, stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

import {
  FUNCTION_PATHS,
  functionRouteSrc,
  type VercelConfig,
} from "../src/integrations/vercel-output.ts";

/** A Vercel Function as the Node.js runtime loads it: a module whose default export answers fetches. */
type Handler = (request: Request) => Promise<Response>;

const TYPES: Readonly<Record<string, string>> = {
  ".html": "text/html; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

async function isFile(path: string): Promise<boolean> {
  return (await stat(path).catch(() => null))?.isFile() ?? false;
}

/** The file a URL path maps to: `/` is `index.html`, `/a` is `a.html` or the file `a` itself. */
export async function resolveFile(root: string, urlPath: string): Promise<string | null> {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  const clean = normalize(decoded).replace(/^[/\\]+/, "");
  const base = resolve(root, clean);
  if (base !== root && !base.startsWith(root + sep)) return null;
  const candidates = clean === "" ? [join(root, "index.html")] : [`${base}.html`, base];
  for (const candidate of candidates) {
    if (await isFile(candidate)) return candidate;
  }
  return null;
}

async function send(
  req: IncomingMessage,
  res: ServerResponse,
  status: number,
  file: string,
): Promise<void> {
  let body = await readFile(file);
  const headers: Record<string, string> = {
    "content-type": TYPES[extname(file)] ?? "application/octet-stream",
  };
  if (/\bgzip\b/.test(req.headers["accept-encoding"] ?? "")) {
    body = gzipSync(body);
    headers["content-encoding"] = "gzip";
  }
  headers["content-length"] = String(body.length);
  res.writeHead(status, headers);
  res.end(req.method === "HEAD" ? undefined : body);
}

/**
 * Loads the function the build bundled for `path` from a Build Output API directory: the route
 * `config.json` gives the path, then the handler that function's `.vc-config.json` names.
 */
export async function loadFunction(outputDir: string, path: string): Promise<Handler> {
  const config = JSON.parse(await readFile(join(outputDir, "config.json"), "utf8")) as VercelConfig;
  const dest = config.routes?.find((route) => route["src"] === functionRouteSrc(path))?.["dest"];
  if (typeof dest !== "string")
    throw new Error(`${outputDir}/config.json routes no function to ${path}.`);
  const dir = join(outputDir, "functions", `${dest}.func`);
  const { handler } = JSON.parse(await readFile(join(dir, ".vc-config.json"), "utf8")) as {
    handler: string;
  };
  const module = (await import(pathToFileURL(join(dir, handler)).href)) as {
    default: { fetch: Handler };
  };
  return (request) => module.default.fetch(request);
}

/** Answers a function path by handing the request, as a fetch `Request`, to the function. */
async function callFunction(
  handler: Handler,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const method = req.method ?? "GET";
  const body = method === "GET" || method === "HEAD" ? null : Readable.toWeb(req);
  const request = new Request(new URL(req.url ?? "/", "http://localhost"), {
    method,
    headers: req.headers as Record<string, string>,
    ...(body ? { body: body as ReadableStream<Uint8Array>, duplex: "half" } : {}),
  } as RequestInit);
  const response = await handler(request);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}

export function serve(dir: string, port: number, outputDir?: string) {
  const root = resolve(dir);
  const functions = new Map<string, Promise<Handler>>(
    outputDir ? FUNCTION_PATHS.map((path) => [path, loadFunction(resolve(outputDir), path)]) : [],
  );
  // A function that fails to load fails its requests, not the server.
  for (const loading of functions.values()) loading.catch(() => undefined);
  return createServer((req, res) => {
    void (async () => {
      const handler = functions.get(new URL(req.url ?? "/", "http://localhost").pathname);
      if (handler) return callFunction(await handler, req, res);
      if (req.method !== "GET" && req.method !== "HEAD") {
        res.writeHead(405, { allow: "GET, HEAD" }).end();
        return;
      }
      const path = new URL(req.url ?? "/", "http://localhost").pathname;
      const file = await resolveFile(root, path);
      if (file) return send(req, res, 200, file);
      const notFound = join(root, "404.html");
      if (await isFile(notFound)) return send(req, res, 404, notFound);
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("Not found\n");
    })().catch((error: unknown) => {
      console.error(error);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  }).listen(port, "127.0.0.1");
}

if (import.meta.main) {
  const [dir, port, outputDir] = process.argv.slice(2);
  if (!dir || !port) {
    console.error("Usage: node scripts/static-server.ts <dir> <port> [<vercel output dir>]");
    process.exit(2);
  }
  serve(dir, Number(port), outputDir).on("listening", () => {
    console.log(`Serving ${dir} on http://127.0.0.1:${port}`);
  });
}

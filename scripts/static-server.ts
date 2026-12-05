// Serves a built `dist/` the way Vercel does with `cleanUrls` and no trailing slash,
// so the accessibility and performance checks see what production serves.
// `/agent` runs the real handler on the answer table the build embedded in `index.html`,
// standing in for the Vercel Function.
// Usage: node scripts/static-server.ts <dir> <port>
import { readFile, stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import { gzipSync } from "node:zlib";

import type { AnswerTable } from "../src/agent/commands.ts";
import { handleAgentRequest } from "../src/lib/agent-endpoint.ts";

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

/** The answer table the build embedded in `index.html` for the prompt. */
export async function embeddedAnswers(root: string): Promise<AnswerTable> {
  const html = await readFile(join(root, "index.html"), "utf8").catch(() => "");
  const json = /<script[^>]*\bid="answers"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
  return json ? (JSON.parse(json) as AnswerTable) : {};
}

/** Answers `/agent` as the function does, from the embedded table. */
async function agent(root: string, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const method = req.method ?? "GET";
  const body = method === "GET" || method === "HEAD" ? null : Readable.toWeb(req);
  const request = new Request(new URL(req.url ?? "/agent", "http://localhost"), {
    method,
    headers: req.headers as Record<string, string>,
    ...(body ? { body: body as ReadableStream<Uint8Array>, duplex: "half" } : {}),
  } as RequestInit);
  const response = await handleAgentRequest(request, {
    table: await embeddedAnswers(root),
    help: "# POST /agent\n\nThe local stand-in for the function: see /llms.txt.",
    rateLimited: () => Promise.resolve(false),
  });
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}

export function serve(dir: string, port: number) {
  const root = resolve(dir);
  return createServer((req, res) => {
    void (async () => {
      if (new URL(req.url ?? "/", "http://localhost").pathname === "/agent") {
        return agent(root, req, res);
      }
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
  const [dir, port] = process.argv.slice(2);
  if (!dir || !port) {
    console.error("Usage: node scripts/static-server.ts <dir> <port>");
    process.exit(2);
  }
  serve(dir, Number(port)).on("listening", () => {
    console.log(`Serving ${dir} on http://127.0.0.1:${port}`);
  });
}

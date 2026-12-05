// Check A10: the `/agent` contract, on the handler the function runs.
import { describe, expect, it, vi } from "vitest";

import {
  MAX_COMMAND_BYTES,
  METHOD_NOT_ALLOWED,
  NOT_FOUND,
  RATE_LIMITED,
  TOO_LARGE,
} from "../src/agent/commands.ts";
import {
  ALLOWED_METHODS,
  HELP_CACHE_CONTROL,
  handleAgentRequest,
  readCapped,
  type AgentEndpoint,
} from "../src/lib/agent-endpoint.ts";
import { agentEndpoint } from "./support/built-site.ts";

const URL_ = "https://site.example/agent";
const MARKDOWN = "text/markdown; charset=utf-8";

function post(body: BodyInit | null, headers: Record<string, string> = {}): Request {
  return new Request(URL_, { method: "POST", body, headers });
}

async function call(request: Request, endpoint: AgentEndpoint = agentEndpoint()) {
  const response = await handleAgentRequest(request, endpoint);
  return { response, text: await response.text() };
}

/** A body that streams `chunks` without a Content-Length, counting how many were read. */
function stream(
  chunks: number,
  size: number,
): { body: ReadableStream<Uint8Array>; pulled: () => number } {
  let pulled = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (pulled === chunks) return controller.close();
      pulled += 1;
      controller.enqueue(new Uint8Array(size).fill(0x61));
    },
  });
  return { body, pulled: () => pulled };
}

describe("POST /agent", () => {
  const { table } = agentEndpoint();

  it.each(Object.keys(table))(
    "answers %s with its build-time answer, as Markdown",
    async (command) => {
      const { response, text } = await call(post(command));
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe(MARKDOWN);
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(text).toBe(`${table[command]}\n`);
    },
  );

  it("reads the body whatever its declared type, as curl --data sends it", async () => {
    const { response, text } = await call(
      post("whoami", { "Content-Type": "application/x-www-form-urlencoded" }),
    );
    expect(response.status).toBe(200);
    expect(text).toBe(`${table["whoami"]}\n`);
  });

  it("answers an unknown command 404 without echoing it", async () => {
    const marker = "<script>alert('pwned')</script>";
    const { response, text } = await call(post(`open ${marker}`));
    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toBe(MARKDOWN);
    expect(text).toBe(`${NOT_FOUND}\n`);
    expect(text).not.toContain("pwned");
  });

  it("answers an empty body 404", async () => {
    expect((await call(post(null))).response.status).toBe(404);
    expect((await call(post("   "))).response.status).toBe(404);
  });

  it(`reads a body of exactly ${MAX_COMMAND_BYTES} bytes`, async () => {
    const body = `whoami${" ".repeat(MAX_COMMAND_BYTES - 6)}`;
    expect(new TextEncoder().encode(body).byteLength).toBe(MAX_COMMAND_BYTES);
    expect((await call(post(body))).response.status).toBe(200);
  });

  it(`refuses a body over ${MAX_COMMAND_BYTES} bytes with 413, counting bytes, not characters`, async () => {
    const { response, text } = await call(post("x".repeat(MAX_COMMAND_BYTES + 1)));
    expect(response.status).toBe(413);
    expect(text).toBe(`${TOO_LARGE}\n`);
    // 100 characters, 300 bytes.
    expect((await call(post("€".repeat(100)))).response.status).toBe(413);
  });

  it("refuses a declared length over the cap before reading the body", async () => {
    const { body, pulled } = stream(1000, 64);
    const request = new Request(URL_, {
      method: "POST",
      body,
      headers: { "Content-Length": "64000" },
      duplex: "half",
    } as RequestInit);
    expect((await call(request)).response.status).toBe(413);
    expect(pulled()).toBeLessThanOrEqual(1);
  });

  it("stops reading a streamed body as soon as it passes the cap", async () => {
    const { body, pulled } = stream(1000, 64);
    const request = new Request(URL_, { method: "POST", body, duplex: "half" } as RequestInit);
    expect((await call(request)).response.status).toBe(413);
    expect(pulled()).toBeLessThan(10);
  });

  it("answers 429 in Markdown when the rate limit says so, before reading the body", async () => {
    const { response, text } = await call(post("whoami"), agentEndpoint(true));
    expect(response.status).toBe(429);
    expect(response.headers.get("content-type")).toBe(MARKDOWN);
    expect(response.headers.get("retry-after")).toBe("60");
    expect(text).toBe(`${RATE_LIMITED}\n`);
  });
});

describe("GET /agent", () => {
  it("lists the commands as Markdown the CDN may cache, without a rate-limit check", async () => {
    const endpoint = { ...agentEndpoint(), rateLimited: vi.fn(() => Promise.resolve(true)) };
    const { response, text } = await call(new Request(URL_), endpoint);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(MARKDOWN);
    expect(response.headers.get("cache-control")).toBe(HELP_CACHE_CONTROL);
    expect(text).toBe(endpoint.help);
    expect(endpoint.rateLimited).not.toHaveBeenCalled();
  });

  it("answers HEAD with the headers and no body", async () => {
    const { response, text } = await call(new Request(URL_, { method: "HEAD" }));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(MARKDOWN);
    expect(text).toBe("");
  });
});

describe("other methods", () => {
  it.each(["PUT", "PATCH", "DELETE", "OPTIONS"])("answers %s 405 in Markdown", async (method) => {
    const { response, text } = await call(
      new Request(URL_, { method, body: method === "OPTIONS" ? null : "whoami" }),
    );
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe(ALLOWED_METHODS);
    expect(response.headers.get("content-type")).toBe(MARKDOWN);
    expect(text).toBe(`${METHOD_NOT_ALLOWED}\n`);
  });
});

describe("readCapped", () => {
  it("returns the whole body under the cap, joined across chunks", async () => {
    const { body } = stream(3, 10);
    const request = new Request(URL_, { method: "POST", body, duplex: "half" } as RequestInit);
    expect((await readCapped(request, 30))?.byteLength).toBe(30);
  });

  it("returns an empty body for a request without one", async () => {
    expect(await readCapped(new Request(URL_, { method: "POST" }), 10)).toEqual(new Uint8Array());
  });
});

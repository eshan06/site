// `/agent`: the one on-demand route. POST one command line, get a short Markdown answer; GET the list.
// Pure apart from what it is handed, so the contract (check A10) is unit tested on this function.
// Nothing a visitor sends is stored, logged, or echoed back.
import {
  answerFor,
  MAX_COMMAND_BYTES,
  METHOD_NOT_ALLOWED,
  NOT_FOUND,
  RATE_LIMITED,
  TOO_LARGE,
  type AnswerTable,
} from "../agent/commands.ts";

export interface AgentEndpoint {
  /** Answers by command, from `buildAnswerTable`. */
  readonly table: AnswerTable;
  /** The `GET /agent` text, from `agentHelp`. */
  readonly help: string;
  /** Whether this request is over the rate limit. Must not throw. */
  readonly rateLimited: (request: Request) => Promise<boolean>;
}

/** The methods `/agent` answers. */
export const ALLOWED_METHODS = "GET, HEAD, POST";

/** `GET /agent` is the same for everyone, so the CDN keeps it for an hour. */
export const HELP_CACHE_CONTROL = "public, s-maxage=3600";

function markdown(
  status: number,
  body: string,
  headers: Record<string, string> = {},
  method = "POST",
): Response {
  return new Response(method === "HEAD" ? null : `${body.replace(/\n*$/, "")}\n`, {
    status,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
      ...headers,
    },
  });
}

/**
 * Reads at most `limit` bytes of the body. Returns undefined, without reading the rest,
 * as soon as the body is longer.
 */
export async function readCapped(request: Request, limit: number): Promise<Uint8Array | undefined> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > limit) return undefined;
  if (!request.body) return new Uint8Array();

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => undefined);
      return undefined;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    body.set(chunk, at);
    at += chunk.byteLength;
  }
  return body;
}

export async function handleAgentRequest(
  request: Request,
  endpoint: AgentEndpoint,
): Promise<Response> {
  const { method } = request;
  if (method === "GET" || method === "HEAD") {
    return markdown(200, endpoint.help, { "Cache-Control": HELP_CACHE_CONTROL }, method);
  }
  if (method !== "POST") {
    return markdown(405, METHOD_NOT_ALLOWED, { Allow: ALLOWED_METHODS });
  }
  if (await endpoint.rateLimited(request)) {
    return markdown(429, RATE_LIMITED, { "Retry-After": "60" });
  }
  const body = await readCapped(request, MAX_COMMAND_BYTES);
  if (!body) return markdown(413, TOO_LARGE);

  const answer = answerFor(endpoint.table, new TextDecoder().decode(body));
  return answer === undefined ? markdown(404, NOT_FOUND) : markdown(200, answer);
}

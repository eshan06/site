// The post-deploy smoke test (A9): checks the real headers a Vercel deployment serves,
// and the `Accept: text/markdown` negotiation the Routing Middleware adds on page URLs,
// and that `/agent` keeps its contract.
// Pure apart from the injected `fetch`, so it can be unit tested; `smoke.ts` runs it.
import { MAX_COMMAND_BYTES } from "../src/agent/commands.ts";
import { ICONS } from "../src/lib/icons.ts";
import { linkTags, parseLlmsTxt } from "./agent-checks.ts";

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

const MARKDOWN = "text/markdown; charset=utf-8";
const PLAIN = "text/plain; charset=utf-8";

/** A path no page will ever have, to prove a Markdown request for it still gets the HTML 404. */
export const MISSING_PAGE = "/smoke-test-missing-page";

/** Normalizes a deployment URL such as `site-abc.vercel.app` to `https://site-abc.vercel.app`. */
export function deploymentOrigin(url: string): string {
  return new URL(/^https?:\/\//.test(url) ? url : `https://${url}`).origin;
}

function varies(response: Response): boolean {
  return (response.headers.get("vary") ?? "")
    .split(",")
    .some((value) => value.trim().toLowerCase() === "accept");
}

interface Expected {
  type: string;
  exact?: boolean;
  vary?: boolean;
  /** The `Accept` header to send; none when unset. */
  accept?: string;
  /** The status to expect, 200 when unset. */
  status?: number;
}

/**
 * Returns every problem found; an empty list means the deployment passed.
 * `log` receives one line per request with the headers that matter, for the CI log.
 */
export async function smoke(
  origin: string,
  fetch: Fetch,
  log: (line: string) => void = () => undefined,
): Promise<string[]> {
  const problems: string[] = [];
  /** Fetches a path; returns the response only when it has the expected status and type. */
  const get = async (path: string, expected: Expected): Promise<Response | undefined> => {
    const { accept, status = 200 } = expected;
    const response = await fetch(
      `${origin}${path}`,
      accept === undefined ? undefined : { headers: { accept } },
    );
    const type = response.headers.get("content-type") ?? "nothing";
    const request = accept === undefined ? path : `${path} (Accept: ${accept})`;
    log(
      `${response.status} ${request}  content-type: ${type}  vary: ${response.headers.get("vary") ?? ""}`,
    );
    if (response.status !== status) {
      problems.push(`${request}: status ${response.status}, expected ${status}.`);
      return undefined;
    }
    if (expected.exact ? type !== expected.type : !type.startsWith(expected.type)) {
      problems.push(`${request}: Content-Type ${type}, expected ${expected.type}.`);
    }
    if (expected.vary && !varies(response)) problems.push(`${request}: Vary lacks Accept.`);
    return response;
  };

  const llms = await get("/llms.txt", { type: PLAIN, exact: true });
  const { result, errors } = parseLlmsTxt(llms ? await llms.text() : "");
  if (llms) problems.push(...errors.map((error) => `/llms.txt: ${error}`));

  // Links in llms.txt point at the production origin, the origin of its llms-full.txt link;
  // check the same paths on this deployment.
  const links = (result?.links ?? []).map((link) => new URL(link.url));
  const siteOrigin = links.find((url) => url.pathname === "/llms-full.txt")?.origin;
  const sitePaths = new Set(
    links.filter((url) => url.origin === siteOrigin).map((url) => url.pathname),
  );
  if (llms && !sitePaths.has("/index.md")) problems.push("/llms.txt: does not link /index.md.");

  /** Each twin's body, served directly, to compare with what negotiation serves. */
  const twins = new Map<string, string>();
  for (const path of [...sitePaths].sort()) {
    if (path.endsWith(".txt")) {
      await get(path, { type: PLAIN, exact: true });
      continue;
    }
    if (!path.endsWith(".md")) continue;
    const twin = await get(path, { type: MARKDOWN, exact: true, vary: true });
    if (twin) {
      twins.set(path, await twin.text());
      if (!/<\/llms\.txt>;\s*rel="describedby"/.test(twin.headers.get("link") ?? "")) {
        problems.push(`${path}: Link lacks </llms.txt>; rel="describedby".`);
      }
      if (twin.headers.get("x-content-type-options") !== "nosniff") {
        problems.push(`${path}: X-Content-Type-Options is not nosniff.`);
      }
    }
    // The HTML page each twin speaks for, `/` for `/index.md`.
    const page = path === "/index.md" ? "/" : path.replace(/\.md$/, "");
    const html = await get(page, { type: "text/html", vary: true });
    if (html) {
      const alternate = linkTags(await html.text()).some(
        (tag) => tag.rel === "alternate" && tag.type === "text/markdown" && tag.href === path,
      );
      if (!alternate) problems.push(`${page}: no <link rel="alternate"> to ${path}.`);
    }
  }

  const robots = await get("/robots.txt", { type: "text/plain" });
  if (robots && !/^Content-Signal: /m.test(await robots.text())) {
    problems.push("/robots.txt: no Content-Signal line.");
  }
  await get("/sitemap.xml", { type: "application/xml" });
  // The browser tab's site icon, which every page links.
  for (const icon of ICONS) await get(icon.href, { type: icon.type, exact: true });

  if (siteOrigin) await negotiation(siteOrigin, twins, get, problems);
  problems.push(...(await smokeAgent(origin, fetch, log, result?.title)));
  return problems;
}

/** A command no table answers; the endpoint must not echo it. */
export const UNKNOWN_COMMAND = "smoke-unknown-7c1f";

/** Checks the `/agent` contract on a deployment. `handle` is the `llms.txt` H1, when it parsed. */
export async function smokeAgent(
  origin: string,
  fetch: Fetch,
  log: (line: string) => void = () => undefined,
  handle?: string,
): Promise<string[]> {
  const problems: string[] = [];
  const call = async (
    label: string,
    init: RequestInit,
    status: number,
  ): Promise<string | undefined> => {
    const response = await fetch(`${origin}/agent`, init);
    const type = response.headers.get("content-type") ?? "nothing";
    log(`${response.status} ${label}  content-type: ${type}`);
    if (response.status !== status) {
      problems.push(`${label}: status ${response.status}, expected ${status}.`);
      return undefined;
    }
    if (type !== MARKDOWN) problems.push(`${label}: Content-Type ${type}, expected ${MARKDOWN}.`);
    const body = await response.text();
    // Vercel's CDN keeps `s-maxage` for itself and sends clients `Cache-Control: public`,
    // so a deployment shows the list is shared and cacheable, never `no-store`.
    const cacheControl = (response.headers.get("cache-control") ?? "").toLowerCase();
    if (
      init.method === "GET" &&
      (!/\bpublic\b/.test(cacheControl) || /no-store/.test(cacheControl))
    ) {
      problems.push(`${label}: Cache-Control is "${cacheControl}", expected public.`);
    }
    return body;
  };

  const help = await call("GET /agent", { method: "GET" }, 200);
  if (help !== undefined && !help.includes("whoami")) {
    problems.push("GET /agent: the command list does not name whoami.");
  }
  // An agent that asks for Markdown everywhere still reaches the function.
  const whoami = await call(
    "POST /agent whoami",
    { method: "POST", body: "whoami", headers: { Accept: "text/markdown" } },
    200,
  );
  if (whoami !== undefined) {
    if (handle && !whoami.includes(handle)) {
      problems.push(`POST /agent whoami: the answer does not name ${handle}.`);
    }
    if (!/\/index\.md\)/.test(whoami)) {
      problems.push("POST /agent whoami: the answer does not link /index.md.");
    }
  }
  const unknown = await call("POST /agent unknown", { method: "POST", body: UNKNOWN_COMMAND }, 404);
  if (unknown?.includes(UNKNOWN_COMMAND)) {
    problems.push("POST /agent unknown: the answer echoes the input.");
  }
  await call(
    "POST /agent too long",
    { method: "POST", body: "x".repeat(MAX_COMMAND_BYTES + 1) },
    413,
  );
  await call("PUT /agent", { method: "PUT", body: "whoami" }, 405);
  return problems;
}

/**
 * Checks `Accept: text/markdown` negotiation on every page with a twin: a Markdown request gets
 * the twin with `Vary: Accept` and a canonical `Link` to the page on the production origin, while
 * `text/html` and `text/markdown;q=0` still get HTML. Twins, text files, and a missing page keep
 * what they serve without negotiation, which shows the middleware leaves them alone.
 */
async function negotiation(
  siteOrigin: string,
  twins: ReadonlyMap<string, string>,
  get: (path: string, expected: Expected) => Promise<Response | undefined>,
  problems: string[],
): Promise<void> {
  const markdown = "text/markdown";
  for (const [twinPath, body] of twins) {
    const pages = twinPath === "/index.md" ? ["/", "/humans"] : [twinPath.replace(/\.md$/, "")];
    for (const page of pages) {
      const request = `${page} (Accept: ${markdown})`;
      const response = await get(page, {
        type: MARKDOWN,
        exact: true,
        vary: true,
        accept: markdown,
      });
      if (response) {
        const canonical = `<${siteOrigin}${page}>; rel="canonical"`;
        if (!(response.headers.get("link") ?? "").includes(canonical)) {
          problems.push(`${request}: Link lacks ${canonical}.`);
        }
        if ((await response.text()) !== body) problems.push(`${request}: body is not ${twinPath}.`);
      }
      await get(page, { type: "text/html", vary: true, accept: "text/html" });
      await get(page, { type: "text/html", vary: true, accept: `${markdown};q=0` });
    }
    await get(twinPath, { type: MARKDOWN, exact: true, vary: true, accept: markdown });
  }
  await get("/llms.txt", { type: PLAIN, exact: true, accept: markdown });
  await get("/robots.txt", { type: "text/plain", accept: markdown });
  await get("/sitemap.xml", { type: "application/xml", accept: markdown });
  await get(MISSING_PAGE, { type: "text/html", accept: markdown, status: 404 });
}

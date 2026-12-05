// Vercel Routing Middleware: a request to a page URL that prefers Markdown, by its `Accept`
// header and quality values, gets that page's Markdown twin. It runs before the cache, so it
// reaches the static HTML files a `vercel.json` rewrite never could.
// Everything else, and every path with a dot (assets, `.md`, `.txt`), passes straight through.
//
// Vercel compiles this file on its own and runs it on Node.js, so it imports only packages:
// a relative import of another `.ts` file fails at load and every page would return 500.
// `tests/middleware-deploy.test.ts` loads it that way, and `tests/negotiation.test.ts` checks
// that the page shapes below agree with the route table.
import { acceptsMarkdown } from "@vercel/agent-readability";
import { next, rewrite } from "@vercel/functions/middleware";

export const config = { matcher: "/((?!.*\\..*).*)" };

/** A project page: `/projects/<slug>`, with the slug rule the route table enforces. */
const PROJECT_PAGE = /^\/projects\/[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * The twin to serve for a request path, or `null` when the path cannot be a page.
 * Only the shapes the route table makes (`/`, `/humans`, `/projects/<slug>`) qualify, so an
 * unknown path such as `/nope` keeps its HTML 404 instead of becoming a Markdown rewrite.
 * `/` and `/humans` share `/index.md`.
 */
export function negotiatedTwin(pathname: string): string | null {
  if (pathname === "/" || pathname === "/humans") return "/index.md";
  return PROJECT_PAGE.test(pathname) ? `${pathname}.md` : null;
}

/**
 * The origin canonical links point at: the production host Vercel supplies in
 * `VERCEL_PROJECT_PRODUCTION_URL` (no scheme), else the request's own origin.
 */
export function canonicalOrigin(env: Record<string, string | undefined>, requestUrl: URL): string {
  const host = env["VERCEL_PROJECT_PRODUCTION_URL"];
  return host ? `https://${host}` : requestUrl.origin;
}

/**
 * The headers a negotiated Markdown response carries: the ones `vercel.json` gives every `.md`
 * file, with the canonical HTML URL added to `Link` so the Markdown is never indexed as its own page.
 */
export function markdownHeaders(canonicalUrl: string): Record<string, string> {
  return {
    "Content-Type": "text/markdown; charset=utf-8",
    Vary: "Accept",
    Link: `<${canonicalUrl}>; rel="canonical", </llms.txt>; rel="describedby"`,
    "X-Content-Type-Options": "nosniff",
  };
}

export default function middleware(request: Request): Response {
  if (!acceptsMarkdown(request)) return next();
  const url = new URL(request.url);
  const twin = negotiatedTwin(url.pathname);
  if (twin === null) return next();
  const canonical = `${canonicalOrigin(process.env, url)}${url.pathname}`;
  return rewrite(new URL(twin, url), { headers: markdownHeaders(canonical) });
}

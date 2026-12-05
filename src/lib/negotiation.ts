// Content negotiation for normal page URLs: which Markdown twin answers a path, and the headers
// a negotiated Markdown response carries. Pure, with no imports, so the Routing Middleware in
// `middleware.ts` stays small and these rules can be unit tested.

/** Project slugs, as the route table accepts them. */
export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const PROJECT_PAGE = new RegExp(`^/projects/${SLUG.source.slice(1, -1)}$`);

/** The Markdown twin path for an HTML path. `/` and `/humans` share `/index.md`. */
export function twinPathFor(path: string): string {
  if (path === "/" || path === "/humans") return "/index.md";
  return `${path}.md`;
}

/**
 * The twin to serve for a request path, or `null` when the path cannot be a page.
 * Only the shapes the route table makes (`/`, `/humans`, `/projects/<slug>`) qualify, so an
 * unknown path such as `/nope` keeps its HTML 404 instead of becoming a Markdown rewrite.
 */
export function negotiatedTwin(pathname: string): string | null {
  if (pathname === "/" || pathname === "/humans" || PROJECT_PAGE.test(pathname)) {
    return twinPathFor(pathname);
  }
  return null;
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

// Vercel Routing Middleware: a request to a page URL that prefers Markdown, by its `Accept`
// header and quality values, gets that page's Markdown twin. It runs before the cache, so it
// reaches the static HTML files a `vercel.json` rewrite never could.
// Everything else, and every path with a dot (assets, `.md`, `.txt`), passes straight through.
import { acceptsMarkdown } from "@vercel/agent-readability";
import { next, rewrite } from "@vercel/functions/middleware";

import { canonicalOrigin, markdownHeaders, negotiatedTwin } from "./src/lib/negotiation.ts";

export const config = { matcher: "/((?!.*\\..*).*)" };

export default function middleware(request: Request): Response {
  if (!acceptsMarkdown(request)) return next();
  const url = new URL(request.url);
  const twin = negotiatedTwin(url.pathname);
  if (twin === null) return next();
  const canonical = `${canonicalOrigin(process.env, url)}${url.pathname}`;
  return rewrite(new URL(twin, url), { headers: markdownHeaders(canonical) });
}

// The post-deploy smoke test (A9): checks the real headers a Vercel deployment serves.
// Pure apart from the injected `fetch`, so it can be unit tested; `smoke.ts` runs it.
import { linkTags, parseLlmsTxt } from "./agent-checks.ts";

export type Fetch = (url: string) => Promise<Response>;

const MARKDOWN = "text/markdown; charset=utf-8";
const PLAIN = "text/plain; charset=utf-8";

/** Normalizes a deployment URL such as `site-abc.vercel.app` to `https://site-abc.vercel.app`. */
export function deploymentOrigin(url: string): string {
  return new URL(/^https?:\/\//.test(url) ? url : `https://${url}`).origin;
}

function varies(response: Response): boolean {
  return (response.headers.get("vary") ?? "")
    .split(",")
    .some((value) => value.trim().toLowerCase() === "accept");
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
  /** Fetches a path; returns the response only when it is a 200 with the expected type. */
  const get = async (
    path: string,
    expected: { type: string; exact?: boolean; vary?: boolean },
  ): Promise<Response | undefined> => {
    const response = await fetch(`${origin}${path}`);
    const type = response.headers.get("content-type") ?? "nothing";
    log(
      `${response.status} ${path}  content-type: ${type}  vary: ${response.headers.get("vary") ?? ""}`,
    );
    if (response.status !== 200) {
      problems.push(`${path}: status ${response.status}, expected 200.`);
      return undefined;
    }
    if (expected.exact ? type !== expected.type : !type.startsWith(expected.type)) {
      problems.push(`${path}: Content-Type ${type}, expected ${expected.type}.`);
    }
    if (expected.vary && !varies(response)) problems.push(`${path}: Vary lacks Accept.`);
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

  for (const path of [...sitePaths].sort()) {
    if (path.endsWith(".txt")) {
      await get(path, { type: PLAIN, exact: true });
      continue;
    }
    if (!path.endsWith(".md")) continue;
    const twin = await get(path, { type: MARKDOWN, exact: true, vary: true });
    if (twin) {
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
  return problems;
}

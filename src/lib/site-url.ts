// The site's public origin, shared by `astro.config.mjs` and the `check:agent` script.

/** The origin a local build uses when Vercel does not supply a production host. */
export const LOCAL_SITE = "http://localhost:4321";

/**
 * Vercel sets `VERCEL_PROJECT_PRODUCTION_URL` to the production host, without a scheme,
 * in every environment, so preview builds also link to the production origin.
 */
export function siteUrl(env: Record<string, string | undefined> = process.env): string {
  const host = env["VERCEL_PROJECT_PRODUCTION_URL"];
  return host ? `https://${host}` : LOCAL_SITE;
}

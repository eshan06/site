// The site's public origin, shared by `astro.config.mjs` and the `check:agent` script.
// Every absolute URL the build writes starts with it, in production, previews, and local builds,
// so a preview never links to itself and the bare `eshanshah.dev` redirect is never linked.
// `middleware.ts` cannot import this file, so it repeats the value; a test keeps the two equal.

/** The production origin, with no trailing slash. */
export const SITE = "https://www.eshanshah.dev";

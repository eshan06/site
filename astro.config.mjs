// @ts-check
import vercel from "@astrojs/vercel";
import { defineConfig, passthroughImageService } from "astro/config";

import { placeholderGuard } from "./src/integrations/placeholder-guard.ts";
import { vercelOutput } from "./src/integrations/vercel-output.ts";
import { siteUrl } from "./src/lib/site-url.ts";

export default defineConfig({
  site: siteUrl(),
  // Every page is prerendered; `src/pages/agent.ts` opts out and becomes the one Vercel Function.
  output: "static",
  adapter: vercel(),
  trailingSlash: "never",
  build: {
    format: "file",
    // The prerendered site goes straight into `dist/`, as it did before the adapter.
    client: "./",
    // Inline every stylesheet: each page is one HTML request (see the budgets in lighthouserc.json).
    inlineStylesheets: "always",
  },
  // No images are optimized, so the function bundles no image library.
  image: { service: passthroughImageService() },
  integrations: [placeholderGuard(), vercelOutput()],
});

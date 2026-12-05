// @ts-check
import { defineConfig } from "astro/config";

import { placeholderGuard } from "./src/integrations/placeholder-guard.ts";

// Vercel sets VERCEL_PROJECT_PRODUCTION_URL to the production host, without a scheme.
const productionHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;

export default defineConfig({
  site: productionHost ? `https://${productionHost}` : "http://localhost:4321",
  output: "static",
  trailingSlash: "never",
  build: {
    format: "file",
    // Inline every stylesheet: each page is one HTML request (see the budgets in lighthouserc.json).
    inlineStylesheets: "always",
  },
  integrations: [placeholderGuard()],
});

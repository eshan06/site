// @ts-check
import { defineConfig } from "astro/config";

import { placeholderGuard } from "./src/integrations/placeholder-guard.ts";
import { siteUrl } from "./src/lib/site-url.ts";

export default defineConfig({
  site: siteUrl(),
  output: "static",
  trailingSlash: "never",
  build: {
    format: "file",
  },
  integrations: [placeholderGuard()],
});

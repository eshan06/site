// @ts-check
// A small site built by tests/content-build.test.ts: the real content schemas, route table,
// placeholder guard, and agent files, run against fixture content.
import { defineConfig } from "astro/config";

import { placeholderGuard } from "../../../src/integrations/placeholder-guard.ts";

export default defineConfig({
  site: "https://fixture.example",
  // The real site's static files, so the fixture pages' icon links resolve.
  publicDir: "../../../public",
  output: "static",
  // A check run builds into its own cache directory so concurrent builds never share one.
  ...(process.env.FIXTURE_CACHE_DIR ? { cacheDir: process.env.FIXTURE_CACHE_DIR } : {}),
  trailingSlash: "never",
  build: { format: "file", inlineStylesheets: "always" },
  integrations: [placeholderGuard()],
});

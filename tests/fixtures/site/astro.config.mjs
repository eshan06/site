// @ts-check
// A small site built by tests/content-build.test.ts: the real content schemas,
// route table, and placeholder guard, run against fixture content.
import { defineConfig } from "astro/config";

import { placeholderGuard } from "../../../src/integrations/placeholder-guard.ts";

export default defineConfig({
  output: "static",
  trailingSlash: "never",
  build: { format: "file", inlineStylesheets: "always" },
  integrations: [placeholderGuard()],
});

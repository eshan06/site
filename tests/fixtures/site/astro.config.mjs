// @ts-check
// A small site built by tests/content-build.test.ts: the real content schemas, route table,
// placeholder guard, and agent files, run against fixture content.
import { defineConfig } from "astro/config";

import { placeholderGuard } from "../../../src/integrations/placeholder-guard.ts";

export default defineConfig({
  site: "https://fixture.example",
  output: "static",
  trailingSlash: "never",
  build: { format: "file", inlineStylesheets: "always" },
  integrations: [placeholderGuard()],
});

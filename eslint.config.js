// @ts-check
import js from "@eslint/js";
import astro from "eslint-plugin-astro";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig(
  globalIgnores([
    "dist/",
    ".astro/",
    ".vercel/",
    "tests/.runs/",
    "tests/fixtures/*/dist/",
    "tests/fixtures/*/.astro/",
    "test-results/",
    "playwright-report/",
    ".lighthouseci/",
  ]),
  js.configs.recommended,
  tseslint.configs.strict,
  astro.configs.recommended,
  // Template accessibility rules from eslint-plugin-jsx-a11y, applied to .astro files.
  astro.configs["jsx-a11y-strict"],
  {
    languageOptions: {
      globals: { ...globals.node },
    },
  },
  {
    // The render engine's per-frame loops index typed arrays inside bounds they have just set up;
    // `!` keeps those reads free of the extra branch a `?? 0` fallback would add to every sample.
    files: ["src/engine/**/*.ts"],
    rules: { "@typescript-eslint/no-non-null-assertion": "off" },
  },
);

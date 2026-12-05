// Astro integration for the placeholder guard (check A6).
// After each build it scans `src/content/` and the built output for `{{captain:` placeholders.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import type { AstroIntegration } from "astro";
import { parse } from "yaml";

import { profileSchema } from "../lib/content-schemas.ts";
import { findPlaceholders, formatHits, placeholderVerdict } from "../lib/placeholders.ts";
import { readTextFiles } from "../lib/text-files.ts";

async function readLaunched(root: string): Promise<boolean> {
  const text = await readFile(join(root, "src/content/profile.yaml"), "utf8");
  return profileSchema.shape.launched.parse((parse(text) as { launched?: unknown }).launched);
}

export function placeholderGuard(): AstroIntegration {
  let root = "";
  return {
    name: "placeholder-guard",
    hooks: {
      "astro:config:setup": ({ config }) => {
        root = fileURLToPath(config.root);
      },
      "astro:build:done": async ({ dir, logger }) => {
        const files = [
          ...(await readTextFiles(join(root, "src/content"), root)),
          ...(await readTextFiles(fileURLToPath(dir), root)),
        ];
        const hits = findPlaceholders(files);
        const launched = await readLaunched(root);
        const verdict = placeholderVerdict({
          hits: hits.length,
          launched,
          vercelEnv: process.env["VERCEL_ENV"],
        });

        if (verdict === "clean") return;
        const summary = `${hits.length} {{captain: ...}} placeholder(s) remain:\n${formatHits(hits)}`;
        if (verdict === "fail") {
          throw new Error(
            `Placeholder guard: the profile is launched and this is a production build, but ${summary}`,
          );
        }
        logger.warn(
          `${summary}\nProduction builds fail on these once profile.yaml sets launched: true.`,
        );
      },
    },
  };
}

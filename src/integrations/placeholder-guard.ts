// Astro integration for the placeholder guard (check A6).
// After each build it scans `src/content/` and the built output for `{{captain:` placeholders.
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import type { AstroIntegration } from "astro";
import { parse } from "yaml";

import { profileSchema } from "../lib/content-schemas.ts";
import {
  findPlaceholders,
  formatHits,
  placeholderVerdict,
  type TextFile,
} from "../lib/placeholders.ts";

const TEXT_EXTENSIONS = /\.(?:html|md|txt|json|xml|yaml|yml|js|css)$/;

async function readTextFiles(dir: string, root: string): Promise<TextFile[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => []);
  return Promise.all(
    entries
      .filter((entry) => entry.isFile() && TEXT_EXTENSIONS.test(entry.name))
      .map(async (entry) => {
        const path = join(entry.parentPath, entry.name);
        return { file: relative(root, path), text: await readFile(path, "utf8") };
      }),
  );
}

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

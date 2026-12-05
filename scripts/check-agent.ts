// `npm run check:agent`: runs checks A1 to A5, A7, and A11 on the built site in `dist/`
// and the Vercel build output in `.vercel/output/`.
// Run `npm run build` first, with the same environment, so the site origin matches.
import { readdir, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { siteUrl } from "../src/lib/site-url.ts";
import { CHECK_NAMES, runAgentChecks, type VercelOutput } from "./agent-checks.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DIST = join(ROOT, "dist");
const TEXT_FILE = /\.(?:html|md|txt|xml)$/;

async function readDist(): Promise<Map<string, string>> {
  const entries = await readdir(DIST, { recursive: true, withFileTypes: true }).catch(() => {
    throw new Error("dist/ is missing: run `npm run build` first.");
  });
  const files = new Map<string, string>();
  for (const entry of entries) {
    if (!entry.isFile() || !TEXT_FILE.test(entry.name)) continue;
    const path = join(entry.parentPath, entry.name);
    files.set(relative(DIST, path).split(sep).join("/"), await readFile(path, "utf8"));
  }
  return files;
}

/** The adapter's output: its function folders and `config.json`. */
async function readVercelOutput(): Promise<VercelOutput> {
  const output = join(ROOT, ".vercel/output");
  const config = await readFile(join(output, "config.json"), "utf8").catch(() => {
    throw new Error(".vercel/output/ is missing: run `npm run build` first.");
  });
  const functions = (
    await readdir(join(output, "functions"), { withFileTypes: true }).catch(() => [])
  )
    .filter((entry) => entry.isDirectory() && entry.name.endsWith(".func"))
    .map((entry) => entry.name);
  return { functions, config: JSON.parse(config) as unknown };
}

const results = runAgentChecks({
  files: await readDist(),
  vercelJson: JSON.parse(await readFile(join(ROOT, "vercel.json"), "utf8")) as unknown,
  site: siteUrl(),
  vercelOutput: await readVercelOutput(),
});

let failed = 0;
for (const [id, failures] of results) {
  console.log(`${failures.length === 0 ? "pass" : "FAIL"}  ${id}  ${CHECK_NAMES[id]}`);
  for (const failure of failures) console.log(`      ${failure.message}`);
  failed += failures.length;
}
if (failed > 0) {
  console.error(`\ncheck:agent: ${failed} problem(s).`);
  process.exitCode = 1;
}

// `npm run check:public`: the public-content guard (AGENTS.md, "Public content rule").
// Scans `src/content/` and the built `dist/` and fails on:
//   - a `github.com/<handle>/<repo>` link to a repository that is not a confirmed project,
//   - an email address or phone number,
//   - a phrase whose canonical SHA-256 hash is on `scripts/public-denylist.json`.
// Run it after `npm run build`.
//
// Usage:
//   node scripts/check-public.ts [--root <dir>]   check the site at <dir> (default: the cwd)
//   node scripts/check-public.ts --hash <phrase>  print the hash to add a phrase to the denylist
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

import { findViolations, formatViolations, hashPhrase } from "../src/lib/public-guard.ts";
import { loadGuardOptions } from "../src/lib/public-guard-site.ts";
import { readTextFiles } from "../src/lib/text-files.ts";

/** Returns the report and whether the site at `root` passes. */
async function checkPublic(root: string): Promise<{ ok: boolean; report: string }> {
  const dist = join(root, "dist");
  if (!existsSync(dist)) {
    return { ok: false, report: "Public-content guard: dist/ is missing; run `npm run build`." };
  }
  const options = await loadGuardOptions(root);
  const files = [
    ...(await readTextFiles(join(root, "src/content"), root)),
    ...(await readTextFiles(dist, root)),
  ];
  const violations = findViolations(files, options);
  if (violations.length === 0) {
    return { ok: true, report: `Public-content guard: ${files.length} files clean.` };
  }
  return {
    ok: false,
    report:
      `Public-content guard: ${violations.length} violation(s) of the public content rule ` +
      `(AGENTS.md):\n${formatViolations(violations)}`,
  };
}

const { values } = parseArgs({
  options: { root: { type: "string" }, hash: { type: "string" } },
});

if (values.hash !== undefined) {
  try {
    console.log(hashPhrase(values.hash));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
} else {
  const { ok, report } = await checkPublic(resolve(values.root ?? process.cwd()));
  if (ok) {
    console.log(report);
  } else {
    console.error(report);
    process.exitCode = 1;
  }
}

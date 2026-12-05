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
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

import { parse } from "yaml";

import { profileSchema, projectSchema } from "../src/lib/content-schemas.ts";
import {
  approvedRepos,
  findViolations,
  formatViolations,
  hashPhrase,
  parseDenylist,
} from "../src/lib/public-guard.ts";
import { readTextFiles } from "../src/lib/text-files.ts";

/** The denylist, by path from the site root. */
const DENYLIST_PATH = "scripts/public-denylist.json";

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---/;

async function readProjects(root: string) {
  const files = await readTextFiles(join(root, "src/content/projects"), root);
  return files
    .filter(({ file }) => file.endsWith(".md"))
    .map(({ file, text }) => {
      const result = projectSchema.safeParse(parse(FRONTMATTER.exec(text)?.[1] ?? ""));
      if (!result.success) throw new Error(`${file}: invalid frontmatter\n${result.error.message}`);
      return result.data;
    });
}

/** Returns the report and whether the site at `root` passes. */
async function checkPublic(root: string): Promise<{ ok: boolean; report: string }> {
  const dist = join(root, "dist");
  if (!existsSync(dist)) {
    return { ok: false, report: "Public-content guard: dist/ is missing; run `npm run build`." };
  }
  const profile = profileSchema.parse(
    parse(await readFile(join(root, "src/content/profile.yaml"), "utf8")),
  );
  const denylist = parseDenylist(JSON.parse(await readFile(join(root, DENYLIST_PATH), "utf8")));
  const files = [
    ...(await readTextFiles(join(root, "src/content"), root)),
    ...(await readTextFiles(dist, root)),
  ];
  const violations = findViolations(files, {
    handle: profile.handle,
    approvedRepos: approvedRepos(profile.handle, await readProjects(root)),
    denylist,
  });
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

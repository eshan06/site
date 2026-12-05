// Loads the public-content guard's options from a site on disk.
// `scripts/check-public.ts` uses it, and so does the test that checks the real content.
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { parse } from "yaml";

import { profileSchema, projectSchema } from "./content-schemas.ts";
import { approvedRepos, parseDenylist, type GuardOptions } from "./public-guard.ts";
import { readTextFiles } from "./text-files.ts";

/** The denylist, by path from the site root. */
export const DENYLIST_PATH = "scripts/public-denylist.json";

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

/**
 * The owner's handle from `profile.yaml`, the repositories of the confirmed projects, and the
 * hashed denylist, for the site at `root`.
 */
export async function loadGuardOptions(root: string): Promise<GuardOptions> {
  const profile = profileSchema.parse(
    parse(await readFile(join(root, "src/content/profile.yaml"), "utf8")),
  );
  return {
    handle: profile.handle,
    approvedRepos: approvedRepos(profile.handle, await readProjects(root)),
    denylist: parseDenylist(JSON.parse(await readFile(join(root, DENYLIST_PATH), "utf8"))),
  };
}

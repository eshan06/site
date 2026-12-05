// Reads the text files under a folder, for the guards that scan content and built output.
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";

import type { TextFile } from "./placeholders.ts";

const TEXT_EXTENSIONS = /\.(?:html|md|txt|json|xml|yaml|yml|js|mjs|css)$/;

/**
 * Reads every text file under `dir`, naming each by its path from `root`.
 * A missing `dir` reads as no files.
 */
export async function readTextFiles(dir: string, root: string): Promise<TextFile[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => []);
  const files = await Promise.all(
    entries
      .filter((entry) => entry.isFile() && TEXT_EXTENSIONS.test(entry.name))
      .map(async (entry) => {
        const path = join(entry.parentPath, entry.name);
        return { file: relative(root, path), text: await readFile(path, "utf8") };
      }),
  );
  return files.sort((a, b) => a.file.localeCompare(b.file));
}

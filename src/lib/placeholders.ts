// The placeholder guard's logic (check A6), kept free of Astro so it can be unit tested.

/** Every unfinished value in the content is written as `{{captain: ...}}`. */
export const PLACEHOLDER_MARKER = "{{captain:";

export interface PlaceholderHit {
  file: string;
  line: number;
  text: string;
}

export interface TextFile {
  file: string;
  text: string;
}

/** Finds every line that still holds a placeholder. */
export function findPlaceholders(files: readonly TextFile[]): PlaceholderHit[] {
  const hits: PlaceholderHit[] = [];
  for (const { file, text } of files) {
    text.split("\n").forEach((line, index) => {
      if (line.includes(PLACEHOLDER_MARKER)) {
        hits.push({ file, line: index + 1, text: line.trim() });
      }
    });
  }
  return hits;
}

export type PlaceholderVerdict = "clean" | "warn" | "fail";

/**
 * Placeholders only warn until the profile sets `launched: true`.
 * After launch, a production build (`VERCEL_ENV=production`) fails while any placeholder remains,
 * and every other build (previews, local) still only warns.
 */
export function placeholderVerdict(options: {
  hits: number;
  launched: boolean;
  vercelEnv: string | undefined;
}): PlaceholderVerdict {
  if (options.hits === 0) return "clean";
  return options.launched && options.vercelEnv === "production" ? "fail" : "warn";
}

export function formatHits(hits: readonly PlaceholderHit[]): string {
  return hits.map((hit) => `  ${hit.file}:${hit.line}  ${hit.text}`).join("\n");
}

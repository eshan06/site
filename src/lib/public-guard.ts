// The public-content guard's logic, kept free of the file system so it can be unit tested.
// `scripts/check-public.ts` runs it over `src/content/` and the built `dist/`.
// It enforces the rule in AGENTS.md: only approved project repositories, no contact details,
// and none of the names on the hashed denylist.
import { createHash } from "node:crypto";

import type { TextFile } from "./placeholders.ts";

export type ViolationKind = "repo-link" | "email" | "phone" | "denylist";

/**
 * One rule broken on one line.
 * It never carries the matched text: CI logs of a public repository are public too.
 */
export interface Violation {
  kind: ViolationKind;
  file: string;
  line: number;
}

export interface GuardOptions {
  /** The owner's GitHub handle, such as `eshan06`. */
  handle: string;
  /** Lowercase names of the owner's repositories that may be linked. */
  approvedRepos: ReadonlySet<string>;
  /** SHA-256 hex digests of canonical denylisted phrases (see `canonicalPhrase`). */
  denylist: ReadonlySet<string>;
}

/** A denylist entry and a run of words in the text match when their canonical forms match. */
export const MAX_PHRASE_WORDS = 4;

const DESCRIPTIONS: Record<ViolationKind, string> = {
  "repo-link": "link to a repository that is not a confirmed project",
  email: "email address",
  phone: "phone number",
  denylist: "denylisted name",
};

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function repoLinkPattern(handle: string): RegExp {
  return new RegExp(`github\\.com/${escapeRegExp(handle)}/([A-Za-z0-9._-]+)`, "gi");
}

function normalizeRepo(name: string): string {
  return name
    .toLowerCase()
    .replace(/[.-]+$/, "")
    .replace(/\.git$/, "");
}

/** The repository name a `github.com/<handle>/<repo>` URL points at, or undefined. */
export function repoName(url: string, handle: string): string | undefined {
  const match = repoLinkPattern(handle).exec(url);
  return match?.[1] === undefined ? undefined : normalizeRepo(match[1]);
}

/** The repositories of the confirmed projects: the only ones the site may link to. */
export function approvedRepos(
  handle: string,
  projects: readonly { repo?: string | undefined; confirmed: boolean }[],
): Set<string> {
  const names = new Set<string>();
  for (const project of projects) {
    if (!project.confirmed || project.repo === undefined) continue;
    const name = repoName(project.repo, handle);
    if (name !== undefined) names.add(name);
  }
  return names;
}

/** Splits text into words: runs of letters or digits, also split at camelCase boundaries. */
function words(text: string): string[] {
  const plain = text.normalize("NFKD").replace(/\p{M}+/gu, "");
  return Array.from(plain.match(/\p{Lu}+(?!\p{Ll})|\p{Lu}?\p{Ll}+|\p{L}+|\p{N}+/gu) ?? []).map(
    (word) => word.toLowerCase(),
  );
}

/**
 * The form a phrase is hashed in: its words, lowercase, joined with nothing between them.
 * So `Some-Name`, `some name`, `some_name`, and `SomeName` all become `somename`.
 */
export function canonicalPhrase(phrase: string): string {
  return words(phrase).join("");
}

export function hashPhrase(phrase: string): string {
  const count = words(phrase).length;
  if (count > MAX_PHRASE_WORDS) {
    throw new Error(
      `a denylist phrase can have at most ${MAX_PHRASE_WORDS} words, this one has ${count}`,
    );
  }
  return createHash("sha256").update(canonicalPhrase(phrase)).digest("hex");
}

const EMAIL =
  /(?<![\w.%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}(?![\w-])|mailto:/gi;

const PHONE = new RegExp(
  [
    // North American: 555-123-4567, (555) 123-4567, +1 555.123.4567, 555 123 4567.
    String.raw`(?<![\w+.-])(?:\+?1[ .-]?)?(?:\(\d{3}\)|\d{3})[ .-]?\d{3}[ .-]\d{4}(?![\w-]|\.\d)`,
    // International, with a leading +: +44 20 7946 0000, +91-98765-43210.
    String.raw`(?<![\w)\]+])\+\d{1,3}(?:[ .-]?\(?\d{1,5}\)?){2,5}(?![\w-]|\.\d)`,
    "tel:",
  ].join("|"),
  "gi",
);

function digitCount(text: string): number {
  return text.replace(/\D/g, "").length;
}

function isPhone(match: string): boolean {
  if (match.toLowerCase() === "tel:") return true;
  const digits = digitCount(match);
  return digits >= 10 && digits <= 15;
}

function scanLine(text: string, options: GuardOptions): Set<ViolationKind> {
  const kinds = new Set<ViolationKind>();
  for (const match of text.matchAll(repoLinkPattern(options.handle))) {
    if (!options.approvedRepos.has(normalizeRepo(match[1] ?? ""))) kinds.add("repo-link");
  }
  if (EMAIL.test(text)) kinds.add("email");
  EMAIL.lastIndex = 0;
  for (const match of text.matchAll(PHONE)) {
    if (isPhone(match[0])) kinds.add("phone");
  }
  return kinds;
}

/** Lines holding a run of up to `MAX_PHRASE_WORDS` words whose canonical hash is denylisted. */
function denylistedLines(text: string, denylist: ReadonlySet<string>): Set<number> {
  const lines = new Set<number>();
  if (denylist.size === 0) return lines;
  // One stream of words for the whole file, so a phrase broken across lines still matches.
  const stream: { word: string; line: number }[] = [];
  text.split("\n").forEach((line, index) => {
    for (const word of words(line)) stream.push({ word, line: index + 1 });
  });
  for (let start = 0; start < stream.length; start++) {
    let phrase = "";
    for (let end = start; end < Math.min(stream.length, start + MAX_PHRASE_WORDS); end++) {
      phrase += stream[end]?.word ?? "";
      if (denylist.has(createHash("sha256").update(phrase).digest("hex"))) {
        lines.add(stream[start]?.line ?? 0);
      }
    }
  }
  return lines;
}

/** Every rule each file breaks, one entry per kind per line, in file and line order. */
export function findViolations(files: readonly TextFile[], options: GuardOptions): Violation[] {
  const violations: Violation[] = [];
  for (const { file, text } of files) {
    const byLine = new Map<number, Set<ViolationKind>>();
    text.split("\n").forEach((line, index) => {
      const kinds = scanLine(line, options);
      if (kinds.size > 0) byLine.set(index + 1, kinds);
    });
    for (const line of denylistedLines(text, options.denylist)) {
      byLine.set(line, (byLine.get(line) ?? new Set()).add("denylist"));
    }
    for (const line of [...byLine.keys()].sort((a, b) => a - b)) {
      for (const kind of byLine.get(line) ?? []) violations.push({ kind, file, line });
    }
  }
  return violations;
}

/** One line per violation, naming the rule but never echoing the text that broke it. */
export function formatViolations(violations: readonly Violation[]): string {
  return violations
    .map((violation) => `  ${violation.file}:${violation.line}  ${DESCRIPTIONS[violation.kind]}`)
    .join("\n");
}

/** A denylist file holds only SHA-256 hex digests; anything else is refused. */
export function parseDenylist(json: unknown): Set<string> {
  const entries = (json as { sha256?: unknown } | null)?.sha256;
  if (!Array.isArray(entries)) throw new Error("the denylist must have a `sha256` array");
  for (const entry of entries) {
    if (typeof entry !== "string" || !/^[0-9a-f]{64}$/.test(entry)) {
      throw new Error("every denylist entry must be a lowercase SHA-256 hex digest");
    }
  }
  return new Set(entries as string[]);
}

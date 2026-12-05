// The agent prompt's commands, shared by `POST /agent` and the browser prompt on `/`.
// Free of imports so the browser bundle stays small.

/** The largest request body `POST /agent` reads, in bytes. */
export const MAX_COMMAND_BYTES = 200;

/** Answers by command, such as `whoami` or `open bali`, each a short Markdown text. */
export type AnswerTable = Readonly<Record<string, string>>;

/** The answers for requests the table cannot answer. The input is never echoed. */
export const NOT_FOUND = "not found · try help";
export const TOO_LARGE = `too long · send at most ${MAX_COMMAND_BYTES} bytes`;
export const METHOD_NOT_ALLOWED = "method not allowed · use GET or POST";
export const RATE_LIMITED = "slow down · try again in a minute";

/** A command line as the table keys it: trimmed, single spaces, lowercase. */
export function normalizeCommand(raw: string): string {
  return raw.trim().replace(/\s+/g, " ").toLowerCase();
}

/** The answer to a command line, or undefined when the table has none. */
export function answerFor(table: AnswerTable, raw: string): string | undefined {
  const command = normalizeCommand(raw);
  return Object.hasOwn(table, command) ? table[command] : undefined;
}

/** One piece of an answer line: text, or a link showing its text. */
export interface AnswerPart {
  readonly text: string;
  readonly href?: string;
}

const LINK = /\[((?:\\.|[^\]\\])+)\]\(([^()\s]+)\)/g;

/** Glues each ` · ` separator to the word before it, so a wrapped line never starts with one. */
function glueSeparators(text: string): string {
  return text.replace(/ ·(?= |$)/g, "\u00a0·");
}

/**
 * An answer as the prompt shows it: one entry per non-blank Markdown line, with every
 * `[text](url)` link split out so the page can render it as a link and the rest as text.
 * Separators (` · `) wrap with the word before them.
 */
export function answerLines(markdown: string): AnswerPart[][] {
  return markdown
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => {
      const parts: AnswerPart[] = [];
      let at = 0;
      for (const match of line.matchAll(LINK)) {
        if (match.index > at) parts.push({ text: glueSeparators(line.slice(at, match.index)) });
        parts.push({ text: (match[1] ?? "").replace(/\\(.)/g, "$1"), href: match[2] ?? "" });
        at = match.index + match[0].length;
      }
      if (at < line.length) parts.push({ text: glueSeparators(line.slice(at)) });
      return parts;
    });
}

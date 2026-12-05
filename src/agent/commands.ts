// The commands `POST /agent` answers, and the answers for requests it cannot answer.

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

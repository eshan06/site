// Words for the agent view on `/` (approved prototype 05).
// Kept free of Astro so they can be unit tested; the page takes the handle and byline from the profile.
import type { Profile } from "./content-schemas.ts";

/** The line under the `# <handle>` heading. */
export const MADE_FOR = "made for agents";

/** The prompt's label: the endpoint a command line is sent to. */
export const PROMPT_LABEL = "POST /agent ›";

/** The prompt's placeholder text. */
export const PROMPT_PLACEHOLDER = "try help";

/** The command the answer line shows before anything is typed. */
export const FIRST_COMMAND = "whoami";

/** The answer to `whoami`: the handle, then the byline. */
export function whoami(profile: Pick<Profile, "handle" | "byline">): string {
  return `${profile.handle} · ${profile.byline}`;
}

/** The page's meta description. */
export function agentDescription(profile: Pick<Profile, "handle">): string {
  return `${profile.handle}, ${MADE_FOR}. Read /llms.txt, or send Accept: text/markdown to any URL.`;
}

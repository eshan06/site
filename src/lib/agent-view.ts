// Words for the agent view on `/` (approved prototype 05).
// Kept free of Astro so they can be unit tested; the page takes the handle and byline from the profile.
import type { Profile } from "./content-schemas.ts";

/** The line under the `# <handle>` heading. */
export const MADE_FOR = "made for agents";

/** The prompt's label: the endpoint a command line is sent to. */
export const PROMPT_LABEL = "POST /agent ›";

/** The prompt's placeholder text. */
export const PROMPT_PLACEHOLDER = "try help";

/** The command a visitor types to leave for the human view. */
export const HUMAN_COMMAND = "human";

/** The label on answers the scripted demo gives locally, without a request. */
export const REPLAY_LABEL = "replay";

/** The page's meta description. */
export function agentDescription(profile: Pick<Profile, "handle">): string {
  return `${profile.handle}, ${MADE_FOR}. Read /llms.txt, or send Accept: text/markdown to any URL.`;
}

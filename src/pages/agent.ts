// `/agent`: the site's one Vercel Function (`prerender = false`, through `@astrojs/vercel`).
// POST one command, such as `whoami`; GET lists the commands. See `src/lib/agent-endpoint.ts`.
import type { APIRoute } from "astro";
import { checkRateLimit } from "@vercel/firewall";

import { agentHelp, buildAnswerTable } from "../lib/agent-answers.ts";
import { handleAgentRequest, type AgentEndpoint } from "../lib/agent-endpoint.ts";
import { getAgentFileInput } from "../lib/routes.ts";

export const prerender = false;

/** The id of the Vercel WAF rate-limit rule this endpoint honours, when the project has one. */
export const RATE_LIMIT_ID = "agent";

/**
 * Asks the Vercel Firewall whether this request is over the `agent` rate limit.
 * Outside Vercel, with no rule configured, or when the check fails, the request goes through:
 * the endpoint is a capped table lookup, so abuse costs only invocations.
 */
async function rateLimited(request: Request): Promise<boolean> {
  if (process.env["VERCEL"] !== "1") return false;
  try {
    const { rateLimited } = await checkRateLimit(RATE_LIMIT_ID, { request, timeout: 1000 });
    return rateLimited;
  } catch {
    return false;
  }
}

let endpoint: Promise<AgentEndpoint> | undefined;

/** The answers come from the content the build bundled, so they are built once per instance. */
async function load(site: URL | undefined): Promise<AgentEndpoint> {
  const input = await getAgentFileInput(site);
  return { table: buildAnswerTable(input), help: agentHelp(input), rateLimited };
}

export const ALL: APIRoute = async ({ request, site }) => {
  endpoint ??= load(site).catch((error: unknown) => {
    endpoint = undefined; // Let the next request try again.
    throw error;
  });
  return handleAgentRequest(request, await endpoint);
};

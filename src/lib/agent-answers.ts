// The answers `POST /agent` gives, built from the route table at build time, so they always match
// the Markdown twins. The function, the browser prompt's replay, and `GET /agent` all read them.
// Pure, so it can be unit tested.
import type { AnswerTable } from "../agent/commands.ts";
import { MAX_COMMAND_BYTES } from "../agent/commands.ts";
import { absoluteUrl, llmsTxt, type AgentFileInput } from "./agent-files.ts";
import { linkText, type Route } from "./route-table.ts";

/** The command the prompt shows answered before anything is typed. */
export const FIRST_COMMAND = "whoami";

/** The commands, in the order `help` lists them. */
export const COMMANDS = [
  ["whoami", "who runs this site"],
  ["ls projects", "the projects, newest first"],
  ["open <slug>", "one project, such as `open {slug}`"],
  ["cat llms.txt", "the site index"],
  ["human", "the page for humans"],
  ["help", "this list"],
] as const;

/** The project slug of a project route, `bali` for `/projects/bali`. */
export function slugOf(route: Route): string {
  return route.path.slice("/projects/".length);
}

/** A Markdown link that shows the site path and points at the absolute URL. */
function pathLink(site: string, path: string): string {
  return `[${linkText(path)}](${absoluteUrl(site, path)})`;
}

/** Builds every answer, keyed by its normalized command. */
export function buildAnswerTable(input: AgentFileInput): AnswerTable {
  const { routes, profile, site } = input;
  const home = routes.find((route) => route.kind === "agent-home");
  if (!home) throw new Error("The route table has no agent home route.");
  const projects = routes.filter((route) => route.kind === "project");

  const table: Record<string, string> = {
    whoami: [
      `${profile.handle} · ${profile.name}`,
      profile.byline,
      pathLink(site, home.twinPath),
    ].join("\n\n"),
    "ls projects":
      projects.length === 0
        ? `No projects yet.\n\n${pathLink(site, home.twinPath)}`
        : [
            `${projects.length} ${projects.length === 1 ? "project" : "projects"}, newest first:`,
            projects
              .map((route) => `[${linkText(slugOf(route))}](${absoluteUrl(site, route.twinPath)})`)
              .join(" · "),
            "open <slug> for one",
          ].join("\n\n"),
  };

  for (const route of projects) {
    table[`open ${slugOf(route)}`] = [
      `# ${route.title}`,
      route.summary,
      pathLink(site, route.twinPath),
    ].join("\n\n");
  }

  const sections = llmsTxt(input)
    .split("\n")
    .filter((line) => line.startsWith("## "))
    .map((line) => line.slice(3));
  table["cat llms.txt"] = [
    `# ${profile.handle}`,
    `Sections: ${sections.join(" · ")}`,
    `${pathLink(site, "/llms.txt")} · ${pathLink(site, "/llms-full.txt")}`,
  ].join("\n\n");

  table["human"] = `For humans: ${pathLink(site, "/humans")}`;
  table["help"] = [
    COMMANDS.map(([command]) => command).join(" · "),
    `${pathLink(site, "/agent")} for details`,
  ].join("\n\n");

  return table;
}

/** `GET /agent`: how to talk to the site, as Markdown. */
export function agentHelp(input: AgentFileInput): string {
  const { routes, profile, site } = input;
  const example = routes.find((route) => route.kind === "project");
  const slug = example ? slugOf(example) : "<slug>";
  return [
    `# ${profile.handle}: POST /agent`,
    "",
    `> Send one command as the request body, at most ${MAX_COMMAND_BYTES} bytes. Every answer is Markdown with absolute links to the full files.`,
    "",
    "## Commands",
    "",
    ...COMMANDS.map(
      ([command, about]) => `- \`${command}\`: ${about.replace("{slug}", linkText(slug))}`,
    ),
    "",
    "## Example",
    "",
    "```sh",
    `curl -X POST --data whoami ${absoluteUrl(site, "/agent")}`,
    "```",
    "",
    "An unknown command returns 404, a body over the limit 413, and too many requests 429.",
    "",
    `Index of this site: [llms.txt](${absoluteUrl(site, "/llms.txt")})`,
    "",
  ].join("\n");
}

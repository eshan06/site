// The one route table every surface is built from: HTML pages, Markdown twins,
// `llms.txt`, `llms-full.txt`, JSON-LD, and the `/agent` answers.
// This module is pure so it can be unit tested; `routes.ts` feeds it the content collections.
import type { Graph } from "schema-dts";

import type { Profile, ProjectData } from "./content-schemas.ts";
import { routeGraph } from "./json-ld.ts";

export type RouteKind = "agent-home" | "human-home" | "project";

export interface Route {
  /** The HTML URL path, with no trailing slash. */
  path: string;
  /** The Markdown twin's path. `/` and `/humans` share `/index.md`. */
  twinPath: string;
  kind: RouteKind;
  title: string;
  /** One line describing the page. */
  summary: string;
  /** The page's content as Markdown, the body of its twin. */
  toMarkdown(): string;
  /** The page's schema.org JSON-LD graph. `site` is the origin, such as `https://eshan06.vercel.app`. */
  toJsonLd(site: string): Graph;
}

/** A project entry as the content collection returns it. */
export interface ProjectEntry {
  /** The file name without `.md`, used as the URL slug. */
  id: string;
  data: ProjectData;
  /** The Markdown body under the frontmatter. */
  body?: string | undefined;
}

export interface RouteTableInput {
  profile: Profile;
  projects: readonly ProjectEntry[];
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** The Markdown twin path for an HTML path. */
export function twinPathFor(path: string): string {
  if (path === "/" || path === "/humans") return "/index.md";
  return `${path}.md`;
}

/** Escapes text so it reads literally inside Markdown link text. */
export function linkText(text: string): string {
  return text.replace(/[\\[\]]/g, (char) => `\\${char}`);
}

/** Confirmed projects only, newest first, then by title. */
export function publishedProjects(projects: readonly ProjectEntry[]): ProjectEntry[] {
  return projects
    .filter((project) => project.data.confirmed)
    .sort((a, b) => b.data.year - a.data.year || a.data.title.localeCompare(b.data.title));
}

function homeMarkdown(profile: Profile, projects: readonly ProjectEntry[]): string {
  const projectLines =
    projects.length === 0
      ? ["No projects yet."]
      : projects.map((p) => `- [${linkText(p.data.title)}](/projects/${p.id}): ${p.data.summary}`);
  const linkLines = profile.sameAs.map((url) => {
    const { hostname, pathname } = new URL(url);
    return `- [${linkText(`${hostname}${pathname}`.replace(/\/$/, ""))}](${url})`;
  });

  return [
    `# ${profile.handle}`,
    "",
    `${profile.name}: ${profile.byline}`,
    "",
    profile.intro,
    "",
    "## Projects",
    "",
    ...projectLines,
    "",
    "## Links",
    "",
    ...linkLines,
    "",
  ].join("\n");
}

function projectMarkdown(project: ProjectEntry): string {
  const { data } = project;
  const facts = [
    `- Year: ${data.year}`,
    ...(data.tags.length > 0 ? [`- Tags: ${data.tags.join(", ")}`] : []),
    ...(data.repo ? [`- Repository: <${data.repo}>`] : []),
    ...(data.live ? [`- Live: <${data.live}>`] : []),
  ];
  const body = project.body?.trim();

  return [
    `# ${data.title}`,
    "",
    `> ${data.summary}`,
    "",
    ...facts,
    "",
    ...(body ? [body, ""] : []),
  ].join("\n");
}

/**
 * Builds the route table: `/`, `/humans`, then one `/projects/<slug>` per confirmed project.
 * An unconfirmed project never gets a route, so no surface can render it.
 */
export function buildRoutes({ profile, projects }: RouteTableInput): Route[] {
  const published = publishedProjects(projects);
  for (const project of published) {
    if (!SLUG.test(project.id)) {
      throw new Error(`Project file name "${project.id}" is not a lowercase, dash-separated slug.`);
    }
  }

  const home = () => homeMarkdown(profile, published);
  const route = (page: Omit<Route, "twinPath" | "toJsonLd">, project?: ProjectEntry): Route => ({
    ...page,
    twinPath: twinPathFor(page.path),
    toJsonLd: (site) => routeGraph({ ...page, profile, projects: published, site, project }),
  });

  const routes: Route[] = [
    route({
      path: "/",
      kind: "agent-home",
      title: profile.handle,
      summary: profile.byline,
      toMarkdown: home,
    }),
    route({
      path: "/humans",
      kind: "human-home",
      title: profile.name,
      summary: profile.byline,
      toMarkdown: home,
    }),
  ];

  for (const project of published) {
    routes.push(
      route(
        {
          path: `/projects/${project.id}`,
          kind: "project",
          title: project.data.title,
          summary: project.data.summary,
          toMarkdown: () => projectMarkdown(project),
        },
        project,
      ),
    );
  }

  return routes;
}

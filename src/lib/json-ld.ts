// Builds the one schema.org JSON-LD graph each HTML page embeds.
// Every node comes from the content collections through the route table; nothing here holds a fact.
// The types come from `schema-dts`, so a misspelled property or a wrong value type fails `tsc`.
// Deliberately absent everywhere: `email`, `telephone`, and `address` (see AGENTS.md).
import type {
  Graph,
  IdReference,
  ItemList,
  Person,
  ProfilePage,
  SoftwareSourceCode,
  Thing,
  WebPage,
  WebSite,
} from "schema-dts";

import type { Profile } from "./content-schemas.ts";
import type { ProjectEntry, RouteKind } from "./route-table.ts";

/** Keys no JSON-LD node may carry: the site publishes no contact details. */
export const FORBIDDEN_KEYS: readonly string[] = ["email", "telephone", "address"];

/** The absolute URL of a path on the site. `site` is an origin, such as `https://eshan06.vercel.app`. */
function urlOf(site: string, path: string): string {
  return new URL(path, `${site.replace(/\/$/, "")}/`).href;
}

/** The stable `@id` of the site owner. */
export function personId(site: string): string {
  return `${urlOf(site, "/")}#person`;
}

/** The stable `@id` of the site itself. */
export function websiteId(site: string): string {
  return `${urlOf(site, "/")}#website`;
}

/** The stable `@id` of the page at `path`. */
export function webPageId(site: string, path: string): string {
  return `${urlOf(site, path)}#webpage`;
}

/** The stable `@id` of the project whose page is at `path`. */
export function projectId(site: string, path: string): string {
  return `${urlOf(site, path)}#project`;
}

function ref(id: string): IdReference {
  return { "@id": id };
}

/** Every tag of the published projects, once each, in project order. */
function topics(projects: readonly ProjectEntry[]): string[] {
  return [...new Set(projects.flatMap((project) => project.data.tags))];
}

export function personNode(
  profile: Profile,
  projects: readonly ProjectEntry[],
  site: string,
): Person {
  const knowsAbout = topics(projects);
  return {
    "@type": "Person",
    "@id": personId(site),
    name: profile.name,
    alternateName: profile.handle,
    url: urlOf(site, "/"),
    image: profile.avatar,
    description: profile.byline,
    ...(profile.affiliation
      ? { affiliation: { "@type": "CollegeOrUniversity", name: profile.affiliation } }
      : {}),
    ...(knowsAbout.length > 0 ? { knowsAbout } : {}),
    sameAs: [...profile.sameAs],
  };
}

export function websiteNode(profile: Profile, site: string): WebSite {
  return {
    "@type": "WebSite",
    "@id": websiteId(site),
    url: urlOf(site, "/"),
    name: profile.handle,
    description: profile.byline,
    author: ref(personId(site)),
  };
}

/** What a route's graph is built from. */
export interface RouteGraphInput {
  profile: Profile;
  /** Published projects only, in route table order. */
  projects: readonly ProjectEntry[];
  site: string;
  path: string;
  kind: RouteKind;
  title: string;
  summary: string;
  /** The project the page is about, for a project route. */
  project?: ProjectEntry | undefined;
}

function projectListNode({ projects, site, path }: RouteGraphInput): ItemList {
  return {
    "@type": "ItemList",
    "@id": `${urlOf(site, path)}#projects`,
    name: "Projects",
    numberOfItems: projects.length,
    itemListElement: projects.map((project, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: project.data.title,
      url: urlOf(site, `/projects/${project.id}`),
    })),
  };
}

function profilePageNodes(input: RouteGraphInput): Thing[] {
  const { site, path, title, summary, projects } = input;
  const page: ProfilePage = {
    "@type": "ProfilePage",
    "@id": webPageId(site, path),
    url: urlOf(site, path),
    name: title,
    description: summary,
    isPartOf: ref(websiteId(site)),
    mainEntity: ref(personId(site)),
  };
  return projects.length > 0 ? [page, projectListNode(input)] : [page];
}

function projectNodes({ site, path, title, summary, project }: RouteGraphInput): Thing[] {
  if (!project) throw new Error(`Project route ${path} has no project entry.`);
  const { data } = project;
  const page: WebPage = {
    "@type": "WebPage",
    "@id": webPageId(site, path),
    url: urlOf(site, path),
    name: title,
    description: summary,
    isPartOf: ref(websiteId(site)),
    mainEntity: ref(projectId(site, path)),
  };
  const code: SoftwareSourceCode = {
    "@type": "SoftwareSourceCode",
    "@id": projectId(site, path),
    name: data.title,
    description: data.summary,
    url: urlOf(site, path),
    author: ref(personId(site)),
    ...(data.year === undefined ? {} : { dateCreated: String(data.year) }),
    ...(data.repo ? { codeRepository: data.repo } : {}),
    ...(data.tags.length > 0 ? { keywords: data.tags.join(", ") } : {}),
    ...(data.live
      ? { targetProduct: { "@type": "SoftwareApplication", name: data.title, url: data.live } }
      : {}),
  };
  return [page, code];
}

/** The graph every page shares: the owner and the site. Pages that are not routes, such as the 404, carry only this. */
export function siteGraph(
  profile: Profile,
  projects: readonly ProjectEntry[],
  site: string,
): Graph {
  return {
    "@context": "https://schema.org",
    "@graph": [personNode(profile, projects, site), websiteNode(profile, site)],
  };
}

/** A route's graph: the shared owner and site, plus a `ProfilePage` or the project's nodes. */
export function routeGraph(input: RouteGraphInput): Graph {
  const shared = siteGraph(input.profile, input.projects, input.site)["@graph"];
  const page = input.kind === "project" ? projectNodes(input) : profilePageNodes(input);
  return { "@context": "https://schema.org", "@graph": [...shared, ...page] };
}

/**
 * JSON as text safe inside a `<script>` element: `<`, `>`, and `&` are escaped,
 * so no value can close the element early.
 */
export function serializeJson(value: unknown): string {
  return JSON.stringify(value).replace(
    /[<>&\u2028\u2029]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
}

/** The graph as text safe inside `<script type="application/ld+json">`. */
export function serializeJsonLd(graph: Graph): string {
  return serializeJson(graph);
}

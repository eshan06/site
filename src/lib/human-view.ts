// Text helpers for the human view (`/humans`, project pages, and the 404).
// Kept free of Astro so they can be unit tested.
import type { ProjectData } from "./content-schemas.ts";

/** Display names for profile hosts; any other host shows as its own address. */
const HOST_LABELS: Readonly<Record<string, string>> = {
  "github.com": "GitHub",
  "gitlab.com": "GitLab",
  "linkedin.com": "LinkedIn",
  "x.com": "X",
  "twitter.com": "X",
  "bsky.app": "Bluesky",
  "youtube.com": "YouTube",
};

/** A short, readable label for one of the owner's profile links. */
export function linkLabel(url: string): string {
  const { hostname, pathname } = new URL(url);
  const host = hostname.replace(/^www\./, "");
  return HOST_LABELS[host] ?? `${host}${pathname}`.replace(/\/$/, "");
}

/** The grey line under a project title: its year, then its tags. */
export function projectMeta(data: Pick<ProjectData, "year" | "tags">): string {
  return [String(data.year), ...data.tags].join(" · ");
}

/** A page's `<title>`: the page's own title, then the site's name. */
export function documentTitle(title: string, siteName: string): string {
  return title === siteName ? siteName : `${title} · ${siteName}`;
}

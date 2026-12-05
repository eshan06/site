// The site icon, as every HTML page links it from <head> through `SiteIcons.astro`.
// `public/favicon.svg` is the source; `npm run icons` renders the PNG fallbacks from it.

export interface Icon {
  rel: "icon" | "apple-touch-icon";
  href: string;
  type: "image/svg+xml" | "image/png";
  /** The icon's edge in pixels; the SVG's is its view box. */
  size: number;
}

/** Browsers that read SVG icons take the first; the rest fall back to the PNGs. */
export const ICONS: readonly Icon[] = [
  { rel: "icon", href: "/favicon.svg", type: "image/svg+xml", size: 32 },
  { rel: "icon", href: "/favicon-32.png", type: "image/png", size: 32 },
  { rel: "apple-touch-icon", href: "/apple-touch-icon.png", type: "image/png", size: 180 },
];

/** The `sizes` attribute of an icon's link: `any` for the scalable SVG. */
export function iconSizes(icon: Icon): string {
  return icon.type === "image/svg+xml" ? "any" : `${icon.size}x${icon.size}`;
}

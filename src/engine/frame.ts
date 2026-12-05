// Framing: where the render sits and how big, so it fills the space the text leaves free
// at any window size (approved prototype 05). Pure: no DOM, so the framing tests run in Node.

/** Camera distance at rest, and at the closest point of the dolly zoom. */
export const K2_REST = 8;
export const K2_CLOSE = 6.2;

/** The stacked layout (render under the header); the same query as `agent.css`. */
export const STACKED_QUERY = "(max-width: 760px), (max-aspect-ratio: 7/5)";

/** The render's monospace stack: system fonts only, so the cell grid never re-measures. */
export const FONT_FAMILY = 'ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace';

export interface Rect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** The render's centre and the radius its bounding sphere's silhouette fills on screen. */
export interface Fit {
  readonly cx: number;
  readonly cy: number;
  readonly fitR: number;
}

/**
 * The lens: the focal length at which a sphere of radius `rm`, seen from distance `k2`,
 * has a silhouette of exactly `fitR`. Recomputed every frame, so the dolly zoom never crops.
 */
export function lens(fitR: number, k2: number, rm: number): number {
  return (fitR * Math.sqrt(k2 * k2 - rm * rm)) / rm;
}

/** The space kept clear under the render in the stacked layout: `main`'s bottom padding there. */
export const STACKED_BOTTOM = 20;

/** Fits the render into the space the header leaves free. */
export function fit(w: number, h: number, header: Rect, stacked: boolean): Fit {
  if (stacked) {
    const top = header.bottom + 12;
    const bottom = h - STACKED_BOTTOM;
    return {
      cx: w / 2,
      cy: (top + bottom) / 2,
      fitR: Math.max(30, Math.min(w / 2 - 14, (bottom - top) / 2)),
    };
  }
  const left = header.right + 32;
  const right = w - 22;
  return {
    cx: (left + right) / 2,
    cy: h / 2,
    fitR: Math.max(30, Math.min((right - left) / 2, h / 2 - 30)),
  };
}

/** The glyph size in CSS pixels: smaller on small screens. */
export function fontSize(w: number, h: number): number {
  return Math.min(w, h) < 560 ? 9 : 12;
}

/** The height of one row of cells for a glyph size. */
export function cellHeight(fs: number): number {
  return Math.round(fs * 1.2);
}

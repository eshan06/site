// The build-time still frame: the pure raster run once in Node, so `/` shows the knot as plain
// monochrome text without JavaScript. The page puts it in a `<noscript>` `<pre aria-hidden="true">`.
import { K2_REST } from "./frame.ts";
import { CHARS } from "./palette.ts";
import { createGrid, raster } from "./raster.ts";
import { buildShapes, sampleCounts } from "./shapes.ts";
import { createState } from "./state.ts";

/** The frame's size in characters; at a 0.6 em glyph and 1.2 em rows it is square. */
export const STILL_COLS = 72;
export const STILL_ROWS = 36;

/** A small seeded generator (mulberry32), so the still frame is the same on every build. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The first knot at rest, lit as the live render starts, as lines of text (trailing spaces trimmed). */
export function stillFrame(cols = STILL_COLS, rows = STILL_ROWS): string {
  // Cells of 6 x 12 units, the shape of a monospace glyph (0.6 em) and its line (1.2 em); the scale is arbitrary.
  const cw = 6;
  const ch = 12;
  const w = cols * cw;
  const h = rows * ch;
  const grid = createGrid(w, h, cw, ch);
  const fitR = Math.min(w, h) / 2;
  // The density the live render uses for a knot about 260 CSS pixels across.
  const { nt, nu } = sampleCounts(260);
  const rand = seeded(6);
  const state = createState(nt);
  state.k2 = K2_REST;
  raster(
    grid,
    buildShapes(nt, nu, rand),
    state,
    { cx: w / 2, cy: h / 2, fitR },
    { stars: null, still: true, rand },
  );
  const lines: string[] = [];
  for (let r = 0; r < grid.rows; r++) {
    let line = "";
    for (let c = 0; c < grid.cols; c++) {
      const i = r * grid.cols + c;
      line += grid.cc[i]! < 0 ? " " : CHARS[grid.cch[i]!];
    }
    lines.push(line.trimEnd());
  }
  // Crop to the knot, so the page can centre what is drawn rather than the bounding sphere.
  const kept = lines.slice(
    lines.findIndex((line) => line.length > 0),
    lines.findLastIndex((line) => line.length > 0) + 1,
  );
  const indent = Math.min(
    ...kept.filter((line) => line.length > 0).map((line) => line.length - line.trimStart().length),
  );
  return kept.map((line) => line.slice(indent)).join("\n");
}

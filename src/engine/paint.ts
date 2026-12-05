// Paints a rastered grid as text: one fillText per colour per row, covering only the span that
// colour uses (approved prototype 05). This took prototype 01 from 46 to 60 fps at 4x CPU throttle.
// It takes any target with the four members it uses, so the paint budget test counts calls in Node.
import { CHARS, COLORS } from "./palette.ts";
import type { Grid } from "./raster.ts";

/** The part of a 2D canvas context the painter uses. */
export interface TextTarget {
  font: string;
  fillStyle: string | CanvasGradient | CanvasPattern;
  clearRect(x: number, y: number, w: number, h: number): void;
  fillText(text: string, x: number, y: number): void;
}

/** Reusable row buffers, one per colour, so painting a frame allocates only the strings it draws. */
export interface Painter {
  readonly cols: number;
  readonly bufs: string[][];
  readonly lo: Int16Array;
  readonly hi: Int16Array;
  readonly usedF: Uint8Array;
  readonly used: number[];
}

export function createPainter(cols: number): Painter {
  return {
    cols,
    bufs: COLORS.map(() => new Array<string>(cols).fill(" ")),
    lo: new Int16Array(COLORS.length),
    hi: new Int16Array(COLORS.length),
    usedF: new Uint8Array(COLORS.length),
    used: [],
  };
}

/** Clears the target and paints every lit cell of `g`. Returns the fillText calls made. */
export function paint(p: Painter, ctx: TextTarget, g: Grid, font: string): number {
  const { cc, cch, cols, rows, ch, cw } = g;
  const { bufs, lo, hi, usedF, used } = p;
  let calls = 0;
  ctx.clearRect(0, 0, g.w, g.h);
  ctx.font = font;
  for (let r = 0; r < rows; r++) {
    used.length = 0;
    const base = r * cols;
    for (let c = 0; c < cols; c++) {
      const ci = cc[base + c]!;
      if (ci < 0) continue;
      if (!usedF[ci]) {
        usedF[ci] = 1;
        used.push(ci);
        lo[ci] = c;
      }
      hi[ci] = c;
      bufs[ci]![c] = CHARS[cch[base + c]!]!;
    }
    const y = r * ch;
    for (const ci of used) {
      const arr = bufs[ci]!;
      const l = lo[ci]!;
      const h = hi[ci]!;
      ctx.fillStyle = COLORS[ci]!;
      ctx.fillText(arr.slice(l, h + 1).join(""), l * cw, y);
      calls++;
      arr.fill(" ", l, h + 1);
      usedF[ci] = 0;
    }
  }
  return calls;
}

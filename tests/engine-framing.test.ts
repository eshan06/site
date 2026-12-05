// The framing property test (plan section 3): at 9 window sizes, for every knot, every point of
// the shred-and-re-form transition, the dolly zoom, the bounce, the scanner, and random rotations,
// every lit cell sits inside the space the text leaves free and never over the header or prompt.
import { describe, expect, it } from "vitest";

import {
  cellHeight,
  fit,
  fontSize,
  K2_CLOSE,
  K2_REST,
  lens,
  type Fit,
  type Rect,
} from "../src/engine/frame.ts";
import { createGrid, raster, type Grid } from "../src/engine/raster.ts";
import { buildShapes, KNOTS, SCALE_MAX, sampleCounts } from "../src/engine/shapes.ts";
import { createState, step, type State } from "../src/engine/state.ts";
import { seeded } from "../src/engine/still.ts";

/** The window sizes the prototype was probed at. */
const SIZES = [
  [1440, 900],
  [1440, 760],
  [1280, 720],
  [1920, 1080],
  [1024, 768],
  [768, 1024],
  [390, 844],
  [844, 390],
  [360, 640],
] as const;

/** `agent.css`'s stacked query, `(max-width: 760px), (max-aspect-ratio: 7/5)`, for a window size. */
function stacked(w: number, h: number): boolean {
  return w <= 760 || w / h <= 7 / 5;
}

/**
 * The header and prompt boxes `agent.css` lays out at a window size, with `jitter` (0 to 1)
 * moving the edges that depend on the font by up to 40 px, so the test holds for any font.
 */
function boxes(w: number, h: number, jitter: () => number): { header: Rect; talk: Rect } {
  const j = () => (jitter() * 2 - 1) * 40;
  if (stacked(w, h)) {
    return {
      header: { left: 18, top: 70, right: Math.min(w - 18, 477 + j()), bottom: 200 + j() },
      talk: { left: 18, top: h - 20 - 120 + j(), right: w - 18, bottom: h - 20 },
    };
  }
  return {
    header: { left: 30, top: 26, right: 477 + j(), bottom: 150 + j() },
    talk: { left: 30, top: h - 28 - 110 + j(), right: 470, bottom: h - 28 },
  };
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/** Distance from a point to the nearest point of a rectangle. */
function distance(x: number, y: number, r: Rect): number {
  const dx = Math.max(r.left - x, 0, x - r.right);
  const dy = Math.max(r.top - y, 0, y - r.bottom);
  return Math.hypot(dx, dy);
}

/** Every lit cell's box. */
function litCells(g: Grid): Rect[] {
  const out: Rect[] = [];
  for (let r = 0; r < g.rows; r++) {
    for (let c = 0; c < g.cols; c++) {
      if ((g.cc[r * g.cols + c] ?? -1) < 0) continue;
      out.push({ left: c * g.cw, top: r * g.ch, right: (c + 1) * g.cw, bottom: (r + 1) * g.ch });
    }
  }
  return out;
}

describe("the lens", () => {
  it("fits the bounding sphere's silhouette to exactly fitR at every camera distance", () => {
    const rm = 4.2;
    for (let k2 = K2_CLOSE; k2 <= K2_REST; k2 += 0.15) {
      const k1 = lens(200, k2, rm);
      // The silhouette of a sphere seen from distance k2 is where the view ray is tangent to it.
      const z = -(rm * rm) / k2;
      const y = Math.sqrt(rm * rm - z * z);
      expect((k1 * y) / (z + k2)).toBeCloseTo(200, 6);
    }
  });
});

describe("framing at 9 window sizes", () => {
  for (const [w, h] of SIZES) {
    it(`${w}x${h} keeps every lit cell in the free space`, () => {
      const rand = seeded(w * 7919 + h);
      const fs = fontSize(w, h);
      const cw = fs * 0.6;
      const ch = cellHeight(fs);
      const grid = createGrid(w, h, cw, ch);
      let checked = 0;
      const bad: string[] = [];

      for (let layout = 0; layout < 3; layout++) {
        const { header, talk } = boxes(w, h, rand);
        const fr: Fit = fit(w, h, header, talk, stacked(w, h));
        const { nt, nu } = sampleCounts(fr.fitR);
        const shapes = buildShapes(nt, nu, rand);
        const state: State = createState(nt);
        // Run the clock so the bulge has moved off its starting phase.
        step(state, rand() * 4);

        for (let from = 0; from < KNOTS.length; from++) {
          for (let m = 0; m <= 8; m++) {
            for (const dolly of [0, 0.5, 1]) {
              state.from = from;
              state.to = (from + 1) % KNOTS.length;
              state.morph = m / 8;
              state.k2 = K2_REST - (K2_REST - K2_CLOSE) * dolly;
              state.scl = 0.9 + rand() * (SCALE_MAX - 0.9);
              state.yaw = rand() * Math.PI * 2;
              state.pitch = rand() * Math.PI * 2;
              state.roll = rand() * Math.PI * 2;
              state.tX = (rand() * 2 - 1) * 0.48;
              state.tY = (rand() * 2 - 1) * 0.32;
              state.scans.length = 0;
              if (rand() < 0.5) state.scans.push({ age: rand() * 0.95 });

              raster(grid, shapes, state, fr, { stars: null, still: true, rand });
              for (const cell of litCells(grid)) {
                checked++;
                const where = JSON.stringify(cell);
                if (cell.left < 0 || cell.top < 0 || cell.left >= w || cell.top >= h) {
                  bad.push(`${where} is off screen`);
                }
                if (overlaps(cell, header)) bad.push(`${where} covers the header`);
                if (overlaps(cell, talk)) bad.push(`${where} covers the prompt`);
                // Inside the fitted circle, give or take the one cell a splat or the scanner's end adds.
                const d = distance(fr.cx, fr.cy, cell);
                if (d > fr.fitR + cw) bad.push(`${where} is ${d.toFixed(1)} px from the centre`);
              }
            }
          }
        }
      }
      expect(bad.slice(0, 5)).toEqual([]);
      expect(checked).toBeGreaterThan(10_000);
    });
  }
});

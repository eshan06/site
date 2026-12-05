// The render engine's invariants (plan section 3) that are not framing: the paint budget,
// no splat while swirling, the build-time still frame, the flash limit, and settling to rest.
import { describe, expect, it } from "vitest";

import { cellHeight, fit, fontSize, K2_CLOSE, type Fit } from "../src/engine/frame.ts";
import { createPainter, paint, type TextTarget } from "../src/engine/paint.ts";
import { CHARS, COLORS } from "../src/engine/palette.ts";
import { createGrid, fadeGlow, raster, rasterStats } from "../src/engine/raster.ts";
import { buildShapes, MAX_NT, MAX_NU, sampleCounts, type Shapes } from "../src/engine/shapes.ts";
import { createStars, resetStars, stepStars } from "../src/engine/stars.ts";
import * as motion from "../src/engine/state.ts";
import { seeded, STILL_COLS, STILL_ROWS, stillFrame } from "../src/engine/still.ts";

/** A canvas stand-in that records every fillText with the colour it was drawn in. */
function recorder(): TextTarget & {
  calls: { color: string; text: string; x: number; y: number }[];
} {
  const calls: { color: string; text: string; x: number; y: number }[] = [];
  return {
    calls,
    font: "",
    fillStyle: "",
    clearRect() {
      calls.length = 0;
    },
    fillText(text, x, y) {
      calls.push({ color: String(this.fillStyle), text, x, y });
    },
  };
}

/** A wide-layout scene at a window size: grid, fit, shapes, state, stars. */
function scene(w: number, h: number, seed: number) {
  const rand = seeded(seed);
  const fs = fontSize(w, h);
  const grid = createGrid(w, h, fs * 0.6, cellHeight(fs));
  const fr: Fit = fit(w, h, { left: 30, top: 26, right: 477, bottom: 150 }, false);
  const { nt, nu } = sampleCounts(fr.fitR);
  const shapes: Shapes = buildShapes(nt, nu, rand);
  const state = motion.createState(nt);
  const stars = createStars();
  resetStars(stars, w, h, rand);
  return { rand, grid, fr, shapes, state, stars };
}

/** Runs `frames` frames at 60 fps with a request and reply every 90 frames, calling `each` after each. */
function run(s: ReturnType<typeof scene>, frames: number, each: () => void): void {
  for (let f = 0; f < frames; f++) {
    if (f % 90 === 0) motion.request(s.state, s.rand);
    if (f % 90 === 50) motion.reply(s.state, s.shapes.knots.length, s.fr.cx, s.fr.cy, s.rand);
    if (f % 90 === 70) motion.tap(s.state, s.fr.cx / 2, s.fr.cy / 2);
    motion.step(s.state, 1 / 60);
    stepStars(s.stars, 1 / 60, s.state.warp, s.rand);
    fadeGlow(s.grid, 1 / 60);
    raster(s.grid, s.shapes, s.state, s.fr, { stars: s.stars, still: false, rand: s.rand });
    each();
  }
}

describe("paint budget", () => {
  it("draws one fillText per colour per row, over only the span that colour uses, at 1920x1080", () => {
    const s = scene(1920, 1080, 1);
    const painter = createPainter(s.grid.cols);
    const ctx = recorder();
    let frames = 0;
    run(s, 240, () => {
      expect(rasterStats.samples).toBeLessThanOrEqual(MAX_NT * MAX_NU);
      const calls = paint(painter, ctx, s.grid, "12px monospace");
      expect(calls).toBe(ctx.calls.length);

      const perRow = new Map<number, Set<string>>();
      const colorsUsed = new Set<string>();
      for (const call of ctx.calls) {
        const row = perRow.get(call.y) ?? new Set<string>();
        expect(row.has(call.color), `two fillText calls in ${call.color} on row ${call.y}`).toBe(
          false,
        );
        row.add(call.color);
        perRow.set(call.y, row);
        colorsUsed.add(call.color);
        // The span starts and ends on a drawn glyph.
        expect(call.text.at(0)).not.toBe(" ");
        expect(call.text.at(-1)).not.toBe(" ");
      }
      expect(calls).toBeLessThanOrEqual(s.grid.rows * colorsUsed.size);
      frames++;
    });
    expect(frames).toBe(240);
  });

  it("paints exactly the lit cells, each in its own colour and glyph", () => {
    const s = scene(1280, 720, 2);
    run(s, 60, () => undefined);
    const ctx = recorder();
    paint(createPainter(s.grid.cols), ctx, s.grid, "12px monospace");
    const painted = new Map<string, string>();
    for (const call of ctx.calls) {
      const col0 = Math.round(call.x / s.grid.cw);
      [...call.text].forEach((glyph, i) => {
        if (glyph !== " ")
          painted.set(`${call.y / s.grid.ch},${col0 + i}`, `${call.color}${glyph}`);
      });
    }
    let lit = 0;
    for (let r = 0; r < s.grid.rows; r++) {
      for (let c = 0; c < s.grid.cols; c++) {
        const i = r * s.grid.cols + c;
        const color = s.grid.cc[i] ?? -1;
        if (color < 0) continue;
        lit++;
        expect(painted.get(`${r},${c}`)).toBe(`${COLORS[color]}${CHARS[s.grid.cch[i] ?? 0]}`);
      }
    }
    expect(painted.size).toBe(lit);
  });

  it("caps the samples per frame however large the window", () => {
    for (const [w, h] of [
      [1920, 1080],
      [3840, 2160],
    ] as const) {
      const s = scene(w, h, 3);
      expect(s.shapes.nt * s.shapes.nu).toBeLessThanOrEqual(MAX_NT * MAX_NU);
    }
  });
});

describe("no splat while swirling", () => {
  it("splats close to the camera at rest, and never mid-swirl", () => {
    const s = scene(1920, 1080, 4);
    s.state.k2 = K2_CLOSE;
    // Only the part of the thickest knot (the first) nearest the camera spreads enough to splat,
    // so turn it through a full circle.
    const turns = Array.from({ length: 16 }, (_, i) => (i / 16) * Math.PI * 2);
    let atRest = 0;
    for (const yaw of turns) {
      s.state.yaw = yaw;
      s.state.to = 0;
      s.state.morph = 1;
      raster(s.grid, s.shapes, s.state, s.fr, { stars: null, still: true, rand: s.rand });
      atRest += rasterStats.splats;
      for (const morph of [0.05, 0.25, 0.5, 0.75, 0.95]) {
        s.state.to = 1;
        s.state.morph = morph;
        raster(s.grid, s.shapes, s.state, s.fr, { stars: null, still: true, rand: s.rand });
        expect(rasterStats.splats, `yaw ${yaw.toFixed(2)}, morph ${morph}`).toBe(0);
      }
    }
    expect(atRest).toBeGreaterThan(10_000);
  });
});

describe("motion", () => {
  it("flashes at most once a second whatever the input rate", () => {
    const s = motion.createState(600);
    let flashes = 0;
    let previous = 0;
    for (let f = 0; f < 600; f++) {
      motion.tap(s, 10, 10);
      if (f % 3 === 0) motion.reply(s, 4, 0, 0, Math.random);
      if (s.flash > previous + 1e-9) flashes++;
      previous = s.flash;
      motion.step(s, 1 / 60);
      previous = s.flash;
    }
    // 600 frames at 60 fps is 10 seconds.
    expect(flashes).toBeLessThanOrEqual(10);
    expect(flashes).toBeGreaterThanOrEqual(9);
  });

  it("settles every reaction for the reduced-motion still frame", () => {
    const s = motion.createState(600);
    motion.request(s, Math.random);
    motion.step(s, 0.5);
    motion.reply(s, 4, 100, 100, Math.random);
    motion.step(s, 0.2);
    motion.settle(s);
    expect([s.spin, s.warp, s.flash, s.dolly, s.dollyS, s.sclV, s.tX, s.tY]).toEqual([
      0, 0, 0, 0, 0, 0, 0, 0,
    ]);
    expect([s.k2, s.scl, s.morph]).toEqual([8, 1, 1]);
    expect(s.pulsesA.length + s.pulsesC.length + s.rings.length + s.scans.length).toBe(0);
    expect(Math.max(...s.amb, ...s.cya)).toBe(0);
  });

  it("shreds into the next knot on a reply", () => {
    const s = motion.createState(600);
    motion.reply(s, 4, 0, 0, Math.random);
    expect([s.from, s.to, s.morph]).toEqual([0, 1, 0]);
    motion.step(s, motion.MORPH_TIME);
    expect(s.morph).toBe(1);
    motion.reply(s, 4, 0, 0, Math.random);
    expect([s.from, s.to, s.morph]).toEqual([1, 2, 0]);
  });

  it("keeps its own beat: a pulse, then the swirl into the next knot, every few seconds", () => {
    const s = motion.createState(600);
    const pulses: number[] = [];
    const swirls: number[] = [];
    let to = s.to;
    for (let f = 0; f < 60 * 20; f++) {
      motion.step(s, 1 / 60);
      const before = s.pulsesA.length;
      motion.beat(s, 4, 100, 100, Math.random);
      if (s.pulsesA.length > before) pulses.push(s.time);
      if (s.to !== to) {
        swirls.push(s.time);
        to = s.to;
      }
    }
    const { BEAT_FIRST, BEAT_EVERY, BEAT_SWIRL } = motion;
    const expected = [BEAT_FIRST, BEAT_FIRST + BEAT_EVERY, BEAT_FIRST + 2 * BEAT_EVERY];
    expect(pulses.length).toBe(expected.length);
    pulses.forEach((at, k) => expect(at).toBeCloseTo(expected[k] ?? NaN, 1));
    expect(swirls.length).toBe(expected.length);
    swirls.forEach((at, k) => expect(at).toBeCloseTo((expected[k] ?? NaN) + BEAT_SWIRL, 1));
  });

  it("holds the beat while the clock is stopped", () => {
    const s = motion.createState(600);
    for (let k = 0; k < 1000; k++) motion.beat(s, 4, 0, 0, Math.random);
    expect(s.pulsesA.length).toBe(0);
    expect(s.to).toBe(0);
  });

  it("keeps the bounce inside the scale the framing allows", () => {
    const s = motion.createState(600);
    let max = 0;
    for (let f = 0; f < 600; f++) {
      if (f % 20 === 0) motion.request(s, Math.random);
      motion.step(s, 1 / 60);
      max = Math.max(max, s.scl);
    }
    expect(max).toBeLessThanOrEqual(1.09);
  });
});

describe("the build-time still frame", () => {
  it("is the same on every build", () => {
    expect(stillFrame()).toBe(stillFrame());
  });

  it("draws the knot in the ramp's glyphs, inside the frame, cropped to the knot", () => {
    const frame = stillFrame();
    const lines = frame.split("\n");
    expect(lines.length).toBeGreaterThan(STILL_ROWS / 2);
    expect(lines.length).toBeLessThanOrEqual(STILL_ROWS);
    expect(Math.max(...lines.map((line) => line.length))).toBeLessThanOrEqual(STILL_COLS);
    expect(lines.at(0)?.trim()).not.toBe("");
    expect(lines.at(-1)?.trim()).not.toBe("");
    expect(lines.some((line) => line.startsWith(line.trimStart()))).toBe(true);
    expect(new Set(frame.replace(/[\s]/g, "")).size).toBeGreaterThan(8);
    for (const glyph of frame.replace(/\s/g, "")) expect(CHARS).toContain(glyph);
    // Plain text a <pre> can hold as is.
    expect(frame).not.toMatch(/[<>&]/);
  });
});

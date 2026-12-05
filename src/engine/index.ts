// The render engine on `/`: a torus knot drawn live in text characters behind the agent view
// (approved prototype 05). This module owns the loop and the DOM; the modules it imports are pure.
//
// The loop runs only while every gate is open: motion allowed (not reduced), not paused,
// the tab visible, and the canvas on screen. Otherwise the last frame stays on the canvas.
import { measureFit, measureLayout, type Layout } from "./layout.ts";
import { createPainter, paint, type Painter } from "./paint.ts";
import { createGrid, fadeGlow, raster, type Grid } from "./raster.ts";
import { buildShapes, sampleCounts, type Shapes } from "./shapes.ts";
import { createStars, resetStars, stepStars } from "./stars.ts";
import * as motion from "./state.ts";

export interface Engine {
  /** A request went out: pulse, scanner, dolly zoom. Ignored while frozen. */
  request(): void;
  /** The reply came back: wave, shockwave, and the knot shreds and re-forms as the next one. */
  reply(): void;
  /** A tap at a screen point: a shockwave from there. Ignored while frozen. */
  tap(x: number, y: number): void;
  /** The pause toggle: freezes the render on its current frame. */
  setPaused(paused: boolean): void;
}

export interface EngineElements {
  readonly bg: HTMLCanvasElement;
  readonly glow: HTMLCanvasElement;
  /** The header and the prompt: the render fits the space they leave free. */
  readonly header: Element;
  readonly talk: Element;
  /** Where the engine writes the render's centre (`--cx`, `--cy-pos`) for the sky gradient. */
  readonly root: HTMLElement;
}

/** Starts the render, or returns undefined when the browser has no 2D canvas. */
export function startEngine(el: EngineElements, paused: boolean): Engine | undefined {
  const ctx = el.bg.getContext("2d");
  const gctx = el.glow.getContext("2d");
  return ctx && gctx ? run(el, ctx, gctx, paused) : undefined;
}

function run(
  el: EngineElements,
  ctx: CanvasRenderingContext2D,
  gctx: CanvasRenderingContext2D,
  paused: boolean,
): Engine {
  const rand = Math.random;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");

  const state = motion.createState(0);
  const stars = createStars();
  let still = reduce.matches;
  let hidden = document.hidden;
  let onScreen = true;
  let raf = 0;
  let last = 0;
  let lay: Layout;
  let shapes: Shapes;
  let grid: Grid;
  let painter: Painter;

  function draw(): void {
    raster(grid, shapes, state, lay.fit, { stars, still, rand });
    paint(painter, ctx, grid, lay.font);
    // The glow: a quarter-resolution copy that CSS blurs and screens over the render.
    gctx.clearRect(0, 0, el.glow.width, el.glow.height);
    gctx.drawImage(el.bg, 0, 0, el.glow.width, el.glow.height);
  }

  function layout(): void {
    lay = measureLayout(el.bg, ctx, el.glow, el.header, el.talk);
    sample();
    grid = createGrid(lay.w, lay.h, lay.cw, lay.ch);
    painter = createPainter(grid.cols);
    resetStars(stars, lay.w, lay.h, rand);
    placeSky();
    // Resizing a canvas clears it, so a frozen render draws its frame again.
    if (!raf) draw();
  }

  /** Samples the knots as densely as the render's size needs. */
  function sample(): void {
    const { nt, nu } = sampleCounts(lay.fit.fitR);
    if (!shapes || shapes.nt !== nt || shapes.nu !== nu) shapes = buildShapes(nt, nu, rand);
    motion.resizeTube(state, nt);
  }

  /** Centres the sky gradient on the render. */
  function placeSky(): void {
    el.root.style.setProperty("--cx", `${lay.fit.cx.toFixed(0)}px`);
    el.root.style.setProperty("--cy-pos", `${lay.fit.cy.toFixed(0)}px`);
  }

  /**
   * The header or the prompt changed size, such as when an answer arrives: fit the render into
   * the new free space, keeping the canvases, the grid, and the stars.
   */
  function refit(): void {
    const next = measureFit(lay.w, lay.h, el.header, el.talk);
    if (next.cx === lay.fit.cx && next.cy === lay.fit.cy && next.fitR === lay.fit.fitR) return;
    lay = { ...lay, fit: next };
    sample();
    placeSky();
    if (!raf) draw();
  }

  function frame(now: number): void {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
    last = now;
    motion.step(state, dt);
    stepStars(stars, dt, state.warp, rand);
    fadeGlow(grid, dt);
    draw();
    raf = requestAnimationFrame(frame);
  }

  const frozen = (): boolean => still || paused;

  /** Starts or stops the loop to match the gates. */
  function sync(): void {
    const live = !frozen() && !hidden && onScreen;
    if (live && !raf) {
      last = 0;
      raf = requestAnimationFrame(frame);
    } else if (!live && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  }

  /** Reduced motion: settle everything and show one still frame. */
  function setStill(value: boolean): void {
    still = value;
    if (still) {
      motion.settle(state);
      grid.gl.fill(0);
      sync();
      draw();
    } else sync();
  }

  addEventListener(
    "pointermove",
    (e) => motion.point(state, e.clientX, e.clientY, lay.fit.cx, lay.fit.cy, lay.fit.fitR),
    { passive: true },
  );
  el.bg.addEventListener("pointerdown", (e) => engine.tap(e.clientX, e.clientY));
  let rq = 0;
  addEventListener("resize", () => {
    cancelAnimationFrame(rq);
    rq = requestAnimationFrame(layout);
  });
  const boxes = new ResizeObserver(() => {
    // A window resize lays everything out again anyway.
    if (innerWidth !== lay.w || innerHeight !== lay.h) return;
    cancelAnimationFrame(rq);
    rq = requestAnimationFrame(refit);
  });
  document.addEventListener("visibilitychange", () => {
    hidden = document.hidden;
    sync();
  });
  new IntersectionObserver((entries) => {
    onScreen = entries.some((entry) => entry.isIntersecting);
    sync();
  }).observe(el.bg);
  reduce.addEventListener("change", (e) => setStill(e.matches));

  const engine: Engine = {
    request() {
      if (frozen()) return;
      motion.request(state, rand);
    },
    reply() {
      if (frozen()) {
        motion.nextKnot(state, shapes.knots.length, false);
        draw();
        return;
      }
      motion.reply(state, shapes.knots.length, lay.fit.cx, lay.fit.cy, rand);
    },
    tap(x, y) {
      if (frozen()) return;
      motion.tap(state, x, y);
    },
    setPaused(value) {
      paused = value;
      sync();
    },
  };

  layout();
  boxes.observe(el.header);
  boxes.observe(el.talk);
  setStill(still);
  return engine;
}

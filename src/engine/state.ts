// The render's moving state and how it steps: spin, warp, dolly zoom, morph between knots,
// pulses, scanner sweeps, shockwave rings, and the beat that sets them off (approved
// prototype 05). Pure: no DOM.
import { K2_CLOSE, K2_REST } from "./frame.ts";
import { BULGE, SCALE_MAX, TAU, WAVES } from "./shapes.ts";

/** A pulse travelling both ways along the knot from `t0` (0 to 1 along the curve). */
export interface Pulse {
  t0: number;
  age: number;
}

/** A shockwave ring centred on a screen point. */
export interface Ring {
  readonly x: number;
  readonly y: number;
  age: number;
}

/** Seconds a pulse, a ring, and a scanner sweep last. */
export const PULSE_LIFE = 1.6;
export const RING_LIFE = 2.2;
export const SCAN_LIFE = 0.95;
/** Seconds a scanner takes to cross the knot, a little shorter than its life. */
export const SCAN_SWEEP = 0.85;
/** Seconds the shred-and-re-form transition takes. */
export const MORPH_TIME = 1.8;
/** The shortest gap between two flashes, in seconds (WCAG 2.3.1: no more than three a second). */
export const FLASH_GAP = 1;
/** The beat, in seconds of running time: the first pulse, the gap between pulses, and the swirl's delay after its pulse. */
export const BEAT_FIRST = 2.8;
export const BEAT_EVERY = 7;
export const BEAT_SWIRL = 0.65;

export interface State {
  /** Seconds the render has run. */
  time: number;
  yaw: number;
  pitch: number;
  roll: number;
  /** Extra spin, warp, and flash after a pulse or swirl; each decays. */
  spin: number;
  warp: number;
  flash: number;
  flashAt: number;
  /** The bounce: a spring on the knot's scale. */
  scl: number;
  sclV: number;
  /** The dolly zoom: its target, its smoothed value, and the camera distance it gives. */
  dolly: number;
  dollyS: number;
  k2: number;
  /** The transition: from one knot to the next, `morph` from 0 to 1. */
  from: number;
  to: number;
  morph: number;
  /** The pointer, as a fraction of the fitted radius, and when it last moved. */
  ptX: number;
  ptY: number;
  lastMove: number;
  /** The tilt the pointer gives the knot. */
  tX: number;
  tY: number;
  /** The key light's direction (x and y; z is fixed). */
  lx: number;
  ly: number;
  /** Per sample along the knot: the bulge, the amber pulse, and the cyan wave. */
  bul: Float32Array;
  amb: Float32Array;
  cya: Float32Array;
  readonly pulsesA: Pulse[];
  readonly pulsesC: Pulse[];
  readonly rings: Ring[];
  readonly scans: { age: number }[];
  /** The beat: when the next pulse goes out, and when the pending swirl comes (Infinity: none). */
  pulseAt: number;
  swirlAt: number;
}

export function createState(nt: number): State {
  const s: State = {
    time: 0,
    yaw: 0.6,
    pitch: 0.42,
    roll: 0.2,
    spin: 0,
    warp: 0,
    flash: 0,
    flashAt: -Infinity,
    scl: 1,
    sclV: 0,
    dolly: 0,
    dollyS: 0,
    k2: K2_REST,
    from: 0,
    to: 0,
    morph: 1,
    ptX: 0,
    ptY: 0,
    lastMove: -99,
    tX: 0,
    tY: 0,
    lx: -0.6,
    ly: 0.7,
    bul: new Float32Array(0),
    amb: new Float32Array(0),
    cya: new Float32Array(0),
    pulsesA: [],
    pulsesC: [],
    rings: [],
    scans: [],
    pulseAt: BEAT_FIRST,
    swirlAt: Infinity,
  };
  resizeTube(s, nt);
  return s;
}

/** Sizes the per-sample arrays for `nt` samples along the knot. */
export function resizeTube(s: State, nt: number): void {
  if (s.bul.length === nt) return;
  s.bul = new Float32Array(nt);
  s.amb = new Float32Array(nt);
  s.cya = new Float32Array(nt);
  bulge(s);
}

/** The bulge: waves that swell the tube radius as they run along the knot. */
export function bulge(s: State): void {
  const nt = s.bul.length;
  for (let i = 0; i < nt; i++)
    s.bul[i] = 1 + BULGE * Math.sin((i / nt) * TAU * WAVES - s.time * 2.4);
}

/** Lights a Gaussian band around the two points `off` either side of `t0`. */
function band(arr: Float32Array, t0: number, off: number, w: number, amp: number): void {
  const nt = arr.length;
  const p1 = (((t0 + off) % 1) + 1) % 1;
  const p2 = (((t0 - off) % 1) + 1) % 1;
  const iw = 1 / w;
  for (let i = 0; i < nt; i++) {
    const tp = i / nt;
    let d1 = Math.abs(tp - p1);
    if (d1 > 0.5) d1 = 1 - d1;
    let d2 = Math.abs(tp - p2);
    if (d2 > 0.5) d2 = 1 - d2;
    const d = (d1 < d2 ? d1 : d2) * iw;
    if (d < 3) {
      const v = amp * Math.exp(-d * d);
      if (v > arr[i]!) arr[i] = v;
    }
  }
}

/** Ages every pulse in `list`, drops the spent ones, and lights the rest into `arr`. */
function pulses(list: Pulse[], arr: Float32Array, dt: number, speed: number, w: number): void {
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i]!;
    p.age += dt;
    if (p.age > PULSE_LIFE) list.splice(i, 1);
    else band(arr, p.t0, p.age * speed, w, 1 - p.age / PULSE_LIFE);
  }
}

function age(list: { age: number }[], dt: number, life: number): void {
  for (let i = list.length - 1; i >= 0; i--) {
    const item = list[i]!;
    item.age += dt;
    if (item.age > life) list.splice(i, 1);
  }
}

/** Advances the state by `dt` seconds: idle motion, the pointer light, and every reaction. */
export function step(s: State, dt: number): void {
  s.time += dt;
  s.spin *= Math.exp(-dt * 1.2);
  s.warp *= Math.exp(-dt * 1.0);
  s.flash *= Math.exp(-dt * 2.6);
  s.dolly *= Math.exp(-dt * 1.5);
  s.dollyS += (s.dolly - s.dollyS) * Math.min(1, dt * 5);
  s.k2 = K2_REST - (K2_REST - K2_CLOSE) * s.dollyS;
  s.sclV += (-(s.scl - 1) * 70 - s.sclV * 8) * dt;
  s.scl = Math.min(SCALE_MAX, Math.max(0.9, s.scl + s.sclV * dt));
  s.yaw += dt * (0.3 + s.spin * 2.6);
  s.roll += dt * (0.09 + s.spin * 0.7);
  s.pitch = 0.42 + 0.22 * Math.sin(s.time * 0.17);

  // The key light follows the pointer while it moves, and drifts on its own otherwise.
  const live = s.time - s.lastMove < 4;
  const gx = live ? s.ptX : Math.cos(s.time * 0.35) * 0.9;
  const gy = live ? -s.ptY : 0.55 + 0.35 * Math.sin(s.time * 0.23);
  const k = Math.min(1, dt * 3);
  s.lx += (gx - s.lx) * k;
  s.ly += (gy - s.ly) * k;
  const kt = Math.min(1, dt * 2);
  s.tX += ((live ? s.ptX : 0) * 0.3 - s.tX) * kt;
  s.tY += ((live ? s.ptY : 0) * 0.2 - s.tY) * kt;

  if (s.morph < 1) s.morph = Math.min(1, s.morph + dt / MORPH_TIME);
  bulge(s);
  s.amb.fill(0);
  s.cya.fill(0);
  pulses(s.pulsesA, s.amb, dt, 0.45, 0.035);
  pulses(s.pulsesC, s.cya, dt, 0.6, 0.06);
  age(s.rings, dt, RING_LIFE);
  age(s.scans, dt, SCAN_LIFE);
}

/** Settles everything to rest: the one still frame reduced motion shows. */
export function settle(s: State): void {
  s.spin = 0;
  s.warp = 0;
  s.flash = 0;
  s.dolly = 0;
  s.dollyS = 0;
  s.k2 = K2_REST;
  s.scl = 1;
  s.sclV = 0;
  s.morph = 1;
  s.tX = 0;
  s.tY = 0;
  s.pulsesA.length = 0;
  s.pulsesC.length = 0;
  s.rings.length = 0;
  s.scans.length = 0;
  s.amb.fill(0);
  s.cya.fill(0);
}

/** Lifts the flash to `v`, at most once every `FLASH_GAP` seconds whatever the input rate. */
function flashTo(s: State, v: number): void {
  if (s.time - s.flashAt < FLASH_GAP) return;
  s.flashAt = s.time;
  if (v > s.flash) s.flash = v;
}

/** A request goes out: an amber pulse, a scanner sweep, a spin, the dolly zoom, a bounce. */
export function request(s: State, rand: () => number): void {
  s.pulsesA.push({ t0: rand(), age: 0 });
  s.scans.length = 0;
  s.scans.push({ age: 0 });
  s.spin = 1;
  s.warp = 1;
  s.dolly = 1;
  s.sclV += 0.9;
}

/** Moves on to the next knot, shredding the current one and re-forming it as the next. */
function nextKnot(s: State, knots: number): void {
  s.from = s.to;
  s.to = (s.to + 1) % knots;
  s.morph = 0;
}

/** The reply comes back: a cyan wave from the request's pulse, a shockwave at the centre, the next knot. */
export function reply(s: State, knots: number, cx: number, cy: number, rand: () => number): void {
  nextKnot(s, knots);
  flashTo(s, 0.35);
  s.spin += 0.5;
  const lastPulse = s.pulsesA.at(-1);
  s.pulsesC.push({ t0: lastPulse ? lastPulse.t0 : rand(), age: 0 });
  s.rings.push({ age: 0, x: cx, y: cy });
}

/**
 * The render's own beat, run after each `step`: every `BEAT_EVERY` seconds a request goes out,
 * and `BEAT_SWIRL` seconds later its reply swirls the knot into the next one, centred at `cx`, `cy`.
 * It counts the state's running time, so it waits while the render is frozen.
 */
export function beat(s: State, knots: number, cx: number, cy: number, rand: () => number): void {
  if (s.time >= s.swirlAt) {
    s.swirlAt = Infinity;
    reply(s, knots, cx, cy, rand);
  }
  if (s.time >= s.pulseAt) {
    s.pulseAt = s.time + BEAT_EVERY;
    s.swirlAt = s.time + BEAT_SWIRL;
    request(s, rand);
  }
}

/** A tap on the render: a shockwave from that point and a little spin. */
export function tap(s: State, x: number, y: number): void {
  s.rings.push({ age: 0, x, y });
  s.spin += 0.35;
  flashTo(s, 0.15);
}

/** Records the pointer, as a fraction of the fitted radius from the render's centre. */
export function point(s: State, x: number, y: number, cx: number, cy: number, fitR: number): void {
  s.ptX = Math.max(-1.6, Math.min(1.6, (x - cx) / fitR));
  s.ptY = Math.max(-1.6, Math.min(1.6, (y - cy) / fitR));
  s.lastMove = s.time;
}

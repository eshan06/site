// Torus knots with a tube around them, sampled for the render (approved prototype 05).
// Pure: no DOM, so the framing tests run in Node.

export const TAU = Math.PI * 2;

/** The travelling bulge: how much the tube radius swells, and how many waves run along it. */
export const BULGE = 0.16;
export const WAVES = 5;
/** The largest the request bounce scales the knot. */
export const SCALE_MAX = 1.09;
/** How far the transition swirl puffs samples out from the tube. */
export const PUFF = 0.22;
/** The largest angle, in radians, a sample turns through mid-swirl. */
export const SWIRL = 2.1;
/** Swirl bands: each tube sample turns with one of these, so the knot shreds into strands. */
export const NB = 16;

/** One torus knot: `p` turns around the axis, `q` through the hole, radii `R` and `r`, tube radius `a`. */
type KnotDef = readonly [p: number, q: number, R: number, r: number, a: number];

/** The knots the render cycles through. */
export const KNOTS: readonly KnotDef[] = [
  [2, 3, 2, 1, 0.46],
  [3, 4, 2.1, 0.85, 0.3],
  [2, 5, 2, 0.95, 0.34],
  [3, 5, 2, 0.95, 0.28],
];

/** A sampled knot: centre line, parallel-transport normal and binormal (xyz triples), tube radius. */
export interface Knot {
  readonly c: Float32Array;
  readonly n: Float32Array;
  readonly b: Float32Array;
  readonly a: number;
}

export interface Shapes {
  /** Samples along the knot. */
  readonly nt: number;
  /** Samples around the tube, with their cosines and sines. */
  readonly nu: number;
  readonly cu: Float32Array;
  readonly su: Float32Array;
  readonly knots: readonly Knot[];
  /** The swirl band of every tube sample. */
  readonly kb: Uint8Array;
  /** The radius of one sphere that holds everything any knot can show. */
  readonly rm: number;
}

/** The most samples the render takes in one frame, at the densest setting. */
export const MAX_NT = 1500;
export const MAX_NU = 64;

/** Sample density follows the on-screen radius, so the surface stays solid at any size. */
export function sampleCounts(fitR: number): { nt: number; nu: number } {
  return {
    nt: Math.max(560, Math.min(MAX_NT, Math.round(fitR * 3.2))),
    nu: Math.max(28, Math.min(MAX_NU, Math.round(fitR * 0.13))),
  };
}

/** Samples every knot at `nt` x `nu` and finds the one bounding sphere the framing uses. */
export function buildShapes(nt: number, nu: number, rand: () => number): Shapes {
  const cu = new Float32Array(nu);
  const su = new Float32Array(nu);
  for (let j = 0; j < nu; j++) {
    cu[j] = Math.cos((j / nu) * TAU);
    su[j] = Math.sin((j / nu) * TAU);
  }
  const kb = new Uint8Array(nt * nu);
  for (let i = 0; i < kb.length; i++) kb[i] = (rand() * NB) | 0;

  let maxR = 0;
  const knots = KNOTS.map(([p, q, R, r, a]): Knot => {
    const c = new Float32Array(nt * 3);
    const n = new Float32Array(nt * 3);
    const b = new Float32Array(nt * 3);
    for (let i = 0; i < nt; i++) {
      const t = (i / nt) * TAU;
      const rr = R + r * Math.cos(q * t);
      const x = rr * Math.cos(p * t);
      const y = rr * Math.sin(p * t);
      const z = r * Math.sin(q * t);
      c[i * 3] = x;
      c[i * 3 + 1] = y;
      c[i * 3 + 2] = z;
      maxR = Math.max(maxR, Math.hypot(x, y, z) + a * (1 + BULGE) + PUFF);
    }
    // A parallel-transport frame along the curve, so the tube never twists.
    let nx = 0;
    let ny = 0;
    let nz = 0;
    for (let i = 0; i < nt; i++) {
      const i1 = ((i + 1) % nt) * 3;
      const i0 = ((i - 1 + nt) % nt) * 3;
      let tx = c[i1]! - c[i0]!;
      let ty = c[i1 + 1]! - c[i0 + 1]!;
      let tz = c[i1 + 2]! - c[i0 + 2]!;
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;
      if (i === 0) {
        nx = ty;
        ny = -tx;
        nz = 0;
        if (Math.hypot(nx, ny) < 1e-3) {
          nx = 0;
          ny = tz;
          nz = -ty;
        }
      } else {
        const d = nx * tx + ny * ty + nz * tz;
        nx -= d * tx;
        ny -= d * ty;
        nz -= d * tz;
      }
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl;
      ny /= nl;
      nz /= nl;
      n[i * 3] = nx;
      n[i * 3 + 1] = ny;
      n[i * 3 + 2] = nz;
      b[i * 3] = ty * nz - tz * ny;
      b[i * 3 + 1] = tz * nx - tx * nz;
      b[i * 3 + 2] = tx * ny - ty * nx;
    }
    return { c, n, b, a };
  });

  // Everything the knot can show (any knot, mid-transition, bulge, puff, and the bounce's scale)
  // stays inside this sphere; the swirl is a rotation about the centre, so it never leaves it.
  return { nt, nu, cu, su, knots, kb, rm: maxR * SCALE_MAX };
}

// The starfield: stars fly out of the knot towards the viewer and streak at warp
// (approved prototype 05). Pure: no DOM.

export const STARS_MAX = 280;

export interface Stars {
  /** Positions: x and y across the view, z the distance (smaller is nearer). */
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  /** Stars in use, fewer on small windows. */
  n: number;
  /** The projection scale, from the window size. */
  fs: number;
}

export function createStars(): Stars {
  return {
    x: new Float32Array(STARS_MAX),
    y: new Float32Array(STARS_MAX),
    z: new Float32Array(STARS_MAX),
    n: 0,
    fs: 1,
  };
}

/** Places star `i` anywhere in depth, or far away when it respawns. */
export function spawnStar(s: Stars, i: number, far: boolean, rand: () => number): void {
  s.x[i] = (rand() * 2 - 1) * 1.4;
  s.y[i] = (rand() * 2 - 1) * 1.4;
  s.z[i] = far ? 1.5 + rand() * 0.4 : 0.2 + rand() * 1.7;
}

/** Fills the field for a window size. */
export function resetStars(s: Stars, w: number, h: number, rand: () => number): void {
  s.n = w * h > 6e5 ? STARS_MAX : 160;
  s.fs = Math.max(w, h) * 0.5;
  for (let i = 0; i < s.n; i++) spawnStar(s, i, false, rand);
}

/** How fast the stars come towards the viewer: a drift, and fast at warp. */
export function starSpeed(warp: number): number {
  return 0.06 + warp * 1.5;
}

/** Moves every star nearer; one that passes the viewer respawns far away. */
export function stepStars(s: Stars, dt: number, warp: number, rand: () => number): void {
  const v = starSpeed(warp) * dt;
  for (let i = 0; i < s.n; i++) {
    const z = s.z[i]! - v;
    s.z[i] = z;
    if (z < 0.12) spawnStar(s, i, true, rand);
  }
}

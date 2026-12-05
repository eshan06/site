// The raster: projects and lights the knot, the scanner, the shockwaves, the trails and the stars
// into a grid of cells, one glyph and one colour each (approved prototype 05).
// Pure: no DOM, so it runs in Node for the tests and for the build-time still frame.
import { lens, type Fit } from "./frame.ts";
import {
  C_AMBER,
  C_BLUE,
  C_CYAN,
  C_STAR,
  C_VIOLET,
  CH_BS,
  CH_COLON,
  CH_DOT,
  CH_H,
  CH_PERIOD,
  CH_PLUS,
  CH_SL,
  CH_V,
  LEVELS,
} from "./palette.ts";
import { NB, PUFF, SWIRL, TAU, type Shapes } from "./shapes.ts";
import { spawnStar, starSpeed, type Stars } from "./stars.ts";
import { RING_LIFE, SCAN_LIFE, SCAN_SWEEP, type State } from "./state.ts";

/** The cell grid over the window, and what each cell holds after a raster. */
export interface Grid {
  readonly w: number;
  readonly h: number;
  /** One cell's width and height in CSS pixels. */
  readonly cw: number;
  readonly ch: number;
  readonly cols: number;
  readonly rows: number;
  /** Per cell: depth (1 / distance, 0 for empty), colour index (-1 for empty), glyph index, glow. */
  readonly zb: Float32Array;
  readonly cc: Int8Array;
  readonly cch: Uint8Array;
  readonly gl: Float32Array;
}

export function createGrid(w: number, h: number, cw: number, ch: number): Grid {
  const cols = Math.ceil(w / cw);
  const rows = Math.ceil(h / ch);
  const n = cols * rows;
  return {
    w,
    h,
    cw,
    ch,
    cols,
    rows,
    zb: new Float32Array(n),
    cc: new Int8Array(n),
    cch: new Uint8Array(n),
    gl: new Float32Array(n),
  };
}

/** Fades the glow the trails are drawn from. */
export function fadeGlow(g: Grid, dt: number): void {
  const dec = Math.exp(-dt * 9);
  const gl = g.gl;
  for (let i = 0, n = gl.length; i < n; i++) gl[i] = gl[i]! * dec;
}

/** What to draw besides the knot. */
export interface RasterOptions {
  /** Stars to draw, or none (the build-time still frame and the framing tests leave them out). */
  readonly stars: Stars | null;
  /** True for the one still frame of reduced motion: no trails, and stars do not respawn. */
  readonly still: boolean;
  readonly rand: () => number;
}

/** Marks an empty cell at a screen point; the knot always wins a cell it already holds. */
function put(g: Grid, px: number, py: number, ci: number, chI: number): void {
  if (px < 0 || py < 0) return;
  const c = (px / g.cw) | 0;
  const r = (py / g.ch) | 0;
  if (c >= g.cols || r >= g.rows) return;
  const idx = r * g.cols + c;
  if (g.cc[idx]! >= 0) return;
  g.cc[idx] = ci;
  g.cch[idx] = chI;
}

const ease = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** What the last raster did: the knot samples it took, and how many of them also filled the cell to their right. */
export const rasterStats = { samples: 0, splats: 0 };

const swC = new Float32Array(NB);
const swS = new Float32Array(NB);

/**
 * Rasters one frame into `g`. The lens is recomputed from the state's camera distance every
 * frame, so the bounding sphere always fills exactly `fr.fitR`. Updates `rasterStats`.
 */
export function raster(g: Grid, sh: Shapes, s: State, fr: Fit, opts: RasterOptions): void {
  const { zb, cc, cch, gl, cols, rows, cw, ch } = g;
  const { cx, cy, fitR } = fr;
  const { nt, nu, cu, su, kb, rm } = sh;
  const K2 = s.k2;
  const K1 = lens(fitR, K2, rm);
  zb.fill(0);
  cc.fill(-1);

  // The key light follows the pointer; the violet fill light sits behind and opposite.
  let Lx = s.lx;
  let Ly = s.ly;
  let Lz = -1.1;
  const ll = Math.hypot(Lx, Ly, Lz);
  Lx /= ll;
  Ly /= ll;
  Lz /= ll;
  let Hx = Lx;
  let Hy = Ly;
  let Hz = Lz - 1;
  const hl = Math.hypot(Hx, Hy, Hz);
  Hx /= hl;
  Hy /= hl;
  Hz /= hl;
  let Fx = -Lx * 0.8;
  let Fy = -Ly * 0.5 - 0.35;
  let Fz = 0.75;
  const fl = Math.hypot(Fx, Fy, Fz);
  Fx /= fl;
  Fy /= fl;
  Fz /= fl;

  const ya = s.yaw + s.tX;
  const pa = s.pitch + s.tY;
  const c1 = Math.cos(ya);
  const s1 = Math.sin(ya);
  const c2 = Math.cos(pa);
  const s2 = Math.sin(pa);
  const c3 = Math.cos(s.roll);
  const s3 = Math.sin(s.roll);
  const m0 = c1 * c3 + s1 * s2 * s3;
  const m1 = -c1 * s3 + s1 * s2 * c3;
  const m2 = s1 * c2;
  const m3 = c2 * s3;
  const m4 = c2 * c3;
  const m5 = -s2;
  const m6 = -s1 * c3 + c1 * s2 * s3;
  const m7 = s1 * s3 + c1 * s2 * c3;
  const m8 = c1 * c2;

  const e = ease(s.morph);
  const S0 = sh.knots[s.from]!;
  const S1 = sh.knots[s.to]!;
  const C0 = S0.c;
  const C1 = S1.c;
  const N0 = S0.n;
  const N1 = S1.n;
  const B0 = S0.b;
  const B1 = S1.b;
  const scl = s.scl;
  const a0 = (S0.a + (S1.a - S0.a) * e) * scl;
  const thr = cw * 0.85;
  const twoRm = 2 * rm;
  const BUL = s.bul;
  const AMB = s.amb;
  const CYA = s.cya;
  const flash = s.flash;

  // The transition swirl: each sample turns about the knot's own axis by its band's angle, then returns.
  const sw = s.morph < 1 ? Math.sin(Math.PI * s.morph) : 0;
  const swirling = sw > 0.002;
  const ax = m2;
  const ay = m5;
  const az = m8;
  if (swirling) {
    for (let k = 0; k < NB; k++) {
      const ang = sw * SWIRL * ((k / (NB - 1)) * 2 - 1);
      swC[k] = Math.cos(ang);
      swS[k] = Math.sin(ang);
    }
  }
  const puff = (PUFF * sw * scl) / (NB - 1);

  // The scanner beam: a horizontal plane sweeping down through the knot.
  const scan = s.scans[0];
  const scanY = scan ? rm * (1 - 2 * Math.min(1, scan.age / SCAN_SWEEP)) : 0;
  const scanW = 0.13 * rm;
  let splats = 0;

  for (let i = 0, k = 0; i < nt; i++, k += 3) {
    const x = (C0[k]! + (C1[k]! - C0[k]!) * e) * scl;
    const y = (C0[k + 1]! + (C1[k + 1]! - C0[k + 1]!) * e) * scl;
    const z = (C0[k + 2]! + (C1[k + 2]! - C0[k + 2]!) * e) * scl;
    const X = m0 * x + m1 * y + m2 * z;
    const Y = m3 * x + m4 * y + m5 * z;
    const Z = m6 * x + m7 * y + m8 * z;
    const nx = N0[k]! + (N1[k]! - N0[k]!) * e;
    const ny = N0[k + 1]! + (N1[k + 1]! - N0[k + 1]!) * e;
    const nz = N0[k + 2]! + (N1[k + 2]! - N0[k + 2]!) * e;
    const bx = B0[k]! + (B1[k]! - B0[k]!) * e;
    const by = B0[k + 1]! + (B1[k + 1]! - B0[k + 1]!) * e;
    const bz = B0[k + 2]! + (B1[k + 2]! - B0[k + 2]!) * e;
    const NX = m0 * nx + m1 * ny + m2 * nz;
    const NY = m3 * nx + m4 * ny + m5 * nz;
    const NZ = m6 * nx + m7 * ny + m8 * nz;
    const BX = m0 * bx + m1 * by + m2 * bz;
    const BY = m3 * bx + m4 * by + m5 * bz;
    const BZ = m6 * bx + m7 * by + m8 * bz;
    const at = a0 * BUL[i]!;
    const am = AMB[i]!;
    const cy2 = CYA[i]!;
    const fam = am > 0.2 ? C_AMBER : cy2 > 0.2 ? C_CYAN : C_BLUE;
    const boost = am * 0.6 + cy2 * 0.5 + flash;
    // Near the camera the samples spread apart, so each also fills the cell to its right;
    // never mid-swirl, or the swirl reads as a smeared pill.
    const splat = !swirling && (K1 / (Z + K2)) * at * (TAU / nu) > thr;
    for (let j = 0, si = i * nu; j < nu; j++, si++) {
      let dx = cu[j]! * NX + su[j]! * BX;
      let dy = cu[j]! * NY + su[j]! * BY;
      let dz = cu[j]! * NZ + su[j]! * BZ;
      const il = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
      dx *= il;
      dy *= il;
      dz *= il;
      let px: number;
      let py: number;
      let pz: number;
      if (swirling) {
        const band = kb[si]!;
        const rad = at + puff * band;
        const cs = swC[band]!;
        const sn = swS[band]!;
        px = X + rad * dx;
        py = Y + rad * dy;
        pz = Z + rad * dz;
        // Rodrigues rotation of the point and its normal about the knot's axis: it keeps |p|,
        // so the framing holds mid-swirl.
        let d = ax * px + ay * py + az * pz;
        let qx = ay * pz - az * py;
        let qy = az * px - ax * pz;
        let qz = ax * py - ay * px;
        px = px * cs + qx * sn + ax * d * (1 - cs);
        py = py * cs + qy * sn + ay * d * (1 - cs);
        pz = pz * cs + qz * sn + az * d * (1 - cs);
        d = ax * dx + ay * dy + az * dz;
        qx = ay * dz - az * dy;
        qy = az * dx - ax * dz;
        qz = ax * dy - ay * dx;
        dx = dx * cs + qx * sn + ax * d * (1 - cs);
        dy = dy * cs + qy * sn + ay * d * (1 - cs);
        dz = dz * cs + qz * sn + az * d * (1 - cs);
      } else {
        px = X + at * dx;
        py = Y + at * dy;
        pz = Z + at * dz;
      }
      const ooz = 1 / (pz + K2);
      const sx = cx + K1 * ooz * px;
      const sy = cy - K1 * ooz * py;
      if (sx < 0 || sy < 0) continue;
      const col = (sx / cw) | 0;
      const row = (sy / ch) | 0;
      if (col >= cols || row >= rows) continue;
      const idx = row * cols + col;
      const two = splat && col + 1 < cols;
      if (two) splats++;
      if (ooz <= zb[idx]! && !(two && ooz > zb[idx + 1]!)) continue;
      const kd = dx * Lx + dy * Ly + dz * Lz;
      const key = kd > 0 ? kd : 0;
      const fd = dx * Fx + dy * Fy + dz * Fz;
      const fill = fd > 0 ? fd : 0;
      let sp = dx * Hx + dy * Hy + dz * Hz;
      sp = sp > 0 ? sp : 0;
      sp *= sp;
      sp *= sp;
      sp *= sp;
      sp *= sp;
      sp *= sp;
      const rv = 1 - (dz < 0 ? -dz : dz);
      const rim = rv * rv * rv;
      const fog = 1 - ((pz + rm) / twoRm) * 0.62;
      let f2 = fam;
      let bb = boost;
      if (scan) {
        const d = py - scanY;
        if (d < scanW && d > -scanW) {
          f2 = C_CYAN;
          bb += 0.95 * (1 - (d < 0 ? -d : d) / scanW);
        }
      }
      if (f2 === C_BLUE && fill > 0.3 && fill > key * 1.05) f2 = C_VIOLET;
      const b = (0.14 + 0.72 * key + 0.3 * fill + 0.34 * rim) * fog + 0.95 * sp + bb;
      const lev = b >= 0.999 ? LEVELS - 1 : b <= 0 ? 0 : (b * LEVELS) | 0;
      const ci = f2 + lev;
      // Outline glyphs: on the silhouette, draw the edge's direction instead of a shade.
      let gch = lev;
      if (rv > 0.8 && lev > 2) {
        const ex = dx < 0 ? -dx : dx;
        const ey = dy < 0 ? -dy : dy;
        gch = ex > 2.414 * ey ? CH_V : ey > 2.414 * ex ? CH_H : dx * dy > 0 ? CH_BS : CH_SL;
      }
      if (ooz > zb[idx]!) {
        zb[idx] = ooz;
        cc[idx] = ci;
        cch[idx] = gch;
        if (b > gl[idx]!) gl[idx] = b;
      }
      if (two && ooz > zb[idx + 1]!) {
        zb[idx + 1] = ooz;
        cc[idx + 1] = ci;
        cch[idx + 1] = gch;
        if (b > gl[idx + 1]!) gl[idx + 1] = b;
      }
    }
  }

  // The scanner's plane, drawn across the empty space inside the frame.
  if (scan) {
    const yS = cy - (K1 / K2) * scanY;
    const half = fitR * Math.sqrt(Math.max(0, 1 - (scanY / rm) * (scanY / rm)));
    const lv = 3 + (((1 - scan.age / SCAN_LIFE) * 4) | 0);
    for (let x = cx - half; x <= cx + half; x += cw) put(g, x, yS, C_CYAN + lv, CH_H);
    put(g, cx - half - cw, yS, C_CYAN + 9, CH_PLUS);
    put(g, cx + half + cw, yS, C_CYAN + 9, CH_PLUS);
  }

  // Shockwaves.
  const rs = Math.max(g.w, g.h) * 0.55;
  for (const R of s.rings) {
    const r = R.age * rs;
    const fade = 1 - R.age / RING_LIFE;
    if (fade <= 0 || r < 4) continue;
    const lv = Math.max(2, Math.min(10, (fade * 11) | 0));
    const steps = Math.max(32, Math.min(1400, ((TAU * r) / (cw * 0.8)) | 0));
    for (let st = 0; st < steps; st++) {
      const th = (st / steps) * TAU;
      const co = Math.cos(th);
      const si = Math.sin(th);
      put(g, R.x + co * r, R.y + si * r, C_CYAN + lv, st % 4 === 0 ? CH_PLUS : CH_DOT);
      if (st % 2 === 0)
        put(g, R.x + co * r * 0.92, R.y + si * r * 0.92, C_CYAN + Math.max(1, lv - 4), CH_PERIOD);
    }
  }

  // Phosphor trails where the knot just was.
  if (!opts.still) {
    for (let i = 0, n = cc.length; i < n; i++) {
      if (cc[i]! >= 0) continue;
      const gv = gl[i]!;
      if (gv > 0.16) {
        cc[i] = C_STAR + (gv > 0.45 ? 2 : 1);
        cch[i] = gv > 0.45 ? CH_COLON : CH_PERIOD;
      }
    }
  }

  // Stars fly out of the knot; at warp they streak.
  const st = opts.stars;
  if (st) {
    const vz = starSpeed(s.warp);
    const streak = s.warp > 0.3;
    for (let i = 0; i < st.n; i++) {
      const z = st.z[i]!;
      const f = st.fs / z;
      const sx = cx + st.x[i]! * f;
      const sy = cy + st.y[i]! * f;
      if (sx < 0 || sy < 0 || sx >= g.w || sy >= g.h) {
        if (!opts.still) spawnStar(st, i, true, opts.rand);
        continue;
      }
      put(
        g,
        sx,
        sy,
        C_STAR + (z < 0.45 ? 3 : z < 0.9 ? 2 : 1),
        z < 0.45 ? CH_PLUS : z < 0.9 ? CH_DOT : CH_PERIOD,
      );
      if (!streak || z > 1.05) continue;
      const f2 = st.fs / (z + vz * 0.06);
      const ex = cx + st.x[i]! * f2;
      const ey = cy + st.y[i]! * f2;
      const n = Math.min(7, Math.max(Math.abs(sx - ex) / cw, Math.abs(sy - ey) / ch) | 0);
      if (n < 1) continue;
      const deg = ((Math.atan2(sy - ey, sx - ex) * 180) / Math.PI + 360) % 180;
      const chS =
        deg < 22.5 || deg >= 157.5 ? CH_H : deg < 67.5 ? CH_BS : deg < 112.5 ? CH_V : CH_SL;
      for (let k = 1; k <= n; k++) {
        put(
          g,
          sx + ((ex - sx) * k) / (n + 1),
          sy + ((ey - sy) * k) / (n + 1),
          C_STAR + (k <= n / 2 ? 2 : 1),
          chS,
        );
      }
    }
  }

  rasterStats.samples = nt * nu;
  rasterStats.splats = splats;
}

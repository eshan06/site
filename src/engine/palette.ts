// Colours and glyphs of the render (approved prototype 05).
// Pure: no DOM, so the raster and its tests run in Node.

/** Builds `n` evenly spaced colours along hex stops, as `rgb(r,g,b)` strings. */
export function ramp(stops: readonly string[], n: number): string[] {
  const rgb = stops.map((hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)));
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const f = (i / (n - 1)) * (rgb.length - 1);
    const k = Math.min(rgb.length - 2, Math.floor(f));
    const t = f - k;
    const a = rgb[k] ?? [];
    const b = rgb[k + 1] ?? [];
    out.push(`rgb(${a.map((v, c) => Math.round(v + ((b[c] ?? v) - v) * t)).join(",")})`);
  }
  return out;
}

/** Shades per light ramp: a cell's brightness picks one of these levels. */
export const LEVELS = 12;

/** Every colour the render paints, indexed by the `C_*` offsets plus a shade level. */
export const COLORS: readonly string[] = [
  ...ramp(["#26388c", "#2f52bf", "#5390f3", "#a6d6ff", "#f6fbff"], LEVELS), // knot, blue (key light)
  ...ramp(["#4a2a0c", "#a8621a", "#ffb357", "#fff3dc"], LEVELS), // request pulse, amber
  ...ramp(["#0a3c4a", "#1897b0", "#63e6ff", "#f0feff"], LEVELS), // reply wave and scanner, cyan
  ...ramp(["#2a2475", "#5440b8", "#9a7ff2", "#e6dcff"], LEVELS), // fill light, violet
  "#25317a",
  "#3a4b9c",
  "#5a72c8",
  "#a7b8ff", // stars and trails
];

export const C_BLUE = 0;
export const C_AMBER = 12;
export const C_CYAN = 24;
export const C_VIOLET = 36;
export const C_STAR = 48;

/** The glyphs: the first twelve are the shade ramp, then dot, plus, and the four edge strokes. */
export const CHARS = ".,-~:;=!*#$@·+-|/\\";
export const CH_PERIOD = 0;
export const CH_COLON = 4;
export const CH_DOT = 12;
export const CH_PLUS = 13;
export const CH_H = 14;
export const CH_V = 15;
export const CH_SL = 16;
export const CH_BS = 17;

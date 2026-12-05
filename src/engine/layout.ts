// Reads the page for the framing: the window, the header and prompt boxes, the layout mode,
// and the glyph size the canvas measures. The only engine module besides index.ts that touches the DOM.
import { cellHeight, fit, FONT_FAMILY, fontSize, STACKED_QUERY, type Fit } from "./frame.ts";

/** The most device pixels per CSS pixel the render draws at. */
export const MAX_DPR = 2;

export interface Layout {
  readonly w: number;
  readonly h: number;
  readonly font: string;
  readonly cw: number;
  readonly ch: number;
  readonly fit: Fit;
}

/**
 * Sizes both canvases for the window (the glow at a quarter of the CSS size) and measures
 * where the render goes: the space the header and the prompt leave free.
 */
export function measureLayout(
  bg: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  glow: HTMLCanvasElement,
  header: Element,
  talk: Element,
): Layout {
  const w = innerWidth;
  const h = innerHeight;
  const dpr = Math.min(devicePixelRatio || 1, MAX_DPR);
  bg.width = Math.round(w * dpr);
  bg.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  glow.width = Math.max(1, Math.ceil(w / 4));
  glow.height = Math.max(1, Math.ceil(h / 4));

  const fs = fontSize(w, h);
  const font = `${fs}px ${FONT_FAMILY}`;
  ctx.font = font;
  ctx.textBaseline = "top";
  const cw = ctx.measureText("M").width;
  return { w, h, font, cw, ch: cellHeight(fs), fit: measureFit(w, h, header, talk) };
}

/** Where the render goes in a window of `w` by `h`: the space the header and the prompt leave free. */
export function measureFit(w: number, h: number, header: Element, talk: Element): Fit {
  return fit(
    w,
    h,
    header.getBoundingClientRect(),
    talk.getBoundingClientRect(),
    matchMedia(STACKED_QUERY).matches,
  );
}

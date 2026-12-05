// `npm run icons`: renders the PNG fallbacks in `public/` from `public/favicon.svg`, the one
// source of the site icon. Run it after changing the SVG and commit the PNGs it writes.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import sharp from "sharp";

import { ICONS } from "../src/lib/icons.ts";

const PUBLIC = new URL("../public/", import.meta.url);

const svg = await readFile(new URL("favicon.svg", PUBLIC), "utf8");

for (const icon of ICONS) {
  if (icon.type !== "image/png") continue;
  // Apple masks its own corners, so the touch icon is full bleed: square corners, no transparency.
  const source = icon.rel === "apple-touch-icon" ? svg.replace(/ rx="[\d.]+"/, "") : svg;
  const out = fileURLToPath(new URL(icon.href.slice(1), PUBLIC));
  await sharp(Buffer.from(source), { density: (72 * icon.size) / 32 })
    .resize(icon.size, icon.size)
    .png({ compressionLevel: 9 })
    .toFile(out);
  console.log(`wrote ${out}`);
}

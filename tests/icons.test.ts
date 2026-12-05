import { readFile } from "node:fs/promises";

import { describe, expect, it } from "vitest";

import { ICONS, iconSizes } from "../src/lib/icons.ts";

const PUBLIC = new URL("../public/", import.meta.url);

/** A PNG's width and height, from its IHDR chunk. */
function pngSize(bytes: Buffer): [number, number] {
  expect(bytes.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  expect(bytes.subarray(12, 16).toString("latin1")).toBe("IHDR");
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

describe("site icons", () => {
  it("lists the SVG first, then a 32 px PNG and the 180 px apple-touch-icon", () => {
    expect(ICONS.map((icon) => [icon.rel, icon.href, iconSizes(icon)])).toEqual([
      ["icon", "/favicon.svg", "any"],
      ["icon", "/favicon-32.png", "32x32"],
      ["apple-touch-icon", "/apple-touch-icon.png", "180x180"],
    ]);
  });

  it("ships every icon file at its size", async () => {
    for (const icon of ICONS) {
      const bytes = await readFile(new URL(icon.href.slice(1), PUBLIC));
      if (icon.type === "image/png") {
        expect(pngSize(bytes), icon.href).toEqual([icon.size, icon.size]);
      } else {
        expect(bytes.toString("utf8")).toContain(`viewBox="0 0 ${icon.size} ${icon.size}"`);
      }
      // Each icon is fetched on every first visit, so it stays small.
      expect(bytes.length, icon.href).toBeLessThan(8192);
    }
  });
});

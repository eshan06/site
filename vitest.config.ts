/// <reference types="vitest/config" />
import { getViteConfig } from "astro/config";

export default getViteConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    // Some tests run a real `astro build`, which takes several seconds and longer on a busy machine.
    testTimeout: 60_000,
  },
});

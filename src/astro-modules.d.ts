// Lets plain `tsc` type `.astro` imports in `.ts` files (for example in tests).
// `astro check` resolves the real component types and does not use this.
declare module "*.astro" {
  import type { AstroComponentFactory } from "astro/runtime/server/index.js";

  const Component: AstroComponentFactory;
  export default Component;
}

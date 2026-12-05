// Vercel runs `middleware.ts` on Node.js after compiling each TypeScript file to `.js` on its own,
// so any relative `.ts` import fails at load with ERR_MODULE_NOT_FOUND and every page returns 500
// MIDDLEWARE_INVOCATION_FAILED. This test loads the middleware the same way: compiled alone,
// with only `node_modules` beside it, in a plain Node process rather than through Vite.
import { execFile } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { afterAll, describe, expect, it } from "vitest";

const ROOT = new URL("../", import.meta.url);
const RUN = new URL(`tests/.runs/middleware-deploy-${process.pid}/`, ROOT);

afterAll(async () => {
  await rm(RUN, { recursive: true, force: true });
});

describe("middleware as Vercel deploys it", () => {
  it("loads when compiled on its own and answers a Markdown request", async () => {
    const source = await readFile(new URL("middleware.ts", ROOT), "utf8");
    await mkdir(RUN, { recursive: true });
    const compiled = new URL("middleware.js", RUN);
    await writeFile(compiled, stripTypeScriptTypes(source));

    // Prints where the middleware sends an HTML request and a Markdown request.
    const probe = `
      const { default: middleware } = await import("./middleware.js");
      const send = (accept) => middleware(new Request("https://x.example/humans", { headers: { accept } }));
      console.log(send("text/html").headers.get("x-middleware-next"));
      console.log(send("text/markdown").headers.get("x-middleware-rewrite"));
    `;
    const { stdout } = await promisify(execFile)(
      process.execPath,
      ["--input-type=module", "--eval", probe],
      { cwd: fileURLToPath(RUN) },
    );
    expect(stdout.trim().split("\n")).toEqual(["1", "https://x.example/index.md"]);
  });
});

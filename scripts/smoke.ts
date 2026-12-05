// `npm run smoke -- <deployment URL>`: the post-deploy smoke test (A9) against a real deployment.
// The Preview smoke workflow runs it after each successful Vercel deployment.
import { deploymentOrigin, smoke } from "./preview-smoke.ts";

const url = process.argv[2];
if (!url) {
  console.error("Usage: npm run smoke -- <deployment URL>");
  process.exit(2);
}

const origin = deploymentOrigin(url);
const problems = await smoke(
  origin,
  (target, init) => fetch(target, { ...init, redirect: "manual" }),
  (line) => console.log(line),
);
if (problems.length > 0) {
  console.error(`Smoke test failed on ${origin}:`);
  for (const problem of problems) console.error(`  ${problem}`);
  process.exitCode = 1;
} else {
  console.log(`Smoke test passed on ${origin}.`);
}

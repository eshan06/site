import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { resolveConfig } from "../scripts/check-perf.ts";

const template = JSON.parse(readFileSync("lighthouserc.json", "utf8")) as Parameters<
  typeof resolveConfig
>[0];

describe("check:perf config", () => {
  const site = "http://127.0.0.1:51234";
  const fixture = "http://127.0.0.1:51235";
  const config = resolveConfig(template, site, fixture, "/tmp/reports/run-1");
  const patterns = config.ci.assert.assertMatrix.map((e) => new RegExp(e.matchingUrlPattern));

  it("hard-codes no port: every URL names a server placeholder", () => {
    expect(template.ci.collect.url.every((url) => /^\{(site|fixture)\}\//.test(url))).toBe(true);
    expect(JSON.stringify(template)).not.toMatch(/127\.0\.0\.1|localhost/);
  });

  it("fills in the addresses the servers bound", () => {
    expect(config.ci.collect.url).toContain(`${site}/`);
    expect(config.ci.collect.url).toContain(`${fixture}/humans`);
  });

  it("matches every collected URL to exactly one budget", () => {
    for (const url of config.ci.collect.url) {
      expect(patterns.filter((p) => p.test(url)).length, url).toBe(1);
    }
  });

  it("writes reports to the run's own directory", () => {
    expect(config.ci.upload.outputDir).toBe("/tmp/reports/run-1");
  });

  it("does not match another run's ports", () => {
    expect(patterns.some((p) => p.test("http://127.0.0.1:4400/humans"))).toBe(false);
  });
});

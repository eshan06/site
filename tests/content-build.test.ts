// Builds the fixture site in tests/fixtures/site with the real `astro build` command, so these
// tests prove what a deploy does with bad content, unconfirmed projects, and placeholders.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { afterAll, describe, expect, it } from "vitest";

import { runAgentChecks } from "../scripts/agent-checks.ts";
import { stillFrame } from "../src/engine/still.ts";
import { ICONS, iconSizes } from "../src/lib/icons.ts";

const run = promisify(execFile);

const FIXTURE = fileURLToPath(new URL("./fixtures/site", import.meta.url));
// Copies sit at the same depth as the fixture, so its relative imports of `src/` still resolve.
const RUNS = fileURLToPath(new URL("./.runs", import.meta.url));

const ASTRO = fileURLToPath(new URL("../node_modules/astro/bin/astro.mjs", import.meta.url));

const PROFILE = await readFile(join(FIXTURE, "src/content/profile.yaml"), "utf8");

interface BuildOptions {
  /** Files to write over the fixture, by path from its root. */
  files?: Record<string, string>;
  /** The `VERCEL_ENV` the build sees; unset when omitted. */
  vercelEnv?: string;
}

/**
 * Copies the fixture, writes `files` over it, and builds it.
 * Resolves with the output directory and the build log; rejects with the log when the build fails.
 */
async function buildFixture(
  name: string,
  { files = {}, vercelEnv }: BuildOptions = {},
): Promise<{ dist: string; log: string }> {
  const root = join(RUNS, name);
  await rm(root, { recursive: true, force: true });
  await mkdir(RUNS, { recursive: true });
  // Skip the fixture's own build output, which `npm run build:fixture` leaves behind.
  await cp(FIXTURE, root, {
    recursive: true,
    filter: (source) => !/[/\\](?:dist|\.astro)$/.test(source),
  });
  for (const [path, text] of Object.entries(files)) {
    await writeFile(join(root, path), text);
  }
  const env: NodeJS.ProcessEnv = { ...process.env, NO_COLOR: "1" };
  delete env["VERCEL_ENV"];
  if (vercelEnv !== undefined) env["VERCEL_ENV"] = vercelEnv;
  try {
    const { stdout, stderr } = await run(process.execPath, [ASTRO, "build", "--root", root], {
      env,
    });
    return { dist: join(root, "dist"), log: stdout + stderr };
  } catch (error) {
    const { stdout = "", stderr = "" } = error as { stdout?: string; stderr?: string };
    throw new Error(`astro build failed for ${name}:\n${stdout}${stderr}`);
  }
}

afterAll(async () => {
  await rm(RUNS, { recursive: true, force: true });
});

/** Expects a page to link every site icon, and the build to ship each icon file. */
function expectIcons(dist: string, html: string | undefined): void {
  for (const icon of ICONS) {
    expect(html).toContain(
      `<link rel="${icon.rel}" href="${icon.href}" type="${icon.type}" sizes="${iconSizes(icon)}">`,
    );
    expect(existsSync(join(dist, icon.href.slice(1))), icon.href).toBe(true);
  }
}

// Cold astro builds can take tens of seconds, far beyond the default 5 s test timeout.
const BUILD_TIMEOUT_MS = 120_000;

describe("content build", { timeout: BUILD_TIMEOUT_MS }, () => {
  it("renders confirmed projects and never renders unconfirmed ones", async () => {
    const { dist } = await buildFixture("valid");

    expect(existsSync(join(dist, "projects/confirmed-project.html"))).toBe(true);
    expect(existsSync(join(dist, "projects/draft-project.html"))).toBe(false);

    const output = await readFile(join(dist, "routes.json"), "utf8");
    expect(output).not.toContain("Draft Project");
    const routes = JSON.parse(output) as { path: string; twinPath: string }[];
    expect(routes.map(({ path, twinPath }) => [path, twinPath])).toEqual([
      ["/", "/index.md"],
      ["/humans", "/index.md"],
      ["/projects/confirmed-project", "/projects/confirmed-project.md"],
    ]);
  });

  it("builds the human view as plain HTML from the content", async () => {
    const { dist } = await buildFixture("human-view");
    const pages = ["humans.html", "projects/confirmed-project.html", "404.html"];
    const [humans, project, notFound] = await Promise.all(
      pages.map((page) => readFile(join(dist, page), "utf8")),
    );

    for (const html of [humans, project, notFound]) {
      // The one script is the JSON-LD graph, which is data that browsers never run.
      expect(html?.match(/<script\b[^>]*>/gi)).toEqual(['<script type="application/ld+json">']);
      expect(html).toContain('<a href="/">render for agents');
      expect(html).toContain('<a href="/">← render for agents</a>');
      // Agent files are named, never linked, in the body; agents find them through the head.
      const body = html?.split("</head>")[1] ?? "";
      expect(body).not.toMatch(/<a [^>]*href="[^"]*\.(md|txt|xml)"/);
      expectIcons(dist, html);
    }
    expect(humans).toContain("<h1>Fixture Person</h1>");
    expect(humans).toContain('<a href="/projects/confirmed-project">Confirmed Project</a>');
    expect(humans).not.toContain("Draft Project");
    expect(humans).toContain('<link rel="alternate" type="text/markdown" href="/index.md">');
    expect(humans).toContain("Also as Markdown: /index.md");
    expect(project).toContain("<h1>Confirmed Project</h1>");
    expect(project).toContain("Body of the confirmed fixture project.");
    expect(project).toContain('href="/projects/confirmed-project.md"');
    expect(notFound).toContain("<h1>Not found</h1>");
  });

  it("builds the agent view on / from the content", async () => {
    const { dist } = await buildFixture("agent-view");
    const html = await readFile(join(dist, "index.html"), "utf8");

    expect(html).toContain("<title>Fixture Person</title>");
    expectIcons(dist, html);
    expect(html).toMatch(/<h1><span class="mk" aria-hidden="true"># <\/span>Fixture Person<\/h1>/);
    expect(html).toContain('<p class="made">made for agents</p>');
    expect(html).toContain(
      '<meta name="description" content="Fixture Person, made for agents. Test byline.">',
    );

    // The files agents read, named as plain text in the header (not links): no instructions, no verbs.
    const files = /<ul class="files" aria-label="Files for agents">([\s\S]*?)<\/ul>/.exec(
      html,
    )?.[1];
    const paths = ["/llms.txt", "/llms-full.txt", "/index.md", "/sitemap.xml", "/robots.txt"];
    expect(
      files
        ?.replace(/<[^>]+>/g, " ")
        .trim()
        .split(/\s+/),
    ).toEqual(paths);
    for (const path of paths) expect(files).toContain(`<li>${path}</li>`);
    expect(files).not.toContain("<a ");
    expect(html).toContain('<link rel="alternate" type="text/markdown" href="/index.md">');
    expect(html).toContain('<link rel="describedby" href="/llms.txt">');

    // One JSON-LD graph: the owner, the site, and this page as their ProfilePage.
    const graphs = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)];
    expect(graphs).toHaveLength(1);
    const graph = JSON.parse(graphs[0]?.[1] ?? "") as { "@graph": { "@type": string }[] };
    expect(graph["@graph"].map((node) => node["@type"])).toEqual([
      "Person",
      "WebSite",
      "ProfilePage",
      "ItemList",
    ]);

    // Focus order: render for humans, then pause; the files are plain text, not focusable.
    const order = [
      '<a href="/humans">render for humans',
      '<button class="pause" type="button" aria-pressed="false">pause</button>',
    ].map((marker) => html.indexOf(marker));
    expect(order.every((index) => index > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);

    // No prompt, no answer line, and no answer table: agents use POST /agent, listed in llms.txt.
    for (const gone of ["<form", "<input", 'class="re"', 'id="answers"', "replay", "whoami"]) {
      expect(html).not.toContain(gone);
    }

    // The render engine draws on two canvases that assistive technology skips.
    expect(html).toContain('<canvas id="bg" aria-hidden="true"></canvas>');
    expect(html).toContain('<canvas id="glow" aria-hidden="true"></canvas>');
    expect(html).toMatch(/<script type="module" src="\/_astro\/[^"]+\.js"><\/script>/);

    // Without JavaScript, a still frame of the knot stands in for the render.
    const noscripts = [...html.matchAll(/<noscript>([\s\S]*?)<\/noscript>/g)].map(
      (m) => m[1] ?? "",
    );
    const still = noscripts.find((block) => block.includes('class="still"')) ?? "";
    expect(still).toContain('<pre class="still" aria-hidden="true">');
    expect(still).toContain(stillFrame());

    // One HTML request: the styles are inline and no stylesheet is linked.
    expect(html).not.toMatch(/<link[^>]+rel="?stylesheet/i);
    expect(html).toContain("<style>");
  });

  it("fails on a profile missing a required field", async () => {
    const files = { "src/content/profile.yaml": PROFILE.replace(/^name: .*\n/m, "") };
    await expect(buildFixture("missing-field", { files })).rejects.toThrow(/profile[\s\S]*name/);
  });

  it("fails on a profile with an unknown field", async () => {
    const files = { "src/content/profile.yaml": `${PROFILE}phone: "0"\n` };
    await expect(buildFixture("unknown-field", { files })).rejects.toThrow(/phone/);
  });

  it("fails on a project that breaks the schema", async () => {
    const bad = ["---", "title: Bad", "summary: Bad.", "year: 2025", 'confirmed: "yes"', "---", ""];
    const files = { "src/content/projects/bad.md": bad.join("\n") };
    await expect(buildFixture("bad-project", { files })).rejects.toThrow(/confirmed/);
  });

  it("fails when the profile file cannot be parsed", async () => {
    const files = { "src/content/profile.yaml": "name: [unclosed\n" };
    await expect(buildFixture("unparsable-profile", { files })).rejects.toThrow(/profile\.yaml/);
  });
});

/** Every text file the agent checks read, keyed by POSIX path relative to `dist`. */
async function readDist(dist: string): Promise<Map<string, string>> {
  const entries = await readdir(dist, { recursive: true, withFileTypes: true });
  const files = new Map<string, string>();
  for (const entry of entries) {
    if (!entry.isFile() || !/\.(?:html|md|txt|xml)$/.test(entry.name)) continue;
    const path = join(entry.parentPath, entry.name);
    files.set(relative(dist, path).split(sep).join("/"), await readFile(path, "utf8"));
  }
  return files;
}

describe("agent files in a real build", { timeout: BUILD_TIMEOUT_MS }, () => {
  it("writes a twin for every page and llms files that pass check:agent", async () => {
    const { dist } = await buildFixture("agent-files");
    const files = await readDist(dist);

    expect([...files.keys()].filter((file) => /\.(?:md|txt)$/.test(file)).sort()).toEqual([
      "index.md",
      "llms-full.txt",
      "llms.txt",
      "projects/confirmed-project.md",
    ]);
    const twin = files.get("projects/confirmed-project.md") ?? "";
    expect(twin).toMatch(
      /^---\ntitle: Confirmed Project\nurl: https:\/\/fixture\.example\/projects\/confirmed-project\n/,
    );
    expect(twin).toContain("Body of the confirmed fixture project.");
    expect(files.get("llms.txt")).toContain(
      "- [Confirmed Project](https://fixture.example/projects/confirmed-project.md): A confirmed fixture project.",
    );
    expect(files.get("llms-full.txt")).not.toContain("Draft Project");
    // The 404 is not a route and has no twin, but still points agents at llms.txt.
    expect(files.get("404.html")).toContain('<link rel="describedby" href="/llms.txt">');
    expect(files.get("404.html")).not.toContain('type="text/markdown"');

    const vercelJson = JSON.parse(
      await readFile(fileURLToPath(new URL("../vercel.json", import.meta.url)), "utf8"),
    ) as unknown;
    // The fixture builds without the Vercel adapter, so A11 (the function) has nothing to check.
    const results = runAgentChecks({ files, vercelJson, site: "https://fixture.example" });
    expect(Object.fromEntries(results)).toEqual({
      A1: [],
      A2: [],
      A3: [],
      A4: [],
      A5: [],
      A7: [],
      A11: [],
    });
  });
});

describe("placeholder guard in a real build", { timeout: BUILD_TIMEOUT_MS }, () => {
  const profileWith = (launched: boolean, placeholder: boolean) => {
    const withFlag = PROFILE.replace(/^launched: .*$/m, `launched: ${launched}`);
    return placeholder
      ? withFlag.replace(/^byline: .*$/m, 'byline: "{{captain: one-line bio}}"')
      : withFlag;
  };

  it("fails a production build once launched while placeholders remain", async () => {
    const files = { "src/content/profile.yaml": profileWith(true, true) };
    await expect(
      buildFixture("launched-production", { files, vercelEnv: "production" }),
    ).rejects.toThrow(/Placeholder guard[\s\S]*profile\.yaml:3/);
  });

  it("only warns on a preview build once launched", async () => {
    const files = { "src/content/profile.yaml": profileWith(true, true) };
    const { dist, log } = await buildFixture("launched-preview", { files, vercelEnv: "preview" });
    expect(existsSync(join(dist, "routes.json"))).toBe(true);
    expect(log).toMatch(/placeholder\(s\) remain/);
  });

  it("only warns on a production build before launch", async () => {
    const files = { "src/content/profile.yaml": profileWith(false, true) };
    const { dist, log } = await buildFixture("unlaunched-production", {
      files,
      vercelEnv: "production",
    });
    expect(existsSync(join(dist, "routes.json"))).toBe(true);
    expect(log).toMatch(/placeholder\(s\) remain/);
  });

  it("passes a launched production build with no placeholders", async () => {
    const files = { "src/content/profile.yaml": profileWith(true, false) };
    const { log } = await buildFixture("launched-clean", { files, vercelEnv: "production" });
    expect(log).not.toMatch(/placeholder/i);
  });
});

// Tests for the public-content guard (`npm run check:public`).
// Unit tests cover each rule; the fixture tests run the real command on a generated site,
// one site per violation, and prove each one fails while a clean site passes.
// Fixtures build email addresses and phone numbers from parts, and the denylist tests use a
// made-up word, so no real contact detail or denylisted name is written in this repository.
import { execFile } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { afterAll, describe, expect, it } from "vitest";

import {
  approvedRepos,
  canonicalPhrase,
  findViolations,
  formatViolations,
  hashPhrase,
  MAX_PHRASE_WORDS,
  parseDenylist,
  type GuardOptions,
} from "../src/lib/public-guard.ts";
import { loadGuardOptions } from "../src/lib/public-guard-site.ts";
import { readTextFiles } from "../src/lib/text-files.ts";

const run = promisify(execFile);

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const RUNS = mkdtempSync(join(tmpdir(), "public-guard-"));
const CHECK = join(ROOT, "scripts/check-public.ts");

/** A made-up word standing in for a real denylisted name. */
const FAKE_NAME = "zorblaxian";
const FAKE_HASH = hashPhrase(FAKE_NAME);

const EMAIL = ["someone", "example.com"].join("@");
const PHONE = ["555", "010", "0199"].join("-");

const OPTIONS: GuardOptions = {
  handle: "eshan06",
  approvedRepos: new Set(["approved-repo"]),
  denylist: new Set([FAKE_HASH]),
};

function kinds(text: string, options: GuardOptions = OPTIONS): string[] {
  return findViolations([{ file: "page.html", text }], options).map((hit) => hit.kind);
}

describe("repository links", () => {
  it("allows the profile, the avatar, and confirmed projects' repositories", () => {
    const text = [
      "https://github.com/eshan06",
      "https://github.com/eshan06.png",
      "https://github.com/eshan06/approved-repo",
      "https://github.com/eshan06/Approved-Repo.git",
      "https://github.com/eshan06/approved-repo/tree/main/src",
    ].join("\n");
    expect(kinds(text)).toEqual([]);
  });

  it("flags a link to any other repository of the owner, in any case", () => {
    expect(kinds("see https://github.com/eshan06/other-repo")).toEqual(["repo-link"]);
    expect(kinds("<a href='https://www.GitHub.com/ESHAN06/x'>")).toEqual(["repo-link"]);
  });

  it("reads an approved link at the end of a sentence as the repository", () => {
    expect(kinds("Source: https://github.com/eshan06/approved-repo.")).toEqual([]);
    expect(kinds("Source: https://github.com/eshan06/other-repo.")).toEqual(["repo-link"]);
  });

  it("leaves other accounts' repositories alone", () => {
    expect(kinds("https://github.com/withastro/astro")).toEqual([]);
  });

  it("accepts the Access911 project's repository, which lives under a teammate's account", () => {
    expect(kinds("Source: https://github.com/kunal-bham/access911")).toEqual([]);
  });

  it("approves only repositories of confirmed projects", () => {
    const approved = approvedRepos("eshan06", [
      { repo: "https://github.com/eshan06/Kept", confirmed: true },
      { repo: "https://github.com/eshan06/draft", confirmed: false },
      { repo: "https://github.com/someone-else/theirs", confirmed: true },
      { confirmed: true },
    ]);
    expect([...approved]).toEqual(["kept"]);
  });
});

describe("contact details", () => {
  it("flags email addresses and mailto links", () => {
    expect(kinds(`write to ${EMAIL}`)).toEqual(["email"]);
    expect(kinds('<a href="mailto:x">')).toEqual(["email"]);
  });

  it("flags phone numbers in common formats and tel links", () => {
    for (const phone of [
      PHONE,
      "(555) 010-0199",
      "555.010.0199",
      "+1 555 010 0199",
      "+44 20 7946 0000",
      '<a href="tel:x">',
      `${PHONE}.`,
    ]) {
      expect(kinds(`call ${phone}`), phone).toEqual(["phone"]);
    }
  });

  it("leaves dates, versions, years, and package scopes alone", () => {
    const text = [
      "2026-12-04",
      "2026-12-04T10:20:30Z",
      "astro 7.4.14",
      "1999 - 2026",
      "@astrojs/check",
      "font: 16px/1.5 Georgia",
      "width: 1440px; height: 900px",
      "555-010-0199.5",
    ].join("\n");
    expect(kinds(text)).toEqual([]);
  });
});

describe("denylist", () => {
  it("matches a denylisted name however it is written", () => {
    for (const text of [
      FAKE_NAME,
      "Zorblaxian",
      "ZORBLAXIAN",
      "the zorblaxian project",
      "zorb-laxian",
      "zorb_laxian",
      "ZorbLaxian",
      "zörblaxian",
    ]) {
      expect(kinds(text), text).toEqual(["denylist"]);
    }
  });

  it("matches a phrase broken across lines and reports its first line", () => {
    const hits = findViolations([{ file: "a.md", text: "intro\nzorb\nlaxian" }], OPTIONS);
    expect(hits).toEqual([{ kind: "denylist", file: "a.md", line: 2 }]);
  });

  it("does not match a different word that contains the name", () => {
    expect(kinds("zorblaxians")).toEqual([]);
  });

  it("hashes the canonical form of a phrase", () => {
    expect(canonicalPhrase("Some-Name 2")).toBe("somename2");
    expect(hashPhrase("Some Name")).toBe(hashPhrase("some_name"));
    expect(FAKE_HASH).toMatch(/^[0-9a-f]{64}$/);
  });

  it("accepts only SHA-256 hex digests", () => {
    expect(parseDenylist({ sha256: [FAKE_HASH] })).toEqual(new Set([FAKE_HASH]));
    expect(() => parseDenylist({ sha256: [FAKE_NAME] })).toThrow(/SHA-256/);
    expect(() => parseDenylist({ sha256: [FAKE_HASH.toUpperCase()] })).toThrow(/SHA-256/);
    expect(() => parseDenylist({ names: [] })).toThrow(/sha256/);
  });
});

describe("reports", () => {
  it("names the file, line, and rule but never the matched text", () => {
    const report = formatViolations(
      findViolations([{ file: "dist/index.html", text: `ok\n${EMAIL} ${FAKE_NAME}` }], OPTIONS),
    );
    expect(report).toBe("  dist/index.html:2  email address\n  dist/index.html:2  denylisted name");
    expect(report).not.toContain("someone");
    expect(report).not.toContain(FAKE_NAME);
  });
});

describe("the real repository", () => {
  it("has a denylist that holds only hashes", async () => {
    const json = JSON.parse(await readFile(join(ROOT, "scripts/public-denylist.json"), "utf8"));
    expect(Object.keys(json).sort()).toEqual(["$comment", "sha256"]);
    expect(parseDenylist(json).size).toBeGreaterThan(0);
  });

  it("has clean content", async () => {
    const files = await readTextFiles(join(ROOT, "src/content"), ROOT);
    expect(files.length).toBeGreaterThan(0);
    // The real confirmed projects are the approved repositories, exactly as the guard reads them.
    const violations = findViolations(files, await loadGuardOptions(ROOT));
    expect(formatViolations(violations)).toBe("");
  });
});

// Fixture sites for the real command.

const PROFILE = `name: Fixture Person
handle: eshan06
byline: Test byline.
intro: This profile exists only to test the guard.
sameAs:
  - https://github.com/eshan06
avatar: https://github.com/eshan06.png
launched: false
`;

function project(repo: string, confirmed: boolean): string {
  return `---\ntitle: T\nsummary: S\norder: 1\nyear: 2026\nrepo: ${repo}\nconfirmed: ${confirmed}\n---\n\nBody.\n`;
}

const CLEAN_SITE: Record<string, string> = {
  "src/content/profile.yaml": PROFILE,
  "src/content/projects/kept.md": project("https://github.com/eshan06/kept", true),
  "scripts/public-denylist.json": JSON.stringify({ sha256: [FAKE_HASH] }),
  "dist/index.html":
    '<a href="https://github.com/eshan06">GitHub</a> <a href="https://github.com/eshan06/kept">kept</a>',
};

async function checkFixture(
  name: string,
  files: Record<string, string>,
): Promise<{ code: number; output: string }> {
  const root = join(RUNS, name);
  await rm(root, { recursive: true, force: true });
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), text);
  }
  try {
    const { stdout, stderr } = await run(process.execPath, [CHECK, "--root", root]);
    return { code: 0, output: stdout + stderr };
  } catch (error) {
    const {
      code,
      stdout = "",
      stderr = "",
    } = error as {
      code?: number;
      stdout?: string;
      stderr?: string;
    };
    return { code: code ?? -1, output: stdout + stderr };
  }
}

afterAll(async () => {
  await rm(RUNS, { recursive: true, force: true });
});

describe("npm run check:public", () => {
  it("passes a clean site", async () => {
    const { code, output } = await checkFixture("clean", CLEAN_SITE);
    expect(output).toContain("files clean");
    expect(code).toBe(0);
  });

  const violations: [string, Record<string, string>, string][] = [
    [
      "unapproved repository link in dist",
      { "dist/projects.html": '<a href="https://github.com/eshan06/secret">x</a>' },
      "dist/projects.html:1  link to a repository that is not a confirmed project",
    ],
    [
      "repository of an unconfirmed project",
      { "src/content/projects/draft.md": project("https://github.com/eshan06/draft", false) },
      "src/content/projects/draft.md:6  link to a repository that is not a confirmed project",
    ],
    [
      "email address in content",
      {
        "src/content/projects/kept.md": `---\ntitle: T\nsummary: ${EMAIL}\norder: 1\nyear: 2026\nconfirmed: true\n---\n`,
      },
      "src/content/projects/kept.md:3  email address",
    ],
    [
      "phone number in dist",
      { "dist/index.md": `# Fixture\n\nCall ${PHONE}.\n` },
      "dist/index.md:3  phone number",
    ],
    [
      "denylisted name in dist",
      { "dist/llms.txt": `# Fixture\n\n- Zorb Laxian harness\n` },
      "dist/llms.txt:3  denylisted name",
    ],
  ];

  it.each(violations)("fails on: %s", async (name, files, expected) => {
    const { code, output } = await checkFixture(name.replaceAll(" ", "-"), {
      ...CLEAN_SITE,
      ...files,
    });
    expect(output).toContain(expected);
    expect(output).not.toContain(FAKE_NAME);
    expect(code).toBe(1);
  });

  it("refuses to hash a phrase longer than the guard can match", async () => {
    const tooLong = Array(MAX_PHRASE_WORDS + 1)
      .fill("word")
      .join(" ");
    const failure = await run(process.execPath, [CHECK, "--hash", tooLong]).then(
      () => undefined,
      (error: { code?: number; stderr?: string }) => error,
    );
    expect(failure?.code).toBe(1);
    expect(failure?.stderr).toContain("at most");
    const { stdout } = await run(process.execPath, [CHECK, "--hash", FAKE_NAME]);
    expect(stdout.trim()).toBe(FAKE_HASH);
  });

  it("fails when the site is not built", async () => {
    const files = { ...CLEAN_SITE };
    delete files["dist/index.html"];
    const { code, output } = await checkFixture("unbuilt", files);
    expect(output).toContain("dist/ is missing");
    expect(code).toBe(1);
  });

  it("refuses a denylist that holds a plain name", async () => {
    const { code, output } = await checkFixture("plain-denylist", {
      ...CLEAN_SITE,
      "scripts/public-denylist.json": JSON.stringify({ sha256: ["not-a-hash"] }),
    });
    expect(output).toContain("SHA-256");
    expect(code).not.toBe(0);
  });
});

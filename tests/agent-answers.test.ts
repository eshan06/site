import { describe, expect, it } from "vitest";

import { answerFor, answerLines, normalizeCommand } from "../src/agent/commands.ts";
import { replayScript } from "../src/agent/prompt.ts";
import { agentHelp, buildAnswerTable, COMMANDS, FIRST_COMMAND } from "../src/lib/agent-answers.ts";
import { llmsTxt, splitTwin, twinDocument } from "../src/lib/agent-files.ts";
import { buildRoutes } from "../src/lib/route-table.ts";
import { SITE, agentInput, defined, profile } from "./support/built-site.ts";

const table = buildAnswerTable(agentInput());

/** The Markdown body of the twin of the page at `path`, as the build writes it. */
function twinBody(path: string): string {
  const route = defined(agentInput().routes.find((candidate) => candidate.path === path));
  return defined(splitTwin(twinDocument(route, SITE, "2026-12-05"))).body;
}

describe("buildAnswerTable", () => {
  it("answers every command help lists, and one open per project", () => {
    expect(Object.keys(table).sort()).toEqual(
      ["cat llms.txt", "help", "human", "ls projects", "open alpha", "whoami"].sort(),
    );
    expect(table[FIRST_COMMAND]).toBeDefined();
  });

  it("answers whoami with the same words as the home twin, linking it", () => {
    const home = twinBody("/");
    expect(home).toContain(`${profile.name}: ${profile.byline}`);
    expect(table["whoami"]).toBe(
      `fixture · ${profile.name}\n\n${profile.byline}\n\n[/index.md](${SITE}/index.md)`,
    );
  });

  it("lists the projects the route table publishes, linking each twin", () => {
    expect(table["ls projects"]).toBe(
      `1 project, newest first:\n\n[alpha](${SITE}/projects/alpha.md)\n\nopen <slug> for one`,
    );
  });

  it("opens a project with its twin's title and summary", () => {
    const twin = twinBody("/projects/alpha");
    expect(twin.startsWith("# Alpha\n\n> About alpha.\n")).toBe(true);
    expect(table["open alpha"]).toBe(
      `# Alpha\n\nAbout alpha.\n\n[/projects/alpha.md](${SITE}/projects/alpha.md)`,
    );
  });

  it("sums up llms.txt with its own H1 and H2 sections", () => {
    const llms = llmsTxt(agentInput());
    const sections = [...llms.matchAll(/^## (.+)$/gm)].map((match) => match[1]);
    expect(llms.startsWith("# fixture\n")).toBe(true);
    expect(table["cat llms.txt"]).toBe(
      [
        "# fixture",
        `Sections: ${sections.join(" · ")}`,
        `[/llms.txt](${SITE}/llms.txt) · [/llms-full.txt](${SITE}/llms-full.txt)`,
      ].join("\n\n"),
    );
  });

  it("answers human and help with links, never a relative path", () => {
    expect(table["human"]).toBe(`For humans: [/humans](${SITE}/humans)`);
    expect(table["help"]).toBe(
      `whoami · ls projects · open <slug> · cat llms.txt · human · help\n\n[/agent](${SITE}/agent) for details`,
    );
    for (const answer of Object.values(table)) {
      for (const parts of answerLines(answer)) {
        for (const part of parts) if (part.href) expect(part.href.startsWith(SITE)).toBe(true);
      }
    }
  });

  it("says so when there are no projects", () => {
    const routes = buildRoutes({ profile, projects: [] });
    const empty = buildAnswerTable({ routes, profile, site: SITE });
    expect(empty["ls projects"]).toBe(`No projects yet.\n\n[/index.md](${SITE}/index.md)`);
    expect(Object.keys(empty).some((command) => command.startsWith("open "))).toBe(false);
  });
});

describe("agentHelp", () => {
  it("lists every command, with an example slug, a curl line, and the limits", () => {
    const help = agentHelp(agentInput());
    for (const [command] of COMMANDS) expect(help).toContain(`- \`${command}\`: `);
    expect(help).toContain("one project, such as `open alpha`");
    expect(help).toContain(`curl -X POST --data whoami ${SITE}/agent`);
    expect(help).toContain("at most 200 bytes");
    expect(help).toContain(`Index of this site: [llms.txt](${SITE}/llms.txt)`);
  });
});

describe("commands", () => {
  it("normalizes case and spacing before looking a command up", () => {
    expect(normalizeCommand("  LS \t  Projects \n")).toBe("ls projects");
    expect(answerFor(table, "  WHOAMI ")).toBe(table["whoami"]);
    expect(answerFor(table, "open   alpha")).toBe(table["open alpha"]);
  });

  it("finds nothing for unknown commands, including object keys", () => {
    for (const command of ["", "ls", "open", "open beta", "constructor", "__proto__", "toString"]) {
      expect(answerFor(table, command), command).toBeUndefined();
    }
  });

  it("glues each separator to the word before it, so no wrapped line starts with one", () => {
    expect(answerLines("[a](https://s/a) · [b](https://s/b)\n\na · b · c")).toEqual([
      [
        { text: "a", href: "https://s/a" },
        { text: "\u00a0· " },
        { text: "b", href: "https://s/b" },
      ],
      [{ text: "a\u00a0· b\u00a0· c" }],
    ]);
  });

  it("splits an answer into lines of text and links, dropping blank lines", () => {
    expect(answerLines("# A\n\nsee [x \\[1\\]](https://s/x) and [y](https://s/y).\n")).toEqual([
      [{ text: "# A" }],
      [
        { text: "see " },
        { text: "x [1]", href: "https://s/x" },
        { text: " and " },
        { text: "y", href: "https://s/y" },
        { text: "." },
      ],
    ]);
  });
});

describe("replayScript", () => {
  it("replays whoami, the projects, the first project, the index, then help", () => {
    expect(replayScript(table)).toEqual([
      "whoami",
      "ls projects",
      "open alpha",
      "cat llms.txt",
      "help",
    ]);
  });

  it("skips commands the table does not answer", () => {
    expect(replayScript({ whoami: "w", help: "h" })).toEqual(["whoami", "help"]);
  });
});

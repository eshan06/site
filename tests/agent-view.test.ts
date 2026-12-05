import { describe, expect, it } from "vitest";

import { readPaused, writePaused, PAUSE_KEY } from "../src/agent/controls.ts";
import { agentDescription, agentFiles } from "../src/lib/agent-view.ts";

describe("agent view words", () => {
  it("describes the page for agents", () => {
    expect(agentDescription({ name: "Fixture Person", byline: "Test byline." })).toBe(
      "Fixture Person, made for agents. Test byline.",
    );
  });

  it("lists the files agents read, with the home page's twin", () => {
    expect(agentFiles("/index.md")).toEqual([
      "/llms.txt",
      "/llms-full.txt",
      "/index.md",
      "/sitemap.xml",
      "/robots.txt",
    ]);
  });
});

describe("pause state", () => {
  function memoryStorage() {
    const values = new Map<string, string>();
    return {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
    };
  }

  it("round-trips through session storage", () => {
    const storage = memoryStorage();
    expect(readPaused(storage)).toBe(false);
    writePaused(storage, true);
    expect(storage.getItem(PAUSE_KEY)).toBe("1");
    expect(readPaused(storage)).toBe(true);
    writePaused(storage, false);
    expect(readPaused(storage)).toBe(false);
  });

  it("reads as playing when storage is missing or throws", () => {
    const throwing = {
      getItem: (): string | null => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readPaused(undefined)).toBe(false);
    expect(readPaused(throwing)).toBe(false);
    expect(() => writePaused(throwing, true)).not.toThrow();
  });
});

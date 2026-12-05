import { describe, expect, it } from "vitest";

import { readPaused, writePaused, PAUSE_KEY } from "../src/agent/controls.ts";
import { agentDescription, whoami } from "../src/lib/agent-view.ts";

describe("agent view words", () => {
  it("answers whoami with the handle and byline", () => {
    expect(whoami({ handle: "fixture", byline: "Test byline." })).toBe("fixture · Test byline.");
  });

  it("describes the page for agents", () => {
    expect(agentDescription({ handle: "fixture" })).toBe(
      "fixture, made for agents. Read /llms.txt, or send Accept: text/markdown to any URL.",
    );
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

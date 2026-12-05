import { describe, expect, it } from "vitest";

import { findPlaceholders, placeholderVerdict } from "../src/lib/placeholders.ts";

describe("findPlaceholders", () => {
  it("reports each line that holds a placeholder", () => {
    const hits = findPlaceholders([
      { file: "a.yaml", text: 'name: "{{captain: full name}}"\nhandle: eshan06\n' },
      { file: "b.md", text: "clean\n\n{{captain: body}}" },
    ]);

    expect(hits).toEqual([
      { file: "a.yaml", line: 1, text: 'name: "{{captain: full name}}"' },
      { file: "b.md", line: 3, text: "{{captain: body}}" },
    ]);
  });

  it("ignores text with no placeholder", () => {
    expect(findPlaceholders([{ file: "c.md", text: "{{ other }} captain" }])).toEqual([]);
  });
});

describe("placeholderVerdict", () => {
  it("is clean with no placeholders, even in a launched production build", () => {
    expect(placeholderVerdict({ hits: 0, launched: true, vercelEnv: "production" })).toBe("clean");
  });

  it("only warns before launch, in every environment", () => {
    for (const vercelEnv of ["production", "preview", "development", undefined]) {
      expect(placeholderVerdict({ hits: 2, launched: false, vercelEnv })).toBe("warn");
    }
  });

  it("fails a launched production build and warns elsewhere", () => {
    expect(placeholderVerdict({ hits: 1, launched: true, vercelEnv: "production" })).toBe("fail");
    expect(placeholderVerdict({ hits: 1, launched: true, vercelEnv: "preview" })).toBe("warn");
    expect(placeholderVerdict({ hits: 1, launched: true, vercelEnv: undefined })).toBe("warn");
  });
});

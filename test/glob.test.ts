import { describe, expect, it } from "vitest";
import { globsOverlap } from "../src/glob.js";

describe("globsOverlap", () => {
  it.each([
    ["src/**", "src/api/users.ts"],
    ["src/**", "src/api/**"],
    ["src/api/*.ts", "src/api/users.ts"],
    ["src/*.ts", "src/a*.ts"],
    ["**/*.test.ts", "src/deep/x.test.ts"],
    ["**/*.test.ts", "test/**"],
    ["docs/", "docs/guide/intro.md"],
    ["./src/**", "src/x.ts"],
    ["src/{api,ui}/**", "src/ui/button.ts"],
    ["**", "anything/at/all.txt"],
    ["src/a?.ts", "src/ab.ts"],
  ])("%s overlaps %s", (a, b) => {
    expect(globsOverlap(a, b)).toBe(true);
    expect(globsOverlap(b, a)).toBe(true);
  });

  it.each([
    ["src/**", "docs/**"],
    ["src/api/*.ts", "src/api/users.js"],
    ["src/api/*.ts", "src/api/nested/users.ts"],
    ["*.md", "docs/*.md"],
    ["src/{api,ui}/**", "src/db/**"],
    ["src/a?.ts", "src/abc.ts"],
    ["**/*.test.ts", "src/**/*.js"],
    ["src/foo.ts", "src/bar.ts"],
  ])("%s does not overlap %s", (a, b) => {
    expect(globsOverlap(a, b)).toBe(false);
    expect(globsOverlap(b, a)).toBe(false);
  });
});

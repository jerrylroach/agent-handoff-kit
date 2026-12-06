import { readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { check, claim, handoff, init } from "../src/commands.js";
import { buildHandoff } from "../src/handoff.js";
import { commitAll, ctxFor, tempRepo, write } from "./helpers.js";

let repo: string;
beforeEach(() => {
  repo = tempRepo();
  process.env["AHK_NOW"] = "2026-03-01T15:30:05Z";
  init(ctxFor(repo));
});
afterEach(() => {
  delete process.env["AHK_NOW"];
  rmSync(repo, { recursive: true, force: true });
});

describe("buildHandoff", () => {
  it("renders a UTC-stamped filename and every section", () => {
    const { filename, content } = buildHandoff({
      agent: "Claude Code",
      summary: "Added retry logic.",
      files: ["src/a.ts", "coordination/claims.json"],
      questions: ["Should retries be configurable?"],
      next: ["Add jitter"],
      claims: [],
      now: new Date("2026-03-01T15:30:05Z"),
    });
    expect(filename).toBe("2026-03-01-153005Z-claude-code.md");
    expect(content).toContain("## Summary\n\nAdded retry logic.");
    expect(content).toContain("- `src/a.ts`");
    expect(content).not.toContain("claims.json");
    expect(content).toContain("- Should retries be configurable?");
    expect(content).toContain("- Add jitter");
  });
});

describe("handoff in a real git repo", () => {
  it("lists committed, modified and untracked files since the claim", () => {
    const ctx = ctxFor(repo);
    claim(ctx, { task: "feature", agent: "alpha", paths: ["src/**"], strict: false });
    write(repo, "src/committed.ts", "export {};\n");
    commitAll(repo, "work");
    write(repo, "README.md", "# changed\n");
    write(repo, "src/untracked.ts", "export {};\n");

    handoff(ctx, { agent: "alpha", summary: "Did stuff", questions: ["why?"], next: ["more"], release: true });

    const dir = join(repo, "coordination", "handoffs");
    const notes = readdirSync(dir).filter((f) => !f.startsWith("_"));
    expect(notes).toEqual(["2026-03-01-153005Z-alpha.md"]);
    const text = readFileSync(join(dir, notes[0]!), "utf8");
    for (const f of ["src/committed.ts", "README.md", "src/untracked.ts"]) expect(text).toContain(`\`${f}\``);
    expect(text).toContain("Did stuff");
    expect(readFileSync(join(repo, "coordination", "claims.json"), "utf8")).not.toContain("feature");
  });

  it("check --base fails without a handoff and passes with one", () => {
    const ctx = ctxFor(repo);
    write(repo, "src/x.ts", "export {};\n");
    commitAll(repo, "feature work");
    expect(check(ctx, { base: "HEAD~1", staleHours: 24, failOnStale: false })).toBe(1);
    expect(ctx.lines.join("\n")).toContain("missing handoff");

    handoff(ctx, { agent: "alpha", summary: "x", questions: [], next: [], release: false });
    commitAll(repo, "handoff");
    expect(check(ctx, { base: "HEAD~2", staleHours: 24, failOnStale: false })).toBe(0);
  });
});

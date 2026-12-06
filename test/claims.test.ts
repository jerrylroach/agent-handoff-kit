import { rmSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { check, claim, init, release, status } from "../src/commands.js";
import { findConflicts, isStale, readClaims, pathsFor, type Claim } from "../src/store.js";
import { ctxFor, tempRepo } from "./helpers.js";

let repo: string;
beforeEach(() => {
  repo = tempRepo();
  process.env["AHK_NOW"] = "2026-03-01T10:00:00Z";
  init(ctxFor(repo));
});
afterEach(() => {
  delete process.env["AHK_NOW"];
  rmSync(repo, { recursive: true, force: true });
});

const base = (task: string, agent: string, paths: string[]): Claim => ({
  task,
  agent,
  paths,
  claimedAt: "2026-03-01T10:00:00Z",
  updatedAt: "2026-03-01T10:00:00Z",
});

describe("overlap detection", () => {
  it("flags overlapping globs from different agents only", () => {
    const conflicts = findConflicts([
      base("api", "alpha", ["src/api/**"]),
      base("tests", "beta", ["src/api/*.test.ts"]),
      base("docs", "gamma", ["docs/**"]),
      base("more-api", "alpha", ["src/api/handlers/**"]),
    ]);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]!.a.agent).toBe("alpha");
    expect(conflicts[0]!.b.agent).toBe("beta");
  });

  it("warns on claim but still records it, unless --strict", () => {
    const ctx = ctxFor(repo);
    claim(ctx, { task: "api", agent: "alpha", paths: ["src/api/**"], strict: false });
    const n = claim(ctx, { task: "ui", agent: "beta", paths: ["src/**"], strict: false });
    expect(n).toBe(1);
    expect(ctx.lines.join("\n")).toContain('overlaps "api" (alpha)');
    expect(readClaims(pathsFor(repo))).toHaveLength(2);

    const n2 = claim(ctx, { task: "x", agent: "gamma", paths: ["src/api/x.ts"], strict: true });
    expect(n2).toBeGreaterThan(0);
    expect(readClaims(pathsFor(repo)).map((c) => c.task)).not.toContain("x");
  });

  it("rejects taking a task another agent holds", () => {
    const ctx = ctxFor(repo);
    claim(ctx, { task: "api", agent: "alpha", paths: ["a/**"], strict: false });
    expect(() => claim(ctx, { task: "api", agent: "beta", paths: ["b/**"], strict: false })).toThrow(/already claimed/);
  });

  it("ahk check fails on overlap and passes after release", () => {
    const ctx = ctxFor(repo);
    claim(ctx, { task: "api", agent: "alpha", paths: ["src/**"], strict: false });
    claim(ctx, { task: "ui", agent: "beta", paths: ["src/ui/**"], strict: false });
    expect(check(ctx, { staleHours: 24, failOnStale: false })).toBe(1);
    release(ctx, { agent: "beta" });
    expect(check(ctx, { staleHours: 24, failOnStale: false })).toBe(0);
  });
});

describe("stale claims", () => {
  const c = base("t", "alpha", ["a/**"]);
  it("is stale only past the threshold", () => {
    expect(isStale(c, new Date("2026-03-02T09:59:00Z"), 24)).toBe(false);
    expect(isStale(c, new Date("2026-03-02T10:01:00Z"), 24)).toBe(true);
  });

  it("status reports stale; check warns, and fails with --fail-on-stale", () => {
    const ctx = ctxFor(repo);
    claim(ctx, { task: "t", agent: "alpha", paths: ["a/**"], strict: false });
    process.env["AHK_NOW"] = "2026-03-04T10:00:00Z";
    status(ctx, 24);
    expect(ctx.lines.join("\n")).toMatch(/STALE/);
    expect(check(ctx, { staleHours: 24, failOnStale: false })).toBe(0);
    expect(check(ctx, { staleHours: 24, failOnStale: true })).toBe(1);
  });

  it("re-claiming refreshes updatedAt but keeps claimedAt", () => {
    const ctx = ctxFor(repo);
    claim(ctx, { task: "t", agent: "alpha", paths: ["a/**"], strict: false });
    process.env["AHK_NOW"] = "2026-03-02T10:00:00Z";
    claim(ctx, { task: "t", agent: "alpha", paths: ["a/**"], strict: false });
    const [only] = readClaims(pathsFor(repo));
    expect(only!.claimedAt).toBe("2026-03-01T10:00:00Z");
    expect(only!.updatedAt).toBe("2026-03-02T10:00:00Z");
  });
});

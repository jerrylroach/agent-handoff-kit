#!/usr/bin/env node
import { parseArgs } from "node:util";
import {
  DEFAULT_STALE_HOURS,
  UserError,
  check,
  claim,
  handoff,
  init,
  release,
  status,
  type Ctx,
} from "./commands.js";
import { repoRoot } from "./git.js";

const HELP = `ahk - coordinate multiple AI coding agents on one repo

Usage:
  ahk init
  ahk claim <task> --agent <name> --paths <globs> [--strict]
  ahk release [<task>] --agent <name>
  ahk handoff --agent <name> [--summary <text>] [--question <q>]... [--next <step>]...
              [--base <ref>] [--release]
  ahk status [--stale-hours <n>]
  ahk check [--base <ref>] [--stale-hours <n>] [--fail-on-stale]

Globs are comma-separated. State is stored under coordination/.
`;

const csv = (v: string[] | undefined): string[] =>
  (v ?? []).flatMap((s) => s.split(",")).map((s) => s.trim()).filter(Boolean);

function need(v: string | undefined, flag: string): string {
  if (!v) throw new UserError(`${flag} is required.`);
  return v;
}

function staleHours(v: string | undefined): number {
  const n = v === undefined ? DEFAULT_STALE_HOURS : Number(v);
  if (!Number.isFinite(n) || n <= 0) throw new UserError("--stale-hours must be a positive number.");
  return n;
}

function run(argv: string[]): number {
  const [cmd, ...rest] = argv;
  if (!cmd || cmd === "-h" || cmd === "--help" || cmd === "help") {
    console.log(HELP);
    return cmd ? 0 : 1;
  }
  const ctx: Ctx = { root: repoRoot(process.cwd()), out: (l) => console.log(l) };
  const { values, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: {
      agent: { type: "string" },
      paths: { type: "string", multiple: true },
      strict: { type: "boolean" },
      summary: { type: "string" },
      question: { type: "string", multiple: true },
      next: { type: "string", multiple: true },
      base: { type: "string" },
      release: { type: "boolean" },
      "stale-hours": { type: "string" },
      "fail-on-stale": { type: "boolean" },
    },
  });
  switch (cmd) {
    case "init":
      init(ctx);
      return 0;
    case "claim": {
      const task = positionals[0];
      if (!task) throw new UserError("Usage: ahk claim <task> --agent <name> --paths <globs>");
      const n = claim(ctx, {
        task,
        agent: need(values.agent, "--agent"),
        paths: csv(values.paths),
        strict: values.strict === true,
      });
      return n > 0 && values.strict === true ? 1 : 0;
    }
    case "release":
      release(ctx, { task: positionals[0], agent: need(values.agent, "--agent") });
      return 0;
    case "handoff":
      handoff(ctx, {
        agent: need(values.agent, "--agent"),
        summary: values.summary ?? "",
        questions: values.question ?? [],
        next: values.next ?? [],
        base: values.base,
        release: values.release === true,
      });
      return 0;
    case "status":
      status(ctx, staleHours(values["stale-hours"]));
      return 0;
    case "check":
      return check(ctx, {
        base: values.base,
        staleHours: staleHours(values["stale-hours"]),
        failOnStale: values["fail-on-stale"] === true,
      });
    default:
      throw new UserError(`Unknown command "${cmd}". Run ahk --help.`);
  }
}

try {
  process.exitCode = run(process.argv.slice(2));
} catch (e) {
  console.error(`ahk: ${e instanceof Error ? e.message : String(e)}`);
  process.exitCode = e instanceof UserError ? 2 : 1;
}

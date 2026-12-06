import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildHandoff } from "./handoff.js";
import { changedSince, touchedFiles } from "./git.js";
import {
  COORD_DIR,
  DEFAULT_STALE_HOURS,
  ageHours,
  conflictsFor,
  findConflicts,
  isInitialized,
  isStale,
  listHandoffs,
  pathsFor,
  readClaims,
  writeClaims,
  type Claim,
  type Conflict,
} from "./store.js";
import { AGENTS_MD, HANDOFF_TEMPLATE } from "./templates.js";
import { iso, now } from "./time.js";
import { ago, bold, dim, green, red, table, yellow } from "./ui.js";

export class UserError extends Error {}

export interface Ctx {
  root: string;
  out: (line: string) => void;
}

const requireInit = (ctx: Ctx) => {
  const p = pathsFor(ctx.root);
  if (!isInitialized(p)) throw new UserError("Not initialized. Run `ahk init` first.");
  return p;
};

function describeConflict(c: Conflict, self?: Claim): string {
  const other = self && c.a.task === self.task && c.a.agent === self.agent ? c.b : c.a;
  const where = c.pairs.map(([l, r]) => `${l} <-> ${r}`).join(", ");
  return `overlaps "${other.task}" (${other.agent}): ${where}`;
}

export function init(ctx: Ctx): void {
  const p = pathsFor(ctx.root);
  mkdirSync(p.handoffs, { recursive: true });
  const created: string[] = [];
  const put = (file: string, content: string, label: string) => {
    if (!existsSync(file)) {
      writeFileSync(file, content);
      created.push(label);
    }
  };
  put(p.agentsMd, AGENTS_MD, "AGENTS.md");
  put(p.template, HANDOFF_TEMPLATE, `${COORD_DIR}/handoffs/_template.md`);
  if (!existsSync(p.claims)) {
    writeClaims(p, []);
    created.push(`${COORD_DIR}/claims.json`, `${COORD_DIR}/work-in-progress.md`);
  }
  if (created.length === 0) ctx.out("Already initialized; nothing to do.");
  else {
    for (const c of created) ctx.out(`${green("created")} ${c}`);
    ctx.out(dim('Next: ahk claim "<task>" --agent <name> --paths "<globs>"'));
  }
}

export interface ClaimOpts {
  task: string;
  agent: string;
  paths: string[];
  strict: boolean;
}

/** Returns the number of conflicts found (exit code 1 only when strict and refused). */
export function claim(ctx: Ctx, o: ClaimOpts): number {
  const p = requireInit(ctx);
  if (o.paths.length === 0) throw new UserError("--paths is required (comma-separated globs).");
  const claims = readClaims(p);
  const t = iso(now());
  const prior = claims.find((c) => c.task === o.task);
  if (prior && prior.agent !== o.agent) {
    throw new UserError(`Task "${o.task}" is already claimed by ${prior.agent}.`);
  }
  const next: Claim = {
    task: o.task,
    agent: o.agent,
    paths: o.paths,
    claimedAt: prior?.claimedAt ?? t,
    updatedAt: t,
  };
  const conflicts = conflictsFor(next, claims);
  for (const c of conflicts) ctx.out(`${yellow("warning:")} ${describeConflict(c, next)}`);
  if (conflicts.length > 0 && o.strict) {
    ctx.out(red("Claim refused (--strict)."));
    return conflicts.length;
  }
  writeClaims(p, [...claims.filter((c) => c.task !== o.task), next]);
  ctx.out(`${green(prior ? "refreshed" : "claimed")} "${o.task}" for ${o.agent}: ${o.paths.join(", ")}`);
  return conflicts.length;
}

export function release(ctx: Ctx, o: { task?: string | undefined; agent: string }): number {
  const p = requireInit(ctx);
  const claims = readClaims(p);
  const keep = claims.filter((c) => !(c.agent === o.agent && (o.task === undefined || c.task === o.task)));
  writeClaims(p, keep);
  const n = claims.length - keep.length;
  ctx.out(n > 0 ? `${green("released")} ${n} claim(s) held by ${o.agent}` : `No matching claims for ${o.agent}.`);
  return n;
}

export interface HandoffOpts {
  agent: string;
  summary: string;
  questions: string[];
  next: string[];
  base?: string | undefined;
  release: boolean;
}

export function handoff(ctx: Ctx, o: HandoffOpts): string {
  const p = requireInit(ctx);
  const claims = readClaims(p);
  const mine = claims.filter((c) => c.agent === o.agent);
  const earliest = mine.map((c) => c.claimedAt).sort()[0];
  const files = touchedFiles(ctx.root, { sinceDate: earliest, baseRef: o.base });
  const template = existsSync(p.template) ? readFileSync(p.template, "utf8") : undefined;
  const { filename, content } = buildHandoff({
    agent: o.agent,
    summary: o.summary,
    files,
    questions: o.questions,
    next: o.next,
    claims: mine,
    now: now(),
    template,
  });
  mkdirSync(p.handoffs, { recursive: true });
  const target = join(p.handoffs, filename);
  writeFileSync(target, content);
  ctx.out(`${green("wrote")} ${COORD_DIR}/handoffs/${filename}`);
  if (o.release) release(ctx, { agent: o.agent });
  return target;
}

export function status(ctx: Ctx, staleHours: number): void {
  const p = requireInit(ctx);
  const claims = readClaims(p);
  const t = now();
  ctx.out(bold("Active claims"));
  if (claims.length === 0) ctx.out(dim("  none"));
  else {
    const rows = [["AGENT", "TASK", "PATHS", "TOUCHED", ""]];
    for (const c of claims) {
      rows.push([
        c.agent,
        c.task,
        c.paths.join(","),
        ago(ageHours(c, t)),
        isStale(c, t, staleHours) ? "STALE" : "",
      ]);
    }
    ctx.out(table(rows).split("\n").map((l) => `  ${l.replace("STALE", yellow("STALE"))}`).join("\n"));
  }
  const conflicts = findConflicts(claims);
  for (const c of conflicts) ctx.out(`${red("conflict:")} ${c.a.agent}/"${c.a.task}" ${describeConflict(c, c.a)}`);
  const stale = claims.filter((c) => isStale(c, t, staleHours));
  if (stale.length > 0) {
    ctx.out(yellow(`${stale.length} stale claim(s) (> ${staleHours}h): ask the owner to hand off or release.`));
  }
  const latest = listHandoffs(p).at(-1);
  ctx.out(`${bold("Latest handoff")} ${latest ? `${COORD_DIR}/handoffs/${latest}` : dim("none yet")}`);
}

export interface CheckOpts {
  base?: string | undefined;
  staleHours: number;
  failOnStale: boolean;
}

/** Returns the process exit code. */
export function check(ctx: Ctx, o: CheckOpts): number {
  const p = requireInit(ctx);
  const claims = readClaims(p);
  const problems: string[] = [];
  const t = now();
  for (const c of findConflicts(claims)) {
    problems.push(`overlap: ${c.a.agent}/"${c.a.task}" ${describeConflict(c, c.a)}`);
  }
  const stale = claims.filter((c) => isStale(c, t, o.staleHours));
  for (const c of stale) {
    const msg = `stale: "${c.task}" (${c.agent}) last touched ${ago(ageHours(c, t))}`;
    if (o.failOnStale) problems.push(msg);
    else ctx.out(`${yellow("warning:")} ${msg}`);
  }
  if (o.base) {
    const changed = changedSince(ctx.root, o.base);
    if (changed === undefined) {
      problems.push(`cannot diff against base "${o.base}" (fetch it first, e.g. fetch-depth: 0)`);
    } else {
      const work = changed.filter((f) => !f.startsWith(`${COORD_DIR}/`));
      const notes = changed.filter((f) => f.startsWith(`${COORD_DIR}/handoffs/`) && !/\/_[^/]*$/.test(f));
      if (work.length > 0 && notes.length === 0) {
        problems.push(`missing handoff: ${work.length} file(s) changed since ${o.base} but no new note in ${COORD_DIR}/handoffs/`);
      }
    }
  }
  if (problems.length === 0) {
    ctx.out(`${green("ok")} ${claims.length} claim(s), no overlaps${o.base ? ", handoff present" : ""}`);
    return 0;
  }
  for (const m of problems) ctx.out(`${red("error:")} ${m}`);
  return 1;
}

export { DEFAULT_STALE_HOURS };

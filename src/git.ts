import { execFileSync } from "node:child_process";

export function git(cwd: string, args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

export function tryGit(cwd: string, args: string[]): string | undefined {
  try {
    return git(cwd, args);
  } catch {
    return undefined;
  }
}

export function repoRoot(cwd: string): string {
  return tryGit(cwd, ["rev-parse", "--show-toplevel"])?.trim() ?? cwd;
}

const lines = (s: string | undefined): string[] =>
  (s ?? "").split("\n").map((l) => l.trim()).filter(Boolean);

/**
 * Files touched: uncommitted changes (tracked + untracked), commits made since
 * `sinceDate` (ISO), and optionally everything differing from `baseRef`.
 */
export function touchedFiles(
  cwd: string,
  opts: { sinceDate?: string | undefined; baseRef?: string | undefined } = {},
): string[] {
  const set = new Set<string>();
  const status = tryGit(cwd, ["status", "--porcelain=v1", "-z", "--untracked-files=all"]);
  for (const entry of (status ?? "").split("\0")) {
    if (entry.length > 3) set.add(entry.slice(3));
  }
  if (opts.sinceDate) {
    const log = tryGit(cwd, ["log", `--since=${opts.sinceDate}`, "--name-only", "--pretty=format:"]);
    for (const f of lines(log)) set.add(f);
  }
  if (opts.baseRef) {
    const diff = tryGit(cwd, ["diff", "--name-only", `${opts.baseRef}...HEAD`]);
    for (const f of lines(diff ?? tryGit(cwd, ["diff", "--name-only", opts.baseRef, "HEAD"]))) set.add(f);
  }
  return [...set].sort();
}

/** Paths changed between base and HEAD, or undefined if the ref is unusable. */
export function changedSince(cwd: string, baseRef: string): string[] | undefined {
  const out = tryGit(cwd, ["diff", "--name-only", `${baseRef}...HEAD`]) ?? tryGit(cwd, ["diff", "--name-only", baseRef, "HEAD"]);
  return out === undefined ? undefined : lines(out);
}

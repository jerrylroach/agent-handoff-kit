import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Ctx } from "../src/commands.js";

export function tempRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), "ahk-"));
  const run = (...a: string[]) => execFileSync("git", a, { cwd: dir, stdio: "ignore" });
  run("init", "-q", "-b", "main");
  run("config", "user.email", "t@example.com");
  run("config", "user.name", "Test");
  run("config", "commit.gpgsign", "false");
  write(dir, "README.md", "# demo\n");
  run("add", ".");
  run("commit", "-qm", "init");
  return dir;
}

export function write(dir: string, rel: string, content: string): void {
  const f = join(dir, rel);
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, content);
}

export function commitAll(dir: string, msg: string): void {
  execFileSync("git", ["add", "."], { cwd: dir });
  execFileSync("git", ["commit", "-qm", msg], { cwd: dir });
}

export function ctxFor(root: string): Ctx & { lines: string[] } {
  const lines: string[] = [];
  return { root, lines, out: (l) => lines.push(l) };
}

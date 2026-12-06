# agent-handoff-kit (`ahk`)

A tiny CLI that lets several AI coding agents (and humans) share one repository without trampling each other. Claims, handoff notes and a CI gate, all stored as plain markdown and JSON in your repo. No server, no database, no accounts.

## The problem

Run two or more coding agents on the same repo and the same failures show up:

- Two agents edit the same files in parallel and one silently overwrites the other.
- An agent stops mid-task and the next session has no idea what was done, what is half-finished or what was left unresolved.
- Nobody can tell which "in progress" work is real and which was abandoned yesterday.
- Conventions live in a prompt, so nothing enforces them.

`ahk` turns those conventions into three small, reviewable artifacts: **claims** (who is touching which paths), **handoff notes** (what happened and what is next), and **a CI check** (fail the PR if claims collide or work landed without a note).

## Quickstart (under 2 minutes)

Requires Node 22+ and git.

```bash
git clone <this-repo> agent-handoff-kit && cd agent-handoff-kit
npm install && npm run build && npm link      # puts `ahk` on your PATH

cd /path/to/your/repo
ahk init                                       # AGENTS.md, coordination/, handoff template
ahk claim "Add retry logic" --agent claude --paths "src/api/**,src/lib/http.ts"
ahk status
# ...do the work...
ahk handoff --agent claude --summary "Retry with backoff" --next "Add jitter" --release
ahk check --base origin/main                   # run this in CI
```

Commit `AGENTS.md` and `coordination/`. Point each agent at `AGENTS.md` (most agent tools read it automatically, or reference it from their own instructions file).

## How two agents coordinate

```mermaid
sequenceDiagram
    participant A as Agent alpha
    participant R as Repo (coordination/)
    participant B as Agent beta
    participant CI as CI

    A->>R: ahk claim "retry logic" --paths src/api/**
    R-->>A: claimed
    B->>R: ahk claim "api tests" --paths src/api/*.test.ts
    R-->>B: warning: overlaps "retry logic" (alpha)
    B->>B: picks different paths or asks its owner
    A->>R: ahk handoff --release (writes dated note, drops claim)
    B->>R: ahk status (sees alpha's note, no conflicts)
    B->>R: ahk claim "api tests" --paths src/api/*.test.ts
    R-->>B: claimed
    B->>CI: push PR
    CI->>R: ahk check --base origin/main
    R-->>CI: ok (no overlaps, handoff present)
```

## Commands

| Command | What it does |
| --- | --- |
| `ahk init` | Creates `AGENTS.md`, `coordination/claims.json`, `coordination/work-in-progress.md`, `coordination/handoffs/_template.md`. Never overwrites existing files. |
| `ahk claim <task> --agent <name> --paths <globs>` | Records a claim. Warns about overlapping claims by other agents. `--strict` refuses instead of warning. Re-running with the same task refreshes it. |
| `ahk release [<task>] --agent <name>` | Drops one or all of an agent's claims. |
| `ahk handoff --agent <name> [--summary ...] [--question ...] [--next ...] [--base <ref>] [--release]` | Writes `coordination/handoffs/<UTC date-time>-<agent>.md` from the template. Files touched come from git: uncommitted and untracked files, commits since the agent's claim, and optionally everything differing from `--base`. |
| `ahk status [--stale-hours n]` | Who is working on what, conflicts, stale claims, latest handoff. |
| `ahk check [--base <ref>] [--fail-on-stale]` | CI gate. Exit 1 on overlapping claims, or (with `--base`) when non-coordination files changed but no new handoff note was added. |

Exit codes: `0` ok, `1` check failed, `2` usage error.

## Terminal output

```text
$ ahk init
created AGENTS.md
created coordination/handoffs/_template.md
created coordination/claims.json
created coordination/work-in-progress.md

$ ahk claim "Add retry logic" --agent claude --paths "src/api/**,src/lib/http.ts"
claimed "Add retry logic" for claude: src/api/**, src/lib/http.ts

$ ahk claim "API tests" --agent codex --paths "src/api/*.test.ts"
warning: overlaps "Add retry logic" (claude): src/api/*.test.ts <-> src/api/**
claimed "API tests" for codex: src/api/*.test.ts

$ ahk status
Active claims
  AGENT   TASK             PATHS                       TOUCHED
  claude  Add retry logic  src/api/**,src/lib/http.ts  27h ago  STALE
  codex   API tests        src/api/*.test.ts           27h ago  STALE
conflict: claude/"Add retry logic" overlaps "API tests" (codex): src/api/** <-> src/api/*.test.ts
2 stale claim(s) (> 24h): ask the owner to hand off or release.
Latest handoff none yet

$ ahk check          # in CI
error: overlap: claude/"Add retry logic" overlaps "API tests" (codex): src/api/** <-> src/api/*.test.ts
$ echo $?
1

$ ahk check --base origin/main
error: missing handoff: 1 file(s) changed since origin/main but no new note in coordination/handoffs/
```

A generated note (`coordination/handoffs/2026-03-02-120000Z-claude.md`):

```markdown
# Handoff: claude

- Written: 2026-03-02T12:00:00Z (UTC)
- Agent: claude
- Claims at time of writing: Add retry logic (src/api/**, src/lib/http.ts)

## Summary

Retry with backoff in the API client.

## Files touched

- `src/api/retry.ts`

## Open questions

- Cap retries at 5?

## Next steps

- Add jitter
```

## CI

```yaml
- uses: actions/checkout@v4
  with: { fetch-depth: 0 }          # needed so --base can diff
- run: git clone --depth 1 https://github.com/jerrylroach/agent-handoff-kit.git /tmp/ahk && (cd /tmp/ahk && npm ci && npm run build && npm link)
- run: ahk check --base origin/${{ github.base_ref }}
```

(Replace the clone URL with wherever you host this repo, or install it as a dev dependency once published.)

## Glob syntax for `--paths`

`**` any number of directories, `*` any run of characters inside one path segment, `?` one character, simple `{a,b}` alternation, trailing `/` means "everything below". Overlap means *some path could match both globs*, so `src/**` conflicts with `src/api/*.test.ts`, while `src/api/*.ts` does not conflict with `src/api/nested/x.ts`.

## Design decisions

- **Plain files, no server.** State is `claims.json` plus markdown in git. It works offline, shows up in diffs and code review, and any agent that can run a shell command can participate. The trade-off is that two agents claiming at the same instant on different branches only collide at merge time, which is exactly what `ahk check` is for.
- **JSON is the source of truth; the markdown board is generated.** Humans read the table, tools read the JSON, and nobody hand-edits a table into a state the CLI cannot parse.
- **Overlap is decided between globs, not against the filesystem.** Claims are made before files exist, so we compute whether the two languages intersect (segment-wise matching with memoisation) rather than expanding globs.
- **Warn on claim, fail in CI.** An agent mid-task should be told and decide, not crash. The hard gate lives in `ahk check`, where a human reviews. `--strict` is there if you want refusal at claim time.
- **Staleness is a soft signal.** A claim not refreshed in 24 hours is reported, and only fails CI with `--fail-on-stale`, because long tasks are legitimate.
- **Handoffs are UTC-stamped, one file each, append-only.** Names sort chronologically, parallel agents never edit the same file, and the history is just `ls`. The template is a normal file you can edit; placeholders are `{{agent}} {{timestamp}} {{summary}} {{files}} {{questions}} {{next}} {{claims}}`.
- **"Missing handoff" is defined against a base ref.** Without a diff range, "no handoff yet" is meaningless mid-work, so the check only enforces it when you give it `--base`.
- **Clock is injectable** via `AHK_NOW` for reproducible tests and docs.
- **Few dependencies.** Only dev dependencies; the CLI uses Node's `parseArgs` and shells out to `git`.

## Limitations

- Claims are advisory between agents; nothing locks files.
- Brace expansion is not nested; extglobs and negation (`!`) are unsupported.
- Case-insensitive filesystems are not normalised.

## Development

```bash
npm install
npm run ci      # typecheck (strict), eslint, vitest, build
```

Tests cover glob overlap, claim and stale logic, and handoff generation against real temporary git repositories.

## License

MIT

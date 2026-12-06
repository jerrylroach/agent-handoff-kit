export const AGENTS_MD = `# Agent coordination rules

Several AI coding agents (and humans) work in this repository. These rules keep
them from overwriting each other. State lives in plain files under \`coordination/\`.

## Before you start

1. Run \`ahk status\` and read the newest note in \`coordination/handoffs/\`.
2. Claim your task and the paths you expect to edit:
   \`ahk claim "<task>" --agent <your-name> --paths "src/api/**"\`
3. If \`ahk\` warns about an overlapping claim, stop and pick different paths,
   or ask the other agent's owner. Do not edit paths claimed by someone else.

## While you work

- Keep claims narrow. Re-run \`ahk claim\` with the same task to refresh it;
  claims untouched for 24 hours are reported as stale.

## When you stop

1. Run \`ahk handoff --agent <your-name> --summary "..." --release\`.
2. Fill in open questions and next steps in the generated note.
3. Commit the note together with your work. CI runs \`ahk check\`.

Never edit \`coordination/claims.json\` by hand; use the CLI.
`;

export const HANDOFF_TEMPLATE = `# Handoff: {{agent}}

- Written: {{timestamp}} (UTC)
- Agent: {{agent}}
- Claims at time of writing: {{claims}}

## Summary

{{summary}}

## Files touched

{{files}}

## Open questions

{{questions}}

## Next steps

{{next}}
`;

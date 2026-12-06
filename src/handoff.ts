import { COORD_DIR, type Claim } from "./store.js";
import { HANDOFF_TEMPLATE } from "./templates.js";
import { iso, stamp } from "./time.js";

export interface HandoffInput {
  agent: string;
  summary: string;
  files: string[];
  questions: string[];
  next: string[];
  claims: Claim[];
  now: Date;
  template?: string | undefined;
}

export const slug = (s: string): string =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "agent";

const bullets = (items: string[], empty: string, fmt: (s: string) => string = (s) => s): string =>
  items.length > 0 ? items.map((i) => `- ${fmt(i)}`).join("\n") : `- ${empty}`;

/** Files under coordination/ are bookkeeping, not work product. */
export const isCoordinationFile = (f: string): boolean => f.startsWith(`${COORD_DIR}/`);

export function buildHandoff(input: HandoffInput): { filename: string; content: string } {
  const vars: Record<string, string> = {
    agent: input.agent,
    timestamp: iso(input.now),
    summary: input.summary.trim() || "_TODO: describe what was done and why._",
    files: bullets(input.files.filter((f) => !isCoordinationFile(f)), "_No changes detected._", (f) => `\`${f}\``),
    questions: bullets(input.questions, "_None._"),
    next: bullets(input.next, "_TODO: list what the next agent should pick up._"),
    claims:
      input.claims.length > 0
        ? input.claims.map((c) => `${c.task} (${c.paths.join(", ")})`).join("; ")
        : "none",
  };
  const content = (input.template ?? HANDOFF_TEMPLATE).replace(/\{\{(\w+)\}\}/g, (m, k: string) => vars[k] ?? m);
  return { filename: `${stamp(input.now)}-${slug(input.agent)}.md`, content };
}

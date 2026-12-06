/** Clock, overridable with AHK_NOW (ISO string) for reproducible output and tests. */
export function now(): Date {
  const forced = process.env["AHK_NOW"];
  return forced ? new Date(forced) : new Date();
}

export const iso = (d: Date): string => d.toISOString().replace(/\.\d{3}Z$/, "Z");

/** 2026-12-06-153000Z, sortable and filesystem-safe. */
export function stamp(d: Date): string {
  const s = iso(d);
  return `${s.slice(0, 10)}-${s.slice(11, 19).replace(/:/g, "")}Z`;
}

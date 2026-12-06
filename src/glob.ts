/**
 * Glob-vs-glob overlap detection.
 *
 * Two claims conflict when some file path could match both patterns. We do not
 * enumerate the filesystem; we decide whether the intersection of the two
 * languages is non-empty, segment by segment.
 *
 * Supported syntax: `**` (any number of segments), `*` (any run of characters
 * within a segment), `?` (one character), and simple non-nested `{a,b}`
 * alternation. A trailing `/` means "everything below this directory".
 */

export function expandBraces(pattern: string): string[] {
  const m = /\{([^{}]*)\}/.exec(pattern);
  if (!m) return [pattern];
  const head = pattern.slice(0, m.index);
  const tail = pattern.slice(m.index + m[0].length);
  return m[1]!.split(",").flatMap((alt) => expandBraces(head + alt + tail));
}

export function normalizeGlob(raw: string): string {
  let p = raw.trim().replace(/\\/g, "/");
  while (p.startsWith("./")) p = p.slice(2);
  p = p.replace(/\/{2,}/g, "/");
  if (p.endsWith("/")) p += "**";
  return p;
}

function segmentsOverlap(a: string, b: string): boolean {
  const memo = new Map<string, boolean>();
  const go = (i: number, j: number): boolean => {
    const key = `${i},${j}`;
    const hit = memo.get(key);
    if (hit !== undefined) return hit;
    const ca = a[i];
    const cb = b[j];
    let res = false;
    if (ca === undefined && cb === undefined) res = true;
    if (!res && ca === "*") res = go(i + 1, j) || (cb !== undefined && go(i, j + 1));
    if (!res && cb === "*") res = go(i, j + 1) || (ca !== undefined && go(i + 1, j));
    if (!res && ca !== undefined && cb !== undefined && ca !== "*" && cb !== "*") {
      res = (ca === cb || ca === "?" || cb === "?") && go(i + 1, j + 1);
    }
    memo.set(key, res);
    return res;
  };
  return go(0, 0);
}

function pathsOverlap(a: string[], b: string[]): boolean {
  const memo = new Map<string, boolean>();
  const go = (i: number, j: number): boolean => {
    const key = `${i},${j}`;
    const hit = memo.get(key);
    if (hit !== undefined) return hit;
    const sa = a[i];
    const sb = b[j];
    let res = false;
    if (sa === undefined && sb === undefined) res = true;
    else if (sa === "**" && (go(i + 1, j) || (sb !== undefined && go(i, j + 1)))) res = true;
    else if (sb === "**" && (go(i, j + 1) || (sa !== undefined && go(i + 1, j)))) res = true;
    else if (sa !== undefined && sb !== undefined && sa !== "**" && sb !== "**") {
      res = segmentsOverlap(sa, sb) && go(i + 1, j + 1);
    }
    memo.set(key, res);
    return res;
  };
  return go(0, 0);
}

/** True if at least one file path could match both globs. */
export function globsOverlap(left: string, right: string): boolean {
  const ls = expandBraces(normalizeGlob(left));
  const rs = expandBraces(normalizeGlob(right));
  for (const l of ls) {
    for (const r of rs) {
      if (pathsOverlap(l.split("/"), r.split("/"))) return true;
    }
  }
  return false;
}

/** Returns the first pair (from each list) that overlaps, per pair found. */
export function overlappingPairs(
  left: readonly string[],
  right: readonly string[],
): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const l of left) for (const r of right) if (globsOverlap(l, r)) out.push([l, r]);
  return out;
}

import type { Source } from "@/lib/normalized/types";

/**
 * Cross-source activity deduplication.
 *
 * The same workout recorded by two devices (e.g. a Strava run also captured by
 * WHOOP) shows up as two rows. We flag pairs from DIFFERENT sources whose time
 * ranges overlap > 80% as duplicates, group them transitively, and pick one
 * primary per group by the user's source priority. BOTH rows are kept — only
 * the flags differ — so nothing is lost and counts aren't inflated.
 */

export interface DedupInput {
  id: string;
  source: Source;
  startMs: number;
  endMs: number;
}

export interface DedupAssignment {
  id: string;
  isPrimary: boolean;
  isDuplicate: boolean;
  duplicateOf: string | null;
}

export const OVERLAP_THRESHOLD = 0.8;

/** Fraction of the shorter interval that overlaps the other interval [0,1]. */
export function overlapRatio(a: DedupInput, b: DedupInput): number {
  const start = Math.max(a.startMs, b.startMs);
  const end = Math.min(a.endMs, b.endMs);
  const overlap = end - start;
  if (overlap <= 0) return 0;
  const shorter = Math.min(a.endMs - a.startMs, b.endMs - b.startMs);
  if (shorter <= 0) return 0;
  return overlap / shorter;
}

class UnionFind {
  private parent: number[];
  constructor(n: number) {
    this.parent = Array.from({ length: n }, (_, i) => i);
  }
  find(x: number): number {
    while (this.parent[x] !== x) {
      this.parent[x] = this.parent[this.parent[x]!]!;
      x = this.parent[x]!;
    }
    return x;
  }
  union(a: number, b: number): void {
    this.parent[this.find(a)] = this.find(b);
  }
}

/**
 * Assign primary/duplicate flags. `priority` lists sources best-first; the
 * earliest-priority source in a group becomes primary (ties broken by longer
 * duration, then id for determinism).
 */
export function assignDuplicates(
  activities: DedupInput[],
  priority: Source[],
): DedupAssignment[] {
  const n = activities.length;
  const uf = new UnionFind(n);

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = activities[i]!;
      const b = activities[j]!;
      if (a.source === b.source) continue; // only cross-source pairs
      if (overlapRatio(a, b) > OVERLAP_THRESHOLD) uf.union(i, j);
    }
  }

  const groups = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const root = uf.find(i);
    const arr = groups.get(root);
    if (arr) arr.push(i);
    else groups.set(root, [i]);
  }

  const rank = (s: Source) => {
    const idx = priority.indexOf(s);
    return idx === -1 ? priority.length : idx;
  };

  const result: DedupAssignment[] = new Array(n);
  for (const members of groups.values()) {
    if (members.length === 1) {
      const idx = members[0]!;
      result[idx] = {
        id: activities[idx]!.id,
        isPrimary: true,
        isDuplicate: false,
        duplicateOf: null,
      };
      continue;
    }
    const primaryIdx = [...members].sort((x, y) => {
      const ax = activities[x]!;
      const ay = activities[y]!;
      const byRank = rank(ax.source) - rank(ay.source);
      if (byRank !== 0) return byRank;
      const byDur = ay.endMs - ay.startMs - (ax.endMs - ax.startMs);
      if (byDur !== 0) return byDur;
      return ax.id.localeCompare(ay.id);
    })[0]!;
    const primaryId = activities[primaryIdx]!.id;
    for (const idx of members) {
      const isPrimary = idx === primaryIdx;
      result[idx] = {
        id: activities[idx]!.id,
        isPrimary,
        isDuplicate: !isPrimary,
        duplicateOf: isPrimary ? null : primaryId,
      };
    }
  }
  return result;
}

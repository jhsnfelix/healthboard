import { describe, expect, it } from "vitest";
import { assignDuplicates, overlapRatio, type DedupInput } from "./dedup";

const t = (iso: string) => new Date(iso).getTime();

function act(
  id: string,
  source: DedupInput["source"],
  start: string,
  end: string,
): DedupInput {
  return { id, source, startMs: t(start), endMs: t(end) };
}

describe("overlapRatio", () => {
  it("is 1 for identical intervals", () => {
    const a = act("a", "whoop", "2024-01-01T10:00:00Z", "2024-01-01T11:00:00Z");
    const b = act("b", "strava", "2024-01-01T10:00:00Z", "2024-01-01T11:00:00Z");
    expect(overlapRatio(a, b)).toBe(1);
  });

  it("is 0 for disjoint intervals", () => {
    const a = act("a", "whoop", "2024-01-01T10:00:00Z", "2024-01-01T11:00:00Z");
    const b = act("b", "strava", "2024-01-01T12:00:00Z", "2024-01-01T13:00:00Z");
    expect(overlapRatio(a, b)).toBe(0);
  });
});

describe("assignDuplicates", () => {
  it("flags a >80% cross-source overlap and picks primary by priority", () => {
    const acts = [
      act("w1", "whoop", "2024-01-01T10:00:00Z", "2024-01-01T11:00:00Z"),
      act("s1", "strava", "2024-01-01T10:02:00Z", "2024-01-01T11:00:00Z"),
    ];
    const res = assignDuplicates(acts, ["strava", "whoop", "oura"]);
    const byId = new Map(res.map((r) => [r.id, r]));
    expect(byId.get("s1")!.isPrimary).toBe(true);
    expect(byId.get("w1")!.isDuplicate).toBe(true);
    expect(byId.get("w1")!.duplicateOf).toBe("s1");
  });

  it("does NOT flag same-source overlaps", () => {
    const acts = [
      act("w1", "whoop", "2024-01-01T10:00:00Z", "2024-01-01T11:00:00Z"),
      act("w2", "whoop", "2024-01-01T10:00:00Z", "2024-01-01T11:00:00Z"),
    ];
    const res = assignDuplicates(acts, ["whoop", "strava", "oura"]);
    expect(res.every((r) => r.isPrimary && !r.isDuplicate)).toBe(true);
  });

  it("does NOT flag <=80% overlap", () => {
    const acts = [
      act("w1", "whoop", "2024-01-01T10:00:00Z", "2024-01-01T11:00:00Z"),
      // 30 min overlap of a 60 min activity = 50%
      act("s1", "strava", "2024-01-01T10:30:00Z", "2024-01-01T11:30:00Z"),
    ];
    const res = assignDuplicates(acts, ["whoop", "strava", "oura"]);
    expect(res.every((r) => !r.isDuplicate)).toBe(true);
  });

  it("groups 3 overlapping sources transitively into one primary", () => {
    const acts = [
      act("o1", "oura", "2024-01-01T10:00:00Z", "2024-01-01T11:00:00Z"),
      act("w1", "whoop", "2024-01-01T10:01:00Z", "2024-01-01T11:00:00Z"),
      act("s1", "strava", "2024-01-01T10:00:30Z", "2024-01-01T11:00:00Z"),
    ];
    const res = assignDuplicates(acts, ["whoop", "strava", "oura"]);
    const primaries = res.filter((r) => r.isPrimary);
    expect(primaries).toHaveLength(1);
    expect(primaries[0]!.id).toBe("w1");
    expect(res.filter((r) => r.isDuplicate)).toHaveLength(2);
  });
});

import { describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/server";
import type { DailySummary, Activity } from "@/lib/normalized/types";
import { upsertActivities, upsertDailySummaries } from "./store";

/**
 * Minimal in-memory fake implementing just the query-builder chains the store
 * uses: `.from(t).select(c).eq().eq().in()` (thenable) and
 * `.from(t).upsert(rows, { onConflict })` (thenable). Enough to assert
 * idempotency and insert/update counting without a live database.
 */
type Row = Record<string, unknown>;

class QB {
  private op: "select" | "upsert" | null = null;
  private filters: { col: string; val: unknown; isIn: boolean }[] = [];
  private rows: Row[] = [];
  private onConflict = "";
  constructor(
    private store: Map<string, Row[]>,
    private table: string,
  ) {}
  select() {
    this.op = "select";
    return this;
  }
  eq(col: string, val: unknown) {
    this.filters.push({ col, val, isIn: false });
    return this;
  }
  in(col: string, vals: unknown[]) {
    this.filters.push({ col, val: vals, isIn: true });
    return this;
  }
  upsert(rows: Row | Row[], opts?: { onConflict?: string }) {
    this.op = "upsert";
    this.rows = Array.isArray(rows) ? rows : [rows];
    this.onConflict = opts?.onConflict ?? "";
    return this;
  }
  private exec() {
    const rows = this.store.get(this.table) ?? [];
    this.store.set(this.table, rows);
    if (this.op === "select") {
      const data = rows.filter((r) =>
        this.filters.every((f) =>
          f.isIn
            ? (f.val as unknown[]).includes(r[f.col])
            : r[f.col] === f.val,
        ),
      );
      return { data, error: null };
    }
    if (this.op === "upsert") {
      const keys = this.onConflict.split(",").filter(Boolean);
      for (const r of this.rows) {
        const idx = rows.findIndex((existing) =>
          keys.every((k) => existing[k] === r[k]),
        );
        if (idx >= 0) rows[idx] = { ...rows[idx], ...r };
        else rows.push({ ...r });
      }
      return { error: null };
    }
    return { data: null, error: null };
  }
  then<T>(resolve: (v: unknown) => T) {
    return Promise.resolve(this.exec()).then(resolve);
  }
}

function fakeDb(): { db: Db; store: Map<string, Row[]> } {
  const store = new Map<string, Row[]>();
  const db = { from: (table: string) => new QB(store, table) };
  return { db: db as unknown as Db, store };
}

function daily(overrides: Partial<DailySummary> = {}): DailySummary {
  return {
    source: "whoop",
    date: "2024-03-10",
    recoveryScore: 66,
    hrvMs: 89,
    restingHr: 52,
    sleepDurationSec: 27000,
    sleepStages: { lightSec: 14400, deepSec: 5400, remSec: 7200, awakeSec: 1800 },
    sleepEfficiencyPct: 91,
    strain: 14.2,
    respiratoryRate: 14.6,
    spo2: 95,
    skinTempC: 33.7,
    tzOffsetMinutes: -480,
    scorePending: false,
    rawPayload: {},
    ...overrides,
  };
}

function activity(overrides: Partial<Activity> = {}): Activity {
  return {
    source: "whoop",
    sourceId: "w1",
    sportType: "running",
    startTime: "2024-03-10T17:00:00.000Z",
    endTime: "2024-03-10T18:00:00.000Z",
    durationSec: 3600,
    distanceM: 8000,
    avgHr: 140,
    maxHr: 175,
    caloriesKcal: 500,
    kilojoules: 2092,
    strain: 10.5,
    hrZones: null,
    tzOffsetMinutes: -480,
    rawPayload: {},
    ...overrides,
  };
}

describe("upsertDailySummaries idempotency", () => {
  it("counts inserts then updates on re-run (no duplicate rows)", async () => {
    const { db, store } = fakeDb();
    const rows = [daily(), daily({ date: "2024-03-11", recoveryScore: 70 })];

    const first = await upsertDailySummaries("u1", rows, db);
    expect(first).toEqual({ inserted: 2, updated: 0 });
    expect(store.get("daily_summary")!).toHaveLength(2);

    const second = await upsertDailySummaries("u1", rows, db);
    expect(second).toEqual({ inserted: 0, updated: 2 });
    expect(store.get("daily_summary")!).toHaveLength(2);
  });

  it("updates a resolved PENDING score in place", async () => {
    const { db, store } = fakeDb();
    await upsertDailySummaries("u1", [daily({ recoveryScore: null, scorePending: true })], db);
    await upsertDailySummaries("u1", [daily({ recoveryScore: 66, scorePending: false })], db);
    const rows = store.get("daily_summary")!;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.recovery_score).toBe(66);
    expect(rows[0]!.score_pending).toBe(false);
  });
});

describe("upsertActivities idempotency", () => {
  it("is idempotent on (user, source, source_id)", async () => {
    const { db, store } = fakeDb();
    const first = await upsertActivities("u1", [activity()], db);
    expect(first).toEqual({ inserted: 1, updated: 0 });

    const second = await upsertActivities("u1", [activity({ distanceM: 8100 })], db);
    expect(second).toEqual({ inserted: 0, updated: 1 });
    expect(store.get("activity")!).toHaveLength(1);
    expect(store.get("activity")![0]!.distance_m).toBe(8100);
  });
});

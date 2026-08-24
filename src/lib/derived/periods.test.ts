import { describe, expect, it } from "vitest";
import { aggregate, periodKey, periodStart, type SeriesPoint } from "./periods";

describe("periodKey", () => {
  it("uses ISO weeks with a Monday start", () => {
    // 2026-01-01 is a Thursday → ISO week 1 of 2026.
    expect(periodKey("2026-01-01", "week")).toBe("2026-W01");
    // 2026-01-05 is the following Monday → still week 2.
    expect(periodKey("2026-01-05", "week")).toBe("2026-W02");
  });

  it("assigns early-January days to the prior ISO year when needed", () => {
    // 2027-01-01 is a Friday → belongs to ISO week 53 of 2026.
    expect(periodKey("2027-01-01", "week")).toBe("2026-W53");
  });

  it("keys month, quarter, and year", () => {
    expect(periodKey("2026-03-09", "month")).toBe("2026-03");
    expect(periodKey("2026-03-09", "quarter")).toBe("2026-Q1");
    expect(periodKey("2026-11-20", "quarter")).toBe("2026-Q4");
    expect(periodKey("2026-07-04", "year")).toBe("2026");
  });
});

describe("periodStart", () => {
  it("snaps to Monday for weeks", () => {
    // 2026-03-11 is a Wednesday → week starts Monday 2026-03-09.
    expect(periodStart("2026-03-11", "week").toISOString().slice(0, 10)).toBe(
      "2026-03-09",
    );
  });

  it("snaps to the first day of month/quarter/year", () => {
    expect(periodStart("2026-03-11", "month").toISOString().slice(0, 10)).toBe(
      "2026-03-01",
    );
    expect(
      periodStart("2026-08-24", "quarter").toISOString().slice(0, 10),
    ).toBe("2026-07-01");
    expect(periodStart("2026-08-24", "year").toISOString().slice(0, 10)).toBe(
      "2026-01-01",
    );
  });
});

describe("aggregate", () => {
  it("averages same-week readings and ignores nulls", () => {
    const points: SeriesPoint[] = [
      { date: "2026-03-09", value: 80 }, // Mon
      { date: "2026-03-10", value: 82 }, // Tue
      { date: "2026-03-11", value: null }, // Wed, ignored
      { date: "2026-03-12", value: 84 }, // Thu
    ];
    const bucket = aggregate(points, "week")[0]!;
    expect(bucket.key).toBe("2026-W11");
    expect(bucket.start).toBe("2026-03-09");
    expect(bucket.count).toBe(3);
    expect(bucket.avg).toBe(82); // (80+82+84)/3
    expect(bucket.min).toBe(80);
    expect(bucket.max).toBe(84);
  });

  it("splits readings across month boundaries and sorts ascending", () => {
    const points: SeriesPoint[] = [
      { date: "2026-02-27", value: 10 },
      { date: "2026-03-02", value: 20 },
      { date: "2026-03-30", value: 30 },
    ];
    const out = aggregate(points, "month");
    expect(out.map((b) => b.key)).toEqual(["2026-02", "2026-03"]);
    expect(out[1]!.avg).toBe(25); // (20+30)/2
  });

  it("rolls quarters and years", () => {
    const points: SeriesPoint[] = [
      { date: "2026-01-15", value: 100 },
      { date: "2026-05-15", value: 200 },
      { date: "2026-12-15", value: 300 },
    ];
    expect(aggregate(points, "quarter").map((b) => b.key)).toEqual([
      "2026-Q1",
      "2026-Q2",
      "2026-Q4",
    ]);
    const year = aggregate(points, "year")[0]!;
    expect(year.key).toBe("2026");
    expect(year.avg).toBe(200); // (100+200+300)/3
  });

  it("keeps an all-null period as an empty bucket", () => {
    const points: SeriesPoint[] = [
      { date: "2026-03-09", value: null },
      { date: "2026-03-10", value: null },
    ];
    const bucket = aggregate(points, "week")[0]!;
    expect(bucket.count).toBe(0);
    expect(bucket.avg).toBeNull();
    expect(bucket.min).toBeNull();
    expect(bucket.max).toBeNull();
  });
});

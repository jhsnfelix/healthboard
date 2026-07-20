import { describe, expect, it } from "vitest";
import { stravaActivity } from "./schemas";
import { normalizeStravaActivity } from "./normalize";

describe("normalizeStravaActivity", () => {
  it("normalizes a summary Run (no calories/kJ on summary Runs)", () => {
    // Shape mirrors a real SummaryActivity from GET /athlete/activities:
    // Runs carry HR fields but no `kilojoules` (Rides only) and no `calories`
    // (DetailedActivity-only), so both energy figures normalize to null.
    const a = normalizeStravaActivity(
      stravaActivity.parse({
        id: 123456789,
        name: "Morning Run",
        sport_type: "Run",
        type: "Run",
        start_date: "2024-03-10T13:00:00Z",
        start_date_local: "2024-03-10T06:00:00Z",
        utc_offset: -25200, // -7h
        elapsed_time: 1800,
        moving_time: 1700,
        distance: 5000,
        average_heartrate: 150,
        max_heartrate: 172,
        has_heartrate: true,
      }),
    );
    expect(a.source).toBe("strava");
    expect(a.sourceId).toBe("123456789");
    expect(a.sportType).toBe("Run");
    expect(a.durationSec).toBe(1800);
    expect(a.endTime).toBe("2024-03-10T13:30:00.000Z");
    expect(a.distanceM).toBe(5000);
    expect(a.avgHr).toBe(150);
    expect(a.maxHr).toBe(172);
    expect(a.caloriesKcal).toBeNull();
    expect(a.kilojoules).toBeNull();
    expect(a.tzOffsetMinutes).toBe(-420);
    expect(a.strain).toBeNull();
  });

  it("derives kcal from kilojoules on a summary Ride (calories absent)", () => {
    const a = normalizeStravaActivity(
      stravaActivity.parse({
        id: 987,
        sport_type: "Ride",
        start_date: "2024-03-10T13:00:00Z",
        elapsed_time: 3600,
        distance: 30000,
        kilojoules: 2092,
      }),
    );
    expect(a.kilojoules).toBe(2092);
    expect(a.caloriesKcal).toBeCloseTo(500, 3);
  });

  it("honors calories directly when a DetailedActivity is normalized", () => {
    // `calories` only exists on DetailedActivity (single-activity GET). When
    // present it is used directly and kJ is derived from it.
    const a = normalizeStravaActivity(
      stravaActivity.parse({
        id: 555,
        sport_type: "Run",
        start_date: "2024-03-10T13:00:00Z",
        elapsed_time: 1800,
        distance: 5000,
        calories: 350,
      }),
    );
    expect(a.caloriesKcal).toBe(350);
    expect(a.kilojoules).toBeCloseTo(1464.4, 1);
  });
});

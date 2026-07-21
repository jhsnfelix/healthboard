import type { BodyMeasurement } from "@/lib/normalized/types";
import { MEAS_TYPE, type WithingsMeasureGroup } from "./schemas";

/** Resolve a Withings measure to its real value: `value * 10^unit`. */
function realValue(value: number, unit: number): number {
  return value * 10 ** unit;
}

/**
 * Collapse one Withings measure group (a single weigh-in) into a normalized
 * body-composition snapshot. A group bundles several measure types taken at the
 * same instant; we index by type and map the ones we track. Types absent from
 * the group stay null — devices report different subsets (a Body+ has fat
 * ratio; a basic scale only weight).
 */
export function normalizeWithingsBody(
  grp: WithingsMeasureGroup,
): BodyMeasurement {
  const byType = new Map<number, number>();
  for (const m of grp.measures) {
    // Keep the first reading per type within a group (groups don't repeat types
    // in practice, but guard against it deterministically).
    if (!byType.has(m.type)) byType.set(m.type, realValue(m.value, m.unit));
  }

  const val = (type: number): number | null => {
    const v = byType.get(type);
    return v == null || Number.isNaN(v) ? null : v;
  };

  const round = (v: number | null, digits: number): number | null =>
    v == null ? null : Number(v.toFixed(digits));

  return {
    source: "withings",
    sourceId: grp.grpid,
    measuredAt: new Date(grp.date * 1000).toISOString(),
    weightKg: round(val(MEAS_TYPE.weight), 3),
    fatMassKg: round(val(MEAS_TYPE.fatMass), 3),
    fatFreeMassKg: round(val(MEAS_TYPE.fatFreeMass), 3),
    fatRatioPct: round(val(MEAS_TYPE.fatRatio), 2),
    muscleMassKg: round(val(MEAS_TYPE.muscleMass), 3),
    boneMassKg: round(val(MEAS_TYPE.boneMass), 3),
    hydrationKg: round(val(MEAS_TYPE.hydration), 3),
    visceralFat: round(val(MEAS_TYPE.visceralFat), 2),
    bmrKcal: round(val(MEAS_TYPE.bmr), 0),
    metabolicAge: round(val(MEAS_TYPE.metabolicAge), 0),
    heightM: round(val(MEAS_TYPE.height), 3),
    pulseBpm: round(val(MEAS_TYPE.heartPulse), 0),
    tzOffsetMinutes: null,
    rawPayload: grp,
  };
}

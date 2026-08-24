import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getUser } from "@/lib/auth";
import { getServerDb } from "@/lib/db/server";
import { computeDerived } from "@/lib/derived/compute";

export const maxDuration = 30;

const num = (max: number) => z.number().positive().max(max).nullable().optional();

const bodySchema = z.object({
  measured_at: z.string().datetime().optional(),
  tz_offset_minutes: z.number().int().min(-720).max(840).optional(),
  note: z.string().max(500).nullable().optional(),

  // Composition (stored in body_measurement).
  weight_kg: num(500),
  fat_ratio_pct: num(100),
  muscle_ratio_pct: num(100),
  visceral_fat: num(100),

  // Tape measurements (stored in body_circumference).
  waist_cm: num(400),
  chest_cm: num(400),
  hips_cm: num(400),
  neck_cm: num(400),
  left_arm_cm: num(400),
  right_arm_cm: num(400),
  left_thigh_cm: num(400),
  right_thigh_cm: num(400),
});

const COMPOSITION_KEYS = [
  "weight_kg",
  "fat_ratio_pct",
  "muscle_ratio_pct",
  "visceral_fat",
] as const;

const CIRCUMFERENCE_KEYS = [
  "waist_cm",
  "chest_cm",
  "hips_cm",
  "neck_cm",
  "left_arm_cm",
  "right_arm_cm",
  "left_thigh_cm",
  "right_thigh_cm",
] as const;

function pick<K extends string>(
  src: Record<string, unknown>,
  keys: readonly K[],
): Record<K, number> {
  const out = {} as Record<K, number>;
  for (const k of keys) {
    const v = src[k];
    if (typeof v === "number") out[k] = v;
  }
  return out;
}

/**
 * Manual body entry: a hand-typed weigh-in and/or tape measurements. Composition
 * fields land in body_measurement with source 'manual' (sharing the series with
 * Withings), tape fields in body_circumference. Recomputes derived so the EWMA
 * and briefing tile reflect the new weight immediately.
 */
export async function POST(request: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid request", issues: parsed.error.issues },
      { status: 400 },
    );
  }
  const data = parsed.data;

  const composition = pick(data, COMPOSITION_KEYS);
  const circumference = pick(data, CIRCUMFERENCE_KEYS);
  if (
    Object.keys(composition).length === 0 &&
    Object.keys(circumference).length === 0
  ) {
    return NextResponse.json(
      { error: "at least one measurement is required" },
      { status: 400 },
    );
  }

  const measuredAt = data.measured_at ?? new Date().toISOString();
  const tz = data.tz_offset_minutes ?? null;
  const note = data.note ?? null;
  const db = await getServerDb();

  try {
    if (Object.keys(composition).length > 0) {
      const { error } = await db.from("body_measurement").insert({
        user_id: user.id,
        source: "manual",
        source_id: randomUUID(),
        measured_at: measuredAt,
        tz_offset_minutes: tz,
        note,
        ...composition,
      });
      if (error) throw new Error(error.message);
    }

    if (Object.keys(circumference).length > 0) {
      const { error } = await db.from("body_circumference").insert({
        user_id: user.id,
        source: "manual",
        source_id: randomUUID(),
        measured_at: measuredAt,
        tz_offset_minutes: tz,
        note,
        ...circumference,
      });
      if (error) throw new Error(error.message);
    }

    // Refresh derived weight/fat EWMA so the briefing reflects the entry.
    // Non-fatal: the raw entry is already saved.
    await computeDerived(user.id).catch(() => {});

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "save failed" },
      { status: 500 },
    );
  }
}

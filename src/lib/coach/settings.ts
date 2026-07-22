import "server-only";
import { getAdminDb } from "@/lib/db/server";
import type { CoachSettingsRow } from "@/lib/db/types";

export const DEFAULT_COACH_SETTINGS: Omit<CoachSettingsRow, "user_id" | "created_at" | "updated_at"> = {
  max_prompts_per_day: 3,
  quiet_hours_start: 22, // 22:00 local
  quiet_hours_end: 7, // 07:00 local
  tz_offset_minutes: 0,
};

/** Coach settings for a user, falling back to defaults if none stored yet. */
export async function getCoachSettings(
  userId: string,
): Promise<CoachSettingsRow> {
  const db = getAdminDb();
  const { data, error } = await db
    .from("coach_settings")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(`getCoachSettings: ${error.message}`);
  if (data) return data;
  return {
    user_id: userId,
    ...DEFAULT_COACH_SETTINGS,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

/** Whether `now` falls inside the user's configured quiet hours (local). */
export function isQuietHours(
  settings: Pick<CoachSettingsRow, "quiet_hours_start" | "quiet_hours_end" | "tz_offset_minutes">,
  now: Date = new Date(),
): boolean {
  const localMs = now.getTime() + settings.tz_offset_minutes * 60_000;
  const hour = new Date(localMs).getUTCHours();
  const { quiet_hours_start: start, quiet_hours_end: end } = settings;
  if (start === end) return false;
  // Window may wrap past midnight (e.g. 22 → 7).
  return start < end
    ? hour >= start && hour < end
    : hour >= start || hour < end;
}

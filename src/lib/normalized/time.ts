/**
 * Timezone-aware date helpers. Providers report event timestamps in UTC plus a
 * separate local offset; the "calendar day" a metric belongs to is the local
 * day, not the UTC day. We compute it without pulling in a tz database.
 */

/** Parse an offset string like "-08:00" / "+0100" / "Z" to minutes east of UTC. */
export function offsetStringToMinutes(
  offset: string | null | undefined,
): number | null {
  if (offset == null) return null;
  if (offset === "Z" || offset === "z") return 0;
  const m = offset.match(/^([+-])(\d{2}):?(\d{2})$/);
  if (!m) return null;
  const sign = m[1] === "-" ? -1 : 1;
  return sign * (Number(m[2]) * 60 + Number(m[3]));
}

/**
 * Local calendar date (`YYYY-MM-DD`) for a UTC instant shifted by an offset in
 * minutes east of UTC. Falls back to UTC date when offset is null.
 */
export function localDate(
  utcInstant: string | Date,
  offsetMinutes: number | null,
): string {
  const d =
    typeof utcInstant === "string" ? new Date(utcInstant) : utcInstant;
  const shifted = new Date(d.getTime() + (offsetMinutes ?? 0) * 60_000);
  return shifted.toISOString().slice(0, 10);
}

/** ISO string in UTC (`...Z`) for a Date or parseable string. */
export function toUtcIso(instant: string | Date): string {
  const d = typeof instant === "string" ? new Date(instant) : instant;
  return d.toISOString();
}

/** Subtract days from a Date, returning a new Date. */
export function subDays(date: Date, days: number): Date {
  return new Date(date.getTime() - days * 86_400_000);
}

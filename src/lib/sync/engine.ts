import "server-only";
import { getAdminDb } from "@/lib/db/server";
import { getAdapter } from "@/lib/providers/registry";
import {
  getValidAccessToken,
  markSynced,
  setConnectionStatus,
} from "@/lib/connections/service";
import {
  getWatermark,
  setSyncState,
  upsertActivities,
  upsertBodyMeasurements,
  upsertDailySummaries,
  type UpsertCount,
} from "@/lib/normalized/store";
import { applyDedup } from "@/lib/normalized/dedup-apply";
import { rebuildActivityGroups } from "@/lib/coach/groups";
import { enqueueProactivePrompts } from "@/lib/coach/prompting";
import { invalidateContext } from "@/lib/coach/context";
import { computeDerived } from "@/lib/derived/compute";
import { generateDailyCoachNote } from "@/lib/coach/note";
import { ProviderAuthError } from "@/lib/providers/http";
import { isSource, type Source } from "@/lib/normalized/types";
import type { SyncContext } from "@/lib/providers/types";

/** How long a source's data is considered fresh before auto-sync re-pulls it. */
export const SYNC_FRESHNESS_MS = 20 * 60 * 1000;

export type SourceSyncStatus = "ok" | "error" | "skipped";

export interface SourceSyncReport {
  source: Source;
  status: SourceSyncStatus;
  daily: UpsertCount;
  activities: UpsertCount;
  body: UpsertCount;
  error?: string;
}

export interface SyncReport {
  ranAt: string;
  overall: "ok" | "partial" | "error";
  sources: SourceSyncReport[];
  duplicatesUpdated: number;
}

/** Sources the user currently has tokens for (attempt sync on these). */
async function connectedSources(
  userId: string,
  onlyStaleMs?: number,
): Promise<Source[]> {
  const db = getAdminDb();
  const { data, error } = await db
    .from("provider_connection")
    .select("source, status, access_token_enc, last_sync_at")
    .eq("user_id", userId);
  if (error) throw new Error(`connectedSources: ${error.message}`);
  const now = Date.now();
  return (data ?? [])
    .filter((r) => r.access_token_enc && r.status !== "disconnected")
    .filter((r) => {
      if (onlyStaleMs == null) return true;
      // Never-synced or past the freshness horizon → due for a refresh.
      if (!r.last_sync_at) return true;
      return now - new Date(r.last_sync_at).getTime() > onlyStaleMs;
    })
    .map((r) => r.source)
    .filter(isSource);
}

async function syncOneSource(
  userId: string,
  source: Source,
): Promise<SourceSyncReport> {
  const adapter = getAdapter(source);
  const empty: UpsertCount = { inserted: 0, updated: 0 };
  try {
    const accessToken = await getValidAccessToken(userId, source);
    const [dailyWm, activityWm, bodyWm] = await Promise.all([
      getWatermark(userId, source, "daily"),
      getWatermark(userId, source, "activity"),
      getWatermark(userId, source, "body"),
    ]);

    const ctx: SyncContext = {
      accessToken,
      watermarks: { daily: dailyWm, activity: activityWm, body: bodyWm },
      until: new Date(),
      log: (msg) => console.log(`[sync:${userId}] ${msg}`),
    };

    const result = await adapter.syncSince(ctx);
    const daily = await upsertDailySummaries(userId, result.dailySummaries);
    const activities = await upsertActivities(userId, result.activities);
    const body = await upsertBodyMeasurements(
      userId,
      result.bodyMeasurements ?? [],
    );

    const nowStatus = "ok" as const;
    if (result.nextWatermarks.daily !== undefined) {
      await setSyncState(userId, source, "daily", {
        watermark: result.nextWatermarks.daily,
        lastStatus: nowStatus,
        lastMessage: `${daily.inserted} new / ${daily.updated} updated`,
      });
    }
    if (result.nextWatermarks.activity !== undefined) {
      await setSyncState(userId, source, "activity", {
        watermark: result.nextWatermarks.activity,
        lastStatus: nowStatus,
        lastMessage: `${activities.inserted} new / ${activities.updated} updated`,
      });
    }
    if (result.nextWatermarks.body !== undefined) {
      await setSyncState(userId, source, "body", {
        watermark: result.nextWatermarks.body,
        lastStatus: nowStatus,
        lastMessage: `${body.inserted} new / ${body.updated} updated`,
      });
    }
    await markSynced(userId, source);
    return { source, status: "ok", daily, activities, body };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = err instanceof ProviderAuthError ? "expired" : "error";
    await setConnectionStatus(userId, source, status, message).catch(() => {});
    await setSyncState(userId, source, "daily", {
      lastStatus: "error",
      lastMessage: message,
    }).catch(() => {});
    return {
      source,
      status: "error",
      daily: empty,
      activities: empty,
      body: empty,
      error: message,
    };
  }
}

/**
 * Sync one user across all (or the specified) connected sources. One source
 * failing does not abort the others (partial sync); dedup runs once at the end.
 */
export interface SyncOptions {
  /** Restrict to these sources (overrides discovery). */
  sources?: Source[];
  /** Only sync sources whose last successful sync is older than this many ms. */
  onlyStaleMs?: number;
}

export async function syncUser(
  userId: string,
  options: SyncOptions = {},
): Promise<SyncReport> {
  const targets =
    options.sources ?? (await connectedSources(userId, options.onlyStaleMs));
  const reports: SourceSyncReport[] = [];
  for (const source of targets) {
    reports.push(await syncOneSource(userId, source));
  }

  const duplicatesUpdated =
    reports.length > 0 ? await applyDedup(userId) : 0;

  // Rebuild the coach's deduped session groups so the same workout logged by two
  // devices counts once. Non-fatal: raw + dedup data is already saved.
  if (reports.length > 0) {
    try {
      invalidateContext(userId);
      await rebuildActivityGroups(userId);
      await enqueueProactivePrompts(userId);
    } catch (err) {
      console.error(`[sync:${userId}] coach group rebuild failed:`, err);
    }
  }

  // Recompute the cross-source derived layer once, after all sources land.
  // A failure here must not fail the sync — the raw data is already saved.
  if (reports.length > 0) {
    try {
      await computeDerived(userId);
      await generateDailyCoachNote(userId);
    } catch (err) {
      console.error(`[sync:${userId}] derived compute failed:`, err);
    }
  }

  const okCount = reports.filter((r) => r.status === "ok").length;
  const overall =
    reports.length === 0 || okCount === reports.length
      ? "ok"
      : okCount === 0
        ? "error"
        : "partial";

  return {
    ranAt: new Date().toISOString(),
    overall,
    sources: reports,
    duplicatesUpdated,
  };
}

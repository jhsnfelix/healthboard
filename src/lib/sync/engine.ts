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
  upsertDailySummaries,
  type UpsertCount,
} from "@/lib/normalized/store";
import { applyDedup } from "@/lib/normalized/dedup-apply";
import { ProviderAuthError } from "@/lib/providers/http";
import { isSource, type Source } from "@/lib/normalized/types";
import type { SyncContext } from "@/lib/providers/types";

export type SourceSyncStatus = "ok" | "error" | "skipped";

export interface SourceSyncReport {
  source: Source;
  status: SourceSyncStatus;
  daily: UpsertCount;
  activities: UpsertCount;
  error?: string;
}

export interface SyncReport {
  ranAt: string;
  overall: "ok" | "partial" | "error";
  sources: SourceSyncReport[];
  duplicatesUpdated: number;
}

/** Sources the user currently has tokens for (attempt sync on these). */
async function connectedSources(userId: string): Promise<Source[]> {
  const db = getAdminDb();
  const { data, error } = await db
    .from("provider_connection")
    .select("source, status, access_token_enc")
    .eq("user_id", userId);
  if (error) throw new Error(`connectedSources: ${error.message}`);
  return (data ?? [])
    .filter((r) => r.access_token_enc && r.status !== "disconnected")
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
    const [dailyWm, activityWm] = await Promise.all([
      getWatermark(userId, source, "daily"),
      getWatermark(userId, source, "activity"),
    ]);

    const ctx: SyncContext = {
      accessToken,
      watermarks: { daily: dailyWm, activity: activityWm },
      until: new Date(),
      log: (msg) => console.log(`[sync:${userId}] ${msg}`),
    };

    const result = await adapter.syncSince(ctx);
    const daily = await upsertDailySummaries(userId, result.dailySummaries);
    const activities = await upsertActivities(userId, result.activities);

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
    await markSynced(userId, source);
    return { source, status: "ok", daily, activities };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = err instanceof ProviderAuthError ? "expired" : "error";
    await setConnectionStatus(userId, source, status, message).catch(() => {});
    await setSyncState(userId, source, "daily", {
      lastStatus: "error",
      lastMessage: message,
    }).catch(() => {});
    return { source, status: "error", daily: empty, activities: empty, error: message };
  }
}

/**
 * Sync one user across all (or the specified) connected sources. One source
 * failing does not abort the others (partial sync); dedup runs once at the end.
 */
export async function syncUser(
  userId: string,
  sources?: Source[],
): Promise<SyncReport> {
  const targets = sources ?? (await connectedSources(userId));
  const reports: SourceSyncReport[] = [];
  for (const source of targets) {
    reports.push(await syncOneSource(userId, source));
  }

  const duplicatesUpdated =
    reports.length > 0 ? await applyDedup(userId) : 0;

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

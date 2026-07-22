import { z } from "zod";
import { serverEnv, oauthRedirectUri } from "@/lib/env";
import type {
  ProviderAdapter,
  SyncContext,
  SyncResult,
  TokenSet,
  Watermarks,
} from "@/lib/providers/types";
import {
  fetchWithRetry,
  getJson,
  ProviderHttpError,
} from "@/lib/providers/http";
import { subDays } from "@/lib/normalized/time";
import type { DailySummary, Activity } from "@/lib/normalized/types";
import {
  whoopCyclePage,
  whoopRecoveryPage,
  whoopSleepPage,
  whoopTokenResponse,
  whoopWorkoutPage,
  type WhoopCycle,
  type WhoopRecovery,
  type WhoopSleep,
} from "./schemas";
import { normalizeWhoopDaily, normalizeWhoopWorkout } from "./normalize";

const AUTH_URL = "https://api.prod.whoop.com/oauth/oauth2/auth";
const TOKEN_URL = "https://api.prod.whoop.com/oauth/oauth2/token";
const API = "https://api.prod.whoop.com/developer/v2";
const PAGE_LIMIT = 25; // WHOOP hard max.

// Re-fetch this far behind the watermark so records that were PENDING_SCORE on
// a previous run (and have since been scored) get picked up and updated.
const PENDING_LOOKBACK_DAYS = 7;
// How far back an initial sync reaches so trend charts have history.
const FIRST_SYNC_DAYS = 60;

const SCOPES = [
  "offline",
  "read:recovery",
  "read:cycles",
  "read:sleep",
  "read:workout",
  "read:profile",
  "read:body_measurement",
];

function tokenSetFrom(raw: unknown): TokenSet {
  const t = whoopTokenResponse.parse(raw);
  return {
    accessToken: t.access_token,
    refreshToken: t.refresh_token ?? null,
    expiresAt: t.expires_in ? Date.now() + t.expires_in * 1000 : null,
    scope: t.scope ?? null,
    raw,
  };
}

async function postForm(body: Record<string, string>): Promise<unknown> {
  const res = await fetchWithRetry(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body).toString(),
  });
  return res.json();
}

/** Walk WHOOP's `next_token` cursor pagination for one collection. */
async function fetchAll<T>(
  path: string,
  accessToken: string,
  params: Record<string, string>,
  page: z.ZodType<{ records: T[]; next_token?: string | null }>,
): Promise<T[]> {
  const out: T[] = [];
  let nextToken: string | undefined;
  do {
    const qs = new URLSearchParams({ ...params, limit: String(PAGE_LIMIT) });
    if (nextToken) qs.set("nextToken", nextToken);
    const json = await getJson(`${API}${path}?${qs.toString()}`, accessToken);
    const parsed = page.parse(json);
    out.push(...parsed.records);
    nextToken = parsed.next_token ?? undefined;
  } while (nextToken);
  return out;
}

export class WhoopAdapter implements ProviderAdapter {
  readonly source = "whoop" as const;
  readonly scopes = SCOPES;

  isConfigured(): boolean {
    const env = tryEnv();
    return Boolean(env?.WHOOP_CLIENT_ID && env?.WHOOP_CLIENT_SECRET);
  }

  authorizeUrl(state: string): string {
    const env = serverEnv();
    const qs = new URLSearchParams({
      client_id: env.WHOOP_CLIENT_ID!,
      redirect_uri: oauthRedirectUri("whoop"),
      response_type: "code",
      scope: SCOPES.join(" "),
      state,
    });
    return `${AUTH_URL}?${qs.toString()}`;
  }

  async exchangeCode(code: string): Promise<TokenSet> {
    const env = serverEnv();
    return tokenSetFrom(
      await postForm({
        grant_type: "authorization_code",
        code,
        redirect_uri: oauthRedirectUri("whoop"),
        client_id: env.WHOOP_CLIENT_ID!,
        client_secret: env.WHOOP_CLIENT_SECRET!,
      }),
    );
  }

  async refresh(refreshToken: string): Promise<TokenSet> {
    const env = serverEnv();
    return tokenSetFrom(
      await postForm({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        client_id: env.WHOOP_CLIENT_ID!,
        client_secret: env.WHOOP_CLIENT_SECRET!,
        scope: "offline",
      }),
    );
  }

  async syncSince(ctx: SyncContext): Promise<SyncResult> {
    const until = ctx.until;
    const dailyStart = startFrom(ctx.watermarks.daily, until);
    const activityStart = startFrom(ctx.watermarks.activity, until);
    // Leave `end` slightly in the future so an in-progress cycle (end=null)
    // whose start is "now" is never clipped by a tight upper bound.
    const rangeEnd = new Date(until.getTime() + 60_000).toISOString();
    const range = { start: dailyStart.toISOString(), end: rangeEnd };

    ctx.log(`WHOOP: fetching cycles/recovery/sleep since ${range.start}`);
    const [cyclesRaw, recoveries, sleeps] = await Promise.all([
      fetchAll<WhoopCycle>("/cycle", ctx.accessToken, range, whoopCyclePage),
      fetchAll<WhoopRecovery>(
        "/recovery",
        ctx.accessToken,
        range,
        whoopRecoveryPage,
      ),
      fetchAll<WhoopSleep>(
        "/activity/sleep",
        ctx.accessToken,
        range,
        whoopSleepPage,
      ),
    ]);

    // Belt-and-suspenders: collection filters can miss the open cycle; pull
    // the latest cycle explicitly and merge by id.
    const cycles = await mergeLatestCycle(ctx.accessToken, cyclesRaw);

    const recoveryByCycle = new Map(
      recoveries.map((r) => [String(r.cycle_id), r]),
    );
    const sleepById = new Map(sleeps.map((s) => [String(s.id), s]));
    // Non-nap sleeps keyed by start ms for cycle.start matching.
    const sleepByStartMs = new Map<number, WhoopSleep>();
    for (const s of sleeps) {
      if (s.nap) continue;
      sleepByStartMs.set(new Date(s.start).getTime(), s);
    }

    const dailySummaries: DailySummary[] = cycles.map((cycle) => {
      const recovery = recoveryByCycle.get(String(cycle.id));
      const sleep =
        (recovery?.sleep_id
          ? sleepById.get(String(recovery.sleep_id))
          : undefined) ?? sleepByStartMs.get(new Date(cycle.start).getTime());
      return normalizeWhoopDaily(cycle, recovery, sleep);
    });

    ctx.log(`WHOOP: fetching workouts since ${activityStart.toISOString()}`);
    const workouts = await fetchAll(
      "/activity/workout",
      ctx.accessToken,
      { start: activityStart.toISOString(), end: rangeEnd },
      whoopWorkoutPage,
    );
    const activities: Activity[] = workouts.map(normalizeWhoopWorkout);

    const nextWatermarks: Watermarks = {
      daily: until.toISOString(),
      activity: until.toISOString(),
    };
    ctx.log(
      `WHOOP: ${dailySummaries.length} day summaries, ${activities.length} workouts`,
    );
    return { dailySummaries, activities, nextWatermarks };
  }

  async revoke(accessToken: string): Promise<void> {
    try {
      await fetchWithRetry(`${API}/user/access`, {
        method: "DELETE",
        headers: { authorization: `Bearer ${accessToken}` },
      });
    } catch (err) {
      // Non-fatal: local disconnect proceeds even if remote revoke fails.
      if (!(err instanceof ProviderHttpError)) throw err;
    }
  }
}

function startFrom(watermark: string | null | undefined, until: Date): Date {
  if (!watermark) return subDays(until, FIRST_SYNC_DAYS);
  return subDays(new Date(watermark), PENDING_LOOKBACK_DAYS);
}

/** Ensure the open/latest cycle is present even if the ranged collection missed it. */
async function mergeLatestCycle(
  accessToken: string,
  cycles: WhoopCycle[],
): Promise<WhoopCycle[]> {
  try {
    const json = await getJson(`${API}/cycle?limit=1`, accessToken);
    const parsed = whoopCyclePage.parse(json);
    const latest = parsed.records[0];
    if (!latest) return cycles;
    const id = String(latest.id);
    if (cycles.some((c) => String(c.id) === id)) return cycles;
    return [...cycles, latest];
  } catch {
    return cycles;
  }
}

function tryEnv() {
  try {
    return serverEnv();
  } catch {
    return null;
  }
}

export const whoopAdapter = new WhoopAdapter();

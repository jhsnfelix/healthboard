import { z } from "zod";
import { serverEnv, oauthRedirectUri } from "@/lib/env";
import type {
  ProviderAdapter,
  SyncContext,
  SyncResult,
  TokenSet,
  Watermarks,
} from "@/lib/providers/types";
import { fetchWithRetry, getJson } from "@/lib/providers/http";
import { subDays } from "@/lib/normalized/time";
import type { Activity, DailySummary } from "@/lib/normalized/types";
import {
  ouraReadinessPage,
  ouraSleepPage,
  ouraSpo2Page,
  ouraTokenResponse,
  ouraWorkoutPage,
  type OuraReadiness,
  type OuraSleep,
  type OuraSpo2,
  type OuraWorkout,
} from "./schemas";
import { normalizeOuraDaily, normalizeOuraWorkout } from "./normalize";

const AUTH_URL = "https://cloud.ouraring.com/oauth/authorize";
const TOKEN_URL = "https://api.ouraring.com/oauth/token";
const API = "https://api.ouraring.com/v2/usercollection";
const FIRST_SYNC_DAYS = 60;
const LOOKBACK_DAYS = 2;

const SCOPES = ["personal", "daily", "heartrate", "workout", "spo2"];

function tokenSetFrom(raw: unknown): TokenSet {
  const t = ouraTokenResponse.parse(raw);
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

function dayString(d: Date): string {
  return d.toISOString().slice(0, 10);
}

async function fetchAll<T>(
  path: string,
  accessToken: string,
  startDate: string,
  endDate: string,
  page: z.ZodType<{ data: T[]; next_token?: string | null }>,
): Promise<T[]> {
  const out: T[] = [];
  let nextToken: string | undefined;
  do {
    const qs = new URLSearchParams({
      start_date: startDate,
      end_date: endDate,
    });
    if (nextToken) qs.set("next_token", nextToken);
    const json = await getJson(`${API}${path}?${qs.toString()}`, accessToken);
    const parsed = page.parse(json);
    out.push(...parsed.data);
    nextToken = parsed.next_token ?? undefined;
  } while (nextToken);
  return out;
}

export class OuraAdapter implements ProviderAdapter {
  readonly source = "oura" as const;
  readonly scopes = SCOPES;

  isConfigured(): boolean {
    const env = tryEnv();
    return Boolean(env?.OURA_CLIENT_ID && env?.OURA_CLIENT_SECRET);
  }

  authorizeUrl(state: string): string {
    const env = serverEnv();
    const qs = new URLSearchParams({
      response_type: "code",
      client_id: env.OURA_CLIENT_ID!,
      redirect_uri: oauthRedirectUri("oura"),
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
        redirect_uri: oauthRedirectUri("oura"),
        client_id: env.OURA_CLIENT_ID!,
        client_secret: env.OURA_CLIENT_SECRET!,
      }),
    );
  }

  async refresh(refreshToken: string): Promise<TokenSet> {
    const env = serverEnv();
    return tokenSetFrom(
      await postForm({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        client_id: env.OURA_CLIENT_ID!,
        client_secret: env.OURA_CLIENT_SECRET!,
      }),
    );
  }

  async syncSince(ctx: SyncContext): Promise<SyncResult> {
    const until = ctx.until;
    const dailyStart = startFrom(ctx.watermarks.daily, until);
    const activityStart = startFrom(ctx.watermarks.activity, until);
    const endDate = dayString(until);

    ctx.log(`Oura: fetching daily data since ${dayString(dailyStart)}`);
    const [readiness, sleep, spo2] = await Promise.all([
      fetchAll<OuraReadiness>(
        "/daily_readiness",
        ctx.accessToken,
        dayString(dailyStart),
        endDate,
        ouraReadinessPage,
      ),
      fetchAll<OuraSleep>(
        "/sleep",
        ctx.accessToken,
        dayString(dailyStart),
        endDate,
        ouraSleepPage,
      ),
      fetchAll<OuraSpo2>(
        "/daily_spo2",
        ctx.accessToken,
        dayString(dailyStart),
        endDate,
        ouraSpo2Page,
      ).catch(() => [] as OuraSpo2[]),
    ]);

    const readinessByDay = new Map(readiness.map((r) => [r.day, r]));
    const spo2ByDay = new Map(spo2.map((s) => [s.day, s]));
    const mainSleepByDay = pickMainSleepPerDay(sleep);

    const days = new Set<string>([
      ...readinessByDay.keys(),
      ...mainSleepByDay.keys(),
      ...spo2ByDay.keys(),
    ]);
    const dailySummaries: DailySummary[] = [...days].map((day) =>
      normalizeOuraDaily({
        day,
        readiness: readinessByDay.get(day),
        sleep: mainSleepByDay.get(day),
        spo2: spo2ByDay.get(day),
      }),
    );

    ctx.log(`Oura: fetching workouts since ${dayString(activityStart)}`);
    const workouts = await fetchAll<OuraWorkout>(
      "/workout",
      ctx.accessToken,
      dayString(activityStart),
      endDate,
      ouraWorkoutPage,
    );
    const activities: Activity[] = workouts.map(normalizeOuraWorkout);

    const nextWatermarks: Watermarks = {
      daily: until.toISOString(),
      activity: until.toISOString(),
    };
    ctx.log(
      `Oura: ${dailySummaries.length} day summaries, ${activities.length} workouts`,
    );
    return { dailySummaries, activities, nextWatermarks };
  }
}

/** Oura can log multiple sleep periods/day (naps); keep the longest as main. */
function pickMainSleepPerDay(sleeps: OuraSleep[]): Map<string, OuraSleep> {
  const byDay = new Map<string, OuraSleep>();
  for (const s of sleeps) {
    if (s.type && s.type !== "long_sleep" && s.type !== "sleep") {
      // still consider if nothing else, handled below
    }
    const existing = byDay.get(s.day);
    if (
      !existing ||
      (s.total_sleep_duration ?? 0) > (existing.total_sleep_duration ?? 0)
    ) {
      byDay.set(s.day, s);
    }
  }
  return byDay;
}

function startFrom(watermark: string | null | undefined, until: Date): Date {
  if (!watermark) return subDays(until, FIRST_SYNC_DAYS);
  return subDays(new Date(watermark), LOOKBACK_DAYS);
}

function tryEnv() {
  try {
    return serverEnv();
  } catch {
    return null;
  }
}

export const ouraAdapter = new OuraAdapter();

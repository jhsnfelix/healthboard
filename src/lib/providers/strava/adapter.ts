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
import type { Activity } from "@/lib/normalized/types";
import {
  stravaActivityList,
  stravaTokenResponse,
  type StravaActivity,
} from "./schemas";
import { normalizeStravaActivity } from "./normalize";

const AUTH_URL = "https://www.strava.com/oauth/authorize";
const TOKEN_URL = "https://www.strava.com/oauth/token";
const API = "https://www.strava.com/api/v3";
const PER_PAGE = 200; // Strava max; fewer requests = kinder to rate limits.
const FIRST_SYNC_DAYS = 60;
const LOOKBACK_DAYS = 1;

// read: profile; activity:read_all: private + public activities.
const SCOPES = ["read", "activity:read_all"];

function tokenSetFrom(raw: unknown): TokenSet {
  const t = stravaTokenResponse.parse(raw);
  const expiresAt = t.expires_at
    ? t.expires_at * 1000
    : t.expires_in
      ? Date.now() + t.expires_in * 1000
      : null;
  return {
    accessToken: t.access_token,
    refreshToken: t.refresh_token ?? null,
    expiresAt,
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

export class StravaAdapter implements ProviderAdapter {
  readonly source = "strava" as const;
  readonly scopes = SCOPES;

  isConfigured(): boolean {
    const env = tryEnv();
    return Boolean(env?.STRAVA_CLIENT_ID && env?.STRAVA_CLIENT_SECRET);
  }

  authorizeUrl(state: string): string {
    const env = serverEnv();
    const qs = new URLSearchParams({
      client_id: env.STRAVA_CLIENT_ID!,
      redirect_uri: oauthRedirectUri("strava"),
      response_type: "code",
      approval_prompt: "auto",
      scope: SCOPES.join(","),
      state,
    });
    return `${AUTH_URL}?${qs.toString()}`;
  }

  async exchangeCode(code: string): Promise<TokenSet> {
    const env = serverEnv();
    return tokenSetFrom(
      await postForm({
        client_id: env.STRAVA_CLIENT_ID!,
        client_secret: env.STRAVA_CLIENT_SECRET!,
        code,
        grant_type: "authorization_code",
      }),
    );
  }

  async refresh(refreshToken: string): Promise<TokenSet> {
    const env = serverEnv();
    return tokenSetFrom(
      await postForm({
        client_id: env.STRAVA_CLIENT_ID!,
        client_secret: env.STRAVA_CLIENT_SECRET!,
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      }),
    );
  }

  async syncSince(ctx: SyncContext): Promise<SyncResult> {
    const until = ctx.until;
    const start = ctx.watermarks.activity
      ? subDays(new Date(ctx.watermarks.activity), LOOKBACK_DAYS)
      : subDays(until, FIRST_SYNC_DAYS);
    const after = Math.floor(start.getTime() / 1000);
    const before = Math.floor(until.getTime() / 1000);

    ctx.log(`Strava: fetching activities after ${start.toISOString()}`);
    const collected: StravaActivity[] = [];
    let pageNum = 1;
    // Page through until a short page signals the end. Budget-friendly:
    // per_page=200 means even a busy 60-day window is a handful of requests.
    for (;;) {
      const qs = new URLSearchParams({
        after: String(after),
        before: String(before),
        page: String(pageNum),
        per_page: String(PER_PAGE),
      });
      const json = await getJson(
        `${API}/athlete/activities?${qs.toString()}`,
        ctx.accessToken,
      );
      const parsed = stravaActivityList.parse(json);
      collected.push(...parsed);
      if (parsed.length < PER_PAGE) break;
      pageNum++;
    }

    const activities: Activity[] = collected.map(normalizeStravaActivity);
    const nextWatermarks: Watermarks = { activity: until.toISOString() };
    ctx.log(`Strava: ${activities.length} activities`);
    // Strava has no recovery/sleep — no daily summaries.
    return { dailySummaries: [], activities, nextWatermarks };
  }
}

function tryEnv() {
  try {
    return serverEnv();
  } catch {
    return null;
  }
}

export const stravaAdapter = new StravaAdapter();

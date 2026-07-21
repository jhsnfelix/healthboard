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
  ProviderAuthError,
  ProviderHttpError,
} from "@/lib/providers/http";
import { subDays } from "@/lib/normalized/time";
import type { BodyMeasurement } from "@/lib/normalized/types";
import {
  MEAS_TYPE,
  withingsGetmeasResponse,
  withingsTokenResponse,
  type WithingsMeasureGroup,
} from "./schemas";
import { normalizeWithingsBody } from "./normalize";

const AUTH_URL = "https://account.withings.com/oauth2_user/authorize2";
const TOKEN_URL = "https://wbsapi.withings.net/v2/oauth2";
const MEASURE_URL = "https://wbsapi.withings.net/measure";

// Body composition changes slowly; pull a year on first sync so weight/fat
// trends are meaningful, then only fetch what changed after the watermark.
const FIRST_SYNC_DAYS = 365;
const LOOKBACK_DAYS = 7;

// Withings scopes: user.metrics covers body measurements (weight, fat, etc.).
const SCOPES = ["user.metrics"];

const MEASTYPES = Object.values(MEAS_TYPE).join(",");

function unixSec(d: Date): number {
  return Math.floor(d.getTime() / 1000);
}

/**
 * Withings signals errors via a non-zero `status` in an otherwise-200 body, so
 * the shared HTTP layer never sees them. Map an invalid/expired token (401) to
 * ProviderAuthError so the connection is flagged for reconnect; surface the
 * rest as generic provider errors.
 */
function assertOk(status: number, where: string): void {
  if (status === 0) return;
  const msg = `Withings ${where}: status ${status}`;
  if (status === 401) throw new ProviderAuthError(401, MEASURE_URL, msg);
  throw new ProviderHttpError(status === 601 ? 429 : 502, MEASURE_URL, msg);
}

async function postForm(
  url: string,
  body: Record<string, string>,
  accessToken?: string,
): Promise<unknown> {
  const headers: Record<string, string> = {
    "content-type": "application/x-www-form-urlencoded",
  };
  if (accessToken) headers.authorization = `Bearer ${accessToken}`;
  const res = await fetchWithRetry(url, {
    method: "POST",
    headers,
    body: new URLSearchParams(body).toString(),
  });
  return res.json();
}

function tokenSetFrom(raw: unknown): TokenSet {
  const parsed = withingsTokenResponse.parse(raw);
  assertOk(parsed.status, "token");
  const b = parsed.body;
  if (!b) {
    throw new ProviderHttpError(502, TOKEN_URL, "Withings token: empty body");
  }
  return {
    accessToken: b.access_token,
    refreshToken: b.refresh_token ?? null,
    expiresAt: b.expires_in ? Date.now() + b.expires_in * 1000 : null,
    scope: b.scope ?? null,
    raw,
  };
}

export class WithingsAdapter implements ProviderAdapter {
  readonly source = "withings" as const;
  readonly scopes = SCOPES;

  isConfigured(): boolean {
    const env = tryEnv();
    return Boolean(env?.WITHINGS_CLIENT_ID && env?.WITHINGS_CLIENT_SECRET);
  }

  authorizeUrl(state: string): string {
    const env = serverEnv();
    const qs = new URLSearchParams({
      response_type: "code",
      client_id: env.WITHINGS_CLIENT_ID!,
      redirect_uri: oauthRedirectUri("withings"),
      scope: SCOPES.join(","),
      state,
    });
    return `${AUTH_URL}?${qs.toString()}`;
  }

  async exchangeCode(code: string): Promise<TokenSet> {
    const env = serverEnv();
    return tokenSetFrom(
      await postForm(TOKEN_URL, {
        action: "requesttoken",
        grant_type: "authorization_code",
        client_id: env.WITHINGS_CLIENT_ID!,
        client_secret: env.WITHINGS_CLIENT_SECRET!,
        code,
        redirect_uri: oauthRedirectUri("withings"),
      }),
    );
  }

  async refresh(refreshToken: string): Promise<TokenSet> {
    const env = serverEnv();
    return tokenSetFrom(
      await postForm(TOKEN_URL, {
        action: "requesttoken",
        grant_type: "refresh_token",
        client_id: env.WITHINGS_CLIENT_ID!,
        client_secret: env.WITHINGS_CLIENT_SECRET!,
        refresh_token: refreshToken,
      }),
    );
  }

  async syncSince(ctx: SyncContext): Promise<SyncResult> {
    const until = ctx.until;
    const watermark = ctx.watermarks.body;
    const start = watermark
      ? subDays(new Date(watermark), LOOKBACK_DAYS)
      : subDays(until, FIRST_SYNC_DAYS);

    ctx.log(`Withings: fetching body measurements since ${start.toISOString()}`);
    const groups = await this.fetchAllMeasures(ctx.accessToken, start, until);
    const bodyMeasurements: BodyMeasurement[] = groups.map(normalizeWithingsBody);

    ctx.log(`Withings: ${bodyMeasurements.length} body measurements`);
    const nextWatermarks: Watermarks = { body: until.toISOString() };
    return {
      dailySummaries: [],
      activities: [],
      bodyMeasurements,
      nextWatermarks,
    };
  }

  /** Walk Withings' offset/`more` pagination for the measure collection. */
  private async fetchAllMeasures(
    accessToken: string,
    start: Date,
    end: Date,
  ): Promise<WithingsMeasureGroup[]> {
    const out: WithingsMeasureGroup[] = [];
    let offset = 0;
    // `category=1` = real measurements (excludes user-set objectives).
    for (;;) {
      const json = await postForm(
        MEASURE_URL,
        {
          action: "getmeas",
          meastypes: MEASTYPES,
          category: "1",
          startdate: String(unixSec(start)),
          enddate: String(unixSec(end)),
          offset: String(offset),
        },
        accessToken,
      );
      const parsed = withingsGetmeasResponse.parse(json);
      assertOk(parsed.status, "getmeas");
      const body = parsed.body;
      if (!body) break;
      out.push(...body.measuregrps);
      if (body.more === 1 && body.offset != null && body.offset !== offset) {
        offset = body.offset;
      } else {
        break;
      }
    }
    return out;
  }

  async revoke(): Promise<void> {
    // Withings' revoke requires a signed request (HMAC over client_id+nonce)
    // rather than a bearer call; disconnect clears local tokens regardless, so
    // we skip the remote revoke instead of issuing an unsigned, failing call.
  }
}

function tryEnv() {
  try {
    return serverEnv();
  } catch {
    return null;
  }
}

export const withingsAdapter = new WithingsAdapter();

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// serverEnv() requires these; set before importing adapters that read env.
beforeEach(() => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role";
  process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 1).toString("base64");
  process.env.WHOOP_CLIENT_ID = "whoop-id";
  process.env.WHOOP_CLIENT_SECRET = "whoop-secret";
  process.env.STRAVA_CLIENT_ID = "strava-id";
  process.env.STRAVA_CLIENT_SECRET = "strava-secret";
});

afterEach(() => vi.restoreAllMocks());

function jsonRes(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

describe("token refresh flow", () => {
  it("WHOOP refresh parses tokens and posts the refresh grant", async () => {
    const { whoopAdapter } = await import("./whoop/adapter");
    const fetchMock = vi.fn().mockResolvedValue(
      jsonRes({
        access_token: "new-access",
        refresh_token: "rotated-refresh",
        expires_in: 3600,
        scope: "offline read:recovery",
        token_type: "bearer",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const before = Date.now();
    const tokens = await whoopAdapter.refresh("old-refresh");

    expect(tokens.accessToken).toBe("new-access");
    expect(tokens.refreshToken).toBe("rotated-refresh");
    expect(tokens.expiresAt).toBeGreaterThanOrEqual(before + 3600 * 1000 - 50);

    const [, init] = fetchMock.mock.calls[0]!;
    const body = String((init as RequestInit).body);
    expect(body).toContain("grant_type=refresh_token");
    expect(body).toContain("refresh_token=old-refresh");
  });

  it("Strava refresh rotates the refresh token and maps expires_at (epoch s)", async () => {
    const { stravaAdapter } = await import("./strava/adapter");
    const expiresAt = Math.floor(Date.now() / 1000) + 21600;
    const fetchMock = vi.fn().mockResolvedValue(
      jsonRes({
        token_type: "Bearer",
        access_token: "sa-access",
        refresh_token: "sa-rotated",
        expires_at: expiresAt,
        expires_in: 21600,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const tokens = await stravaAdapter.refresh("sa-old");
    expect(tokens.accessToken).toBe("sa-access");
    expect(tokens.refreshToken).toBe("sa-rotated");
    expect(tokens.expiresAt).toBe(expiresAt * 1000);
  });
});

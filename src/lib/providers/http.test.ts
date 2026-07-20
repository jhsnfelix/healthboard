import { afterEach, describe, expect, it, vi } from "vitest";
import {
  backoffDelayMs,
  fetchWithRetry,
  ProviderAuthError,
  ProviderHttpError,
} from "./http";

function res(
  status: number,
  body = "",
  headers: Record<string, string> = {},
): Response {
  return new Response(body, { status, headers });
}

afterEach(() => vi.restoreAllMocks());

describe("backoffDelayMs", () => {
  it("honors Retry-After when present", () => {
    const d = backoffDelayMs(0, 5, {
      baseDelayMs: 500,
      maxDelayMs: 60000,
      random: () => 0,
    });
    expect(d).toBe(5000);
  });

  it("grows exponentially and caps at maxDelayMs", () => {
    const opts = { baseDelayMs: 500, maxDelayMs: 4000, random: () => 0 };
    expect(backoffDelayMs(0, null, opts)).toBe(500);
    expect(backoffDelayMs(1, null, opts)).toBe(1000);
    expect(backoffDelayMs(2, null, opts)).toBe(2000);
    expect(backoffDelayMs(10, null, opts)).toBe(4000); // capped
  });
});

describe("fetchWithRetry", () => {
  it("retries on 429 then succeeds", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(res(429, "slow down", { "retry-after": "0" }))
      .mockResolvedValueOnce(res(200, "ok"));
    vi.stubGlobal("fetch", fetchMock);

    const sleep = vi.fn().mockResolvedValue(undefined);
    const r = await fetchWithRetry("https://x", {}, { sleep, random: () => 0 });
    expect(r.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it("retries on 500 up to maxRetries then throws ProviderHttpError", async () => {
    const fetchMock = vi.fn().mockResolvedValue(res(500, "boom"));
    vi.stubGlobal("fetch", fetchMock);
    const sleep = vi.fn().mockResolvedValue(undefined);

    await expect(
      fetchWithRetry("https://x", {}, { sleep, maxRetries: 2, random: () => 0 }),
    ).rejects.toBeInstanceOf(ProviderHttpError);
    expect(fetchMock).toHaveBeenCalledTimes(3); // initial + 2 retries
  });

  it("throws ProviderAuthError on 401 without retrying", async () => {
    const fetchMock = vi.fn().mockResolvedValue(res(401, "nope"));
    vi.stubGlobal("fetch", fetchMock);
    const sleep = vi.fn().mockResolvedValue(undefined);

    await expect(
      fetchWithRetry("https://x", {}, { sleep }),
    ).rejects.toBeInstanceOf(ProviderAuthError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });
});

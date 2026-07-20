/**
 * Shared HTTP utilities for provider adapters: typed errors, exponential
 * backoff with jitter, and honoring `Retry-After` on 429/5xx. Centralized so
 * every adapter gets identical, well-tested retry behavior (spec: "share
 * pagination/backoff utilities").
 */

export class ProviderHttpError extends Error {
  constructor(
    readonly status: number,
    readonly url: string,
    readonly body: string,
  ) {
    super(`HTTP ${status} for ${url}: ${body.slice(0, 500)}`);
    this.name = "ProviderHttpError";
  }
}

/** Auth failed in a non-retryable way (401/403) — connection likely revoked. */
export class ProviderAuthError extends ProviderHttpError {
  constructor(status: number, url: string, body: string) {
    super(status, url, body);
    this.name = "ProviderAuthError";
  }
}

export interface RetryOptions {
  maxRetries?: number;
  /** Base delay in ms for exponential backoff. */
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** Injectable sleeper for deterministic tests. */
  sleep?: (ms: number) => Promise<void>;
  /** Injectable jitter [0,1) for deterministic tests. */
  random?: () => number;
}

const defaultSleep = (ms: number) =>
  new Promise<void>((r) => setTimeout(r, ms));

export function backoffDelayMs(
  attempt: number,
  retryAfterSec: number | null,
  opts: Required<Pick<RetryOptions, "baseDelayMs" | "maxDelayMs">> & {
    random: () => number;
  },
): number {
  if (retryAfterSec != null && retryAfterSec >= 0) {
    return Math.min(retryAfterSec * 1000, opts.maxDelayMs);
  }
  const exp = opts.baseDelayMs * 2 ** attempt;
  const jitter = exp * 0.25 * opts.random();
  return Math.min(exp + jitter, opts.maxDelayMs);
}

function parseRetryAfter(res: Response): number | null {
  const h = res.headers.get("retry-after");
  if (!h) return null;
  const asNum = Number(h);
  if (!Number.isNaN(asNum)) return asNum;
  const asDate = Date.parse(h);
  if (!Number.isNaN(asDate)) {
    return Math.max(0, Math.round((asDate - Date.now()) / 1000));
  }
  return null;
}

/**
 * fetch() with retry on 429 and 5xx. Throws {@link ProviderAuthError} on
 * 401/403 (non-retryable) and {@link ProviderHttpError} on other 4xx or after
 * exhausting retries. Returns the raw Response on success (2xx).
 */
export async function fetchWithRetry(
  input: string,
  init: RequestInit,
  options: RetryOptions = {},
): Promise<Response> {
  const maxRetries = options.maxRetries ?? 4;
  const baseDelayMs = options.baseDelayMs ?? 500;
  const maxDelayMs = options.maxDelayMs ?? 60_000;
  const sleep = options.sleep ?? defaultSleep;
  const random = options.random ?? Math.random;

  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    let res: Response;
    try {
      res = await fetch(input, init);
    } catch (networkErr) {
      // Transient network failure: back off and retry.
      lastErr = networkErr;
      if (attempt === maxRetries) throw networkErr;
      await sleep(
        backoffDelayMs(attempt, null, { baseDelayMs, maxDelayMs, random }),
      );
      continue;
    }

    if (res.ok) return res;

    if (res.status === 401 || res.status === 403) {
      throw new ProviderAuthError(res.status, input, await safeText(res));
    }

    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable || attempt === maxRetries) {
      throw new ProviderHttpError(res.status, input, await safeText(res));
    }

    const retryAfter = parseRetryAfter(res);
    await sleep(
      backoffDelayMs(attempt, retryAfter, { baseDelayMs, maxDelayMs, random }),
    );
  }
  // Unreachable, but satisfies the type checker.
  throw lastErr ?? new Error("fetchWithRetry: exhausted retries");
}

async function safeText(res: Response): Promise<string> {
  try {
    return await res.text();
  } catch {
    return "<no body>";
  }
}

/** JSON GET with retry + bearer auth, returning parsed (untyped) JSON. */
export async function getJson(
  url: string,
  accessToken: string,
  options?: RetryOptions,
): Promise<unknown> {
  const res = await fetchWithRetry(
    url,
    {
      method: "GET",
      headers: {
        authorization: `Bearer ${accessToken}`,
        accept: "application/json",
      },
    },
    options,
  );
  return res.json();
}

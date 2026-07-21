import type {
  Activity,
  BodyMeasurement,
  DailySummary,
  Datatype,
  Source,
} from "@/lib/normalized/types";

/**
 * The provider contract. Every source is wrapped behind this interface so the
 * sync engine and UI never touch a provider's response shape. Adding a source
 * (a future Apple Health device-bridge or a Lifesum file-import) means writing
 * one more adapter, nothing else.
 */

/** OAuth token material returned by a provider's token endpoint. */
export interface TokenSet {
  accessToken: string;
  refreshToken: string | null;
  /** Epoch milliseconds when the access token expires, if known. */
  expiresAt: number | null;
  scope: string | null;
  /** Original token response for debugging / re-normalization. */
  raw: unknown;
}

/** Per-datatype watermark (ISO timestamp) the engine advances after each sync. */
export type Watermarks = Partial<Record<Datatype, string | null>>;

export interface SyncContext {
  /** A valid, already-refreshed access token. */
  accessToken: string;
  /** Current watermarks; adapter fetches only newer data where supported. */
  watermarks: Watermarks;
  /** Upper bound for this sync run (defaults to now). */
  until: Date;
  /**
   * Provider-agnostic logger for progress lines. Kept minimal so adapters
   * don't depend on a logging framework.
   */
  log: (msg: string) => void;
}

export interface SyncResult {
  dailySummaries: DailySummary[];
  activities: Activity[];
  /** Body-composition snapshots (Withings). Omitted by sources without them. */
  bodyMeasurements?: BodyMeasurement[];
  /** New watermarks to persist (only for datatypes this run advanced). */
  nextWatermarks: Watermarks;
}

export interface ProviderAdapter {
  readonly source: Source;
  /** OAuth scopes this adapter requests. */
  readonly scopes: string[];

  /** True only when the provider's client id/secret are configured. */
  isConfigured(): boolean;

  /** Build the provider's OAuth authorization URL for the consent redirect. */
  authorizeUrl(state: string): string;

  /** Exchange an authorization code for tokens (called from the callback). */
  exchangeCode(code: string): Promise<TokenSet>;

  /** Refresh an access token. Some providers rotate the refresh token too. */
  refresh(refreshToken: string): Promise<TokenSet>;

  /** Fetch + normalize everything new since the watermarks. Idempotent. */
  syncSince(ctx: SyncContext): Promise<SyncResult>;

  /**
   * Best-effort remote revoke on disconnect (e.g. WHOOP DELETE /v2/user/access).
   * Resolves even if the provider has no revoke endpoint.
   */
  revoke?(accessToken: string): Promise<void>;
}

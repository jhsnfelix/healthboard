/**
 * Hand-authored database types mirroring supabase/migrations/0001_init.sql.
 *
 * We author these by hand (rather than only generating them) so the codebase
 * stays strictly typed even before the remote project exists. Once the project
 * is live, `supabase gen types` can regenerate/verify these.
 */

export type ConnectionStatus =
  | "connected"
  | "expired"
  | "error"
  | "disconnected";
export type SyncRunStatus = "ok" | "partial" | "error";

export type ProviderConnectionRow = {
  id: string;
  user_id: string;
  source: string;
  status: ConnectionStatus;
  access_token_enc: string | null;
  refresh_token_enc: string | null;
  access_token_expires_at: string | null;
  scope: string | null;
  provider_user_id: string | null;
  last_error: string | null;
  last_sync_at: string | null;
  created_at: string;
  updated_at: string;
}

export type SyncStateRow = {
  user_id: string;
  source: string;
  datatype: string;
  watermark: string | null;
  last_sync_at: string | null;
  last_status: SyncRunStatus | null;
  last_message: string | null;
  created_at: string;
  updated_at: string;
}

export type DailySummaryRow = {
  id: string;
  user_id: string;
  source: string;
  summary_date: string;
  source_id: string | null;
  recovery_score: number | null;
  hrv_ms: number | null;
  resting_hr: number | null;
  sleep_duration_sec: number | null;
  sleep_light_sec: number | null;
  sleep_deep_sec: number | null;
  sleep_rem_sec: number | null;
  sleep_awake_sec: number | null;
  sleep_efficiency_pct: number | null;
  strain: number | null;
  respiratory_rate: number | null;
  spo2: number | null;
  skin_temp_c: number | null;
  tz_offset_minutes: number | null;
  score_pending: boolean;
  raw_payload: unknown;
  created_at: string;
  updated_at: string;
}

export type ActivityRow = {
  id: string;
  user_id: string;
  source: string;
  source_id: string;
  sport_type: string | null;
  start_time: string;
  end_time: string | null;
  duration_sec: number | null;
  distance_m: number | null;
  avg_hr: number | null;
  max_hr: number | null;
  calories_kcal: number | null;
  kilojoules: number | null;
  strain: number | null;
  hr_zones: unknown;
  tz_offset_minutes: number | null;
  is_duplicate: boolean;
  is_primary: boolean;
  duplicate_of: string | null;
  raw_payload: unknown;
  created_at: string;
  updated_at: string;
}

export type UserSettingsRow = {
  user_id: string;
  source_priority: string[];
  created_at: string;
  updated_at: string;
}

type Mutable<T> = {
  Row: T;
  Insert: Partial<T>;
  Update: Partial<T>;
  Relationships: [];
};

export interface Database {
  public: {
    Tables: {
      provider_connection: Mutable<ProviderConnectionRow>;
      sync_state: Mutable<SyncStateRow>;
      daily_summary: Mutable<DailySummaryRow>;
      activity: Mutable<ActivityRow>;
      user_settings: Mutable<UserSettingsRow>;
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

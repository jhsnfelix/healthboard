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
  load_model: LoadModelValue | null;
  is_duplicate: boolean;
  is_primary: boolean;
  duplicate_of: string | null;
  raw_payload: unknown;
  created_at: string;
  updated_at: string;
}

export type BodyMeasurementRow = {
  id: string;
  user_id: string;
  source: string;
  source_id: string;
  measured_at: string;
  weight_kg: number | null;
  fat_mass_kg: number | null;
  fat_free_mass_kg: number | null;
  fat_ratio_pct: number | null;
  muscle_mass_kg: number | null;
  bone_mass_kg: number | null;
  hydration_kg: number | null;
  visceral_fat: number | null;
  bmr_kcal: number | null;
  metabolic_age: number | null;
  muscle_ratio_pct: number | null;
  height_m: number | null;
  pulse_bpm: number | null;
  note: string | null;
  tz_offset_minutes: number | null;
  raw_payload: unknown;
  created_at: string;
  updated_at: string;
}

export type BodyCircumferenceRow = {
  id: string;
  user_id: string;
  source: string;
  source_id: string;
  measured_at: string;
  waist_cm: number | null;
  chest_cm: number | null;
  hips_cm: number | null;
  neck_cm: number | null;
  left_arm_cm: number | null;
  right_arm_cm: number | null;
  left_thigh_cm: number | null;
  right_thigh_cm: number | null;
  tz_offset_minutes: number | null;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export type DerivedFlag = {
  type: string;
  severity: "info" | "warn" | "alert";
  message: string;
};

export type DerivedInsight = {
  type: string;
  message: string;
  detail?: string;
};

export type DerivedDailyRow = {
  id: string;
  user_id: string;
  day: string;
  readiness: number | null;
  readiness_sentence: string | null;
  headline: string | null;
  recovery: number | null;
  recovery_baseline: number | null;
  hrv_ms: number | null;
  hrv_baseline: number | null;
  rhr: number | null;
  rhr_baseline: number | null;
  sleep_hours: number | null;
  sleep_baseline: number | null;
  strain: number | null;
  training_load: number | null;
  load_acute: number | null;
  load_chronic: number | null;
  acwr: number | null;
  weight_kg: number | null;
  weight_ewma: number | null;
  body_fat_pct: number | null;
  body_fat_ewma: number | null;
  flags: DerivedFlag[];
  insights: DerivedInsight[];
  created_at: string;
  updated_at: string;
}

export type UserSettingsRow = {
  user_id: string;
  source_priority: string[];
  created_at: string;
  updated_at: string;
}

// ---------------------------------------------------------------------------
// AI Coach (v3)
// ---------------------------------------------------------------------------

export type LoadModelValue =
  | "endurance"
  | "intermittent"
  | "strength"
  | "skill_low_load";

export type ActivityGroupRow = {
  id: string;
  user_id: string;
  start_time: string;
  end_time: string | null;
  sport_type: string | null;
  sport_family: string | null;
  load_model: LoadModelValue | null;
  primary_activity_id: string;
  member_ids: string[];
  source_count: number;
  dedup_confidence: "high" | "low";
  prompted_at: string | null;
  created_at: string;
  updated_at: string;
};

export type SessionFlag = {
  type: string;
  label: string;
};

export type SessionLogRow = {
  id: string;
  user_id: string;
  activity_group_id: string | null;
  raw_text: string | null;
  rpe: number | null;
  rpe_estimate: number | null;
  flags: SessionFlag[];
  sentiment: "positive" | "neutral" | "negative" | null;
  source: "text" | "taps";
  extraction_confidence: number | null;
  user_overrides: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

export type CoachPromptRow = {
  id: string;
  user_id: string;
  activity_group_id: string;
  status: "pending" | "answered" | "dismissed" | "skipped" | "expired";
  kind: "feel" | "one_or_two";
  question: string;
  created_at: string;
  updated_at: string;
};

export type CoachSettingsRow = {
  user_id: string;
  max_prompts_per_day: number;
  quiet_hours_start: number;
  quiet_hours_end: number;
  tz_offset_minutes: number;
  created_at: string;
  updated_at: string;
};

export type PlanSession = {
  day: string;
  sport_family: string;
  intensity: "easy" | "moderate" | "hard" | "rest";
  duration_min: number | null;
  notes: string | null;
};

export type TrainingPlanRow = {
  id: string;
  user_id: string;
  active_version: number;
  created_at: string;
  updated_at: string;
};

export type TrainingPlanVersionRow = {
  id: string;
  plan_id: string;
  user_id: string;
  version: number;
  sessions: PlanSession[];
  created_by: "user" | "coach";
  note: string | null;
  created_at: string;
};

export type PlanChange = {
  day: string;
  action: "add" | "modify" | "remove";
  session: PlanSession | null;
  reason: string;
};

export type Citation = {
  kind: "kb" | "activity" | "metric" | "plan";
  ref: string;
};

export type PlanProposalRow = {
  id: string;
  user_id: string;
  status: "pending" | "approved" | "rejected" | "expired";
  summary: string;
  changes: PlanChange[];
  citations: Citation[];
  evidence_tier: "established" | "reasonable" | "speculative" | null;
  applied_version: number | null;
  created_at: string;
  updated_at: string;
};

export type EvidenceTier = "established" | "reasonable" | "speculative";

export type KbEntryRow = {
  id: string;
  slug: string;
  title: string;
  body: string;
  evidence_tier: EvidenceTier;
  tags: string[];
  user_id: string | null;
  created_at: string;
  updated_at: string;
};

export type CoachChatMessageRow = {
  id: string;
  user_id: string;
  role: "user" | "assistant" | "system";
  content: string;
  turn: unknown;
  /** Athlete rating of an assistant turn: 1 = up, -1 = down, null = none. */
  feedback: number | null;
  created_at: string;
};

export type CoachDailyNoteRow = {
  user_id: string;
  day: string;
  note: string | null;
  evidence_tier: EvidenceTier | null;
  created_at: string;
  updated_at: string;
};

export type CoachContextRow = {
  user_id: string;
  summary: string | null;
  updated_at: string;
};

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
      body_measurement: Mutable<BodyMeasurementRow>;
      body_circumference: Mutable<BodyCircumferenceRow>;
      derived_daily: Mutable<DerivedDailyRow>;
      user_settings: Mutable<UserSettingsRow>;
      activity_group: Mutable<ActivityGroupRow>;
      session_log: Mutable<SessionLogRow>;
      coach_prompt: Mutable<CoachPromptRow>;
      coach_settings: Mutable<CoachSettingsRow>;
      training_plan: Mutable<TrainingPlanRow>;
      training_plan_version: Mutable<TrainingPlanVersionRow>;
      plan_proposal: Mutable<PlanProposalRow>;
      kb_entry: Mutable<KbEntryRow>;
      coach_chat_message: Mutable<CoachChatMessageRow>;
      coach_daily_note: Mutable<CoachDailyNoteRow>;
      coach_athlete_context: Mutable<CoachContextRow>;
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

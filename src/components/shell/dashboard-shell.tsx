"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Source } from "@/lib/normalized/types";
import type {
  BodyMeasurementRow,
  DailySummaryRow,
  DerivedDailyRow,
  EvidenceTier,
  TrainingPlanVersionRow,
} from "@/lib/db/types";
import type {
  BodySnapshot,
  BodyTrendPoint,
  ConnectionView,
  DerivedSeriesPoint,
  PromptContext,
  RecentDay,
  TrendPoint,
} from "@/lib/queries/dashboard";
import type { ActivityRow } from "@/lib/db/types";
import { BriefingHeader, type SyncStatus } from "@/components/briefing-header";
import { DailyBriefing } from "@/components/daily-briefing";
import { DayCard } from "@/components/day-card";
import { BodyCard } from "@/components/body-card";
import { TrendCharts } from "@/components/trend-charts";
import { BodyVolumeChart } from "@/components/body-volume-chart";
import { HistoryRail } from "@/components/history-rail";
import { ActivityFeed } from "@/components/activity-feed";
import { CoachChat } from "@/components/coach-chat";
import { LogSessionSheet } from "@/components/log-session-sheet";
import { PlanTab } from "@/components/shell/plan-tab";
import { YouTab } from "@/components/shell/you-tab";
import { BottomTabBar, type TabId } from "@/components/shell/bottom-tab-bar";
import { CoachFab } from "@/components/shell/coach-fab";
import { useCoachOpenListener } from "@/components/coach-open";

export interface ShellData {
  email?: string | null;
  greetingName: string;
  briefing: DerivedDailyRow | null;
  derivedSeries: DerivedSeriesPoint[];
  calendarToday: string;
  coachNote: { note: string | null; evidence_tier: EvidenceTier | null } | null;
  connections: ConnectionView[];
  configured: Source[];
  connectedSources: Source[];
  focusDate: string;
  focusLabel: string;
  focusSummaries: DailySummaryRow[];
  lastSyncBySource: Partial<Record<Source, string | null>>;
  showBody: boolean;
  bodySnapshot: BodySnapshot;
  bodyTrend: BodyTrendPoint[];
  trends: TrendPoint[];
  activities: ActivityRow[];
  recentDays: RecentDay[];
  planVersion: TrainingPlanVersionRow | null;
  latestBody: BodyMeasurementRow | null;
  logContext: PromptContext | null;
  pendingCount: number;
  hasConnection: boolean;
}

const STALE_MS = 24 * 60 * 60 * 1000;

/**
 * Client dashboard shell: renders the active tab, a bottom tab bar, and the
 * Coach FAB, and owns the stale-triggered auto-sync so its status can drive the
 * header dot (replacing the old floating sync pill). Presentation only — all
 * data arrives precomputed from the server page.
 */
export function DashboardShell(data: ShellData) {
  const router = useRouter();
  const [tab, setTab] = useState<TabId>("today");
  const [coachOpen, setCoachOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const autoOpenedFor = useRef<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() =>
    data.connections.some(
      (c) =>
        c.status !== "disconnected" &&
        (c.lastSyncAt == null ||
          Date.now() - new Date(c.lastSyncAt).getTime() > STALE_MS),
    )
      ? "stale"
      : "idle",
  );
  const ran = useRef(false);

  useEffect(() => {
    if (!data.hasConnection || ran.current) return;
    ran.current = true;
    let cancelled = false;
    setSyncStatus("syncing");
    fetch("/api/sync?mode=auto", { method: "POST" })
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => {
        if (cancelled) return;
        if (res && !res.skipped) router.refresh();
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setSyncStatus("idle");
      });
    return () => {
      cancelled = true;
    };
  }, [data.hasConnection, router]);

  const openCoachPanel = useCallback(() => setCoachOpen(true), []);
  useCoachOpenListener(openCoachPanel);

  // Auto-open the log sheet once when a fresh "feel" prompt arrives.
  const logCtx = data.logContext;
  useEffect(() => {
    if (
      logCtx &&
      logCtx.kind === "feel" &&
      autoOpenedFor.current !== logCtx.promptId
    ) {
      autoOpenedFor.current = logCtx.promptId;
      setLogOpen(true);
    }
  }, [logCtx]);

  return (
    <div className="relative mx-auto min-h-screen w-full max-w-[480px] px-4 pb-28 pt-3">
      {tab === "today" ? (
        <>
          <BriefingHeader name={data.greetingName} syncStatus={syncStatus} />
          <DailyBriefing
            briefing={data.briefing}
            series={data.derivedSeries}
            calendarToday={data.calendarToday}
            coachNote={data.coachNote}
            connectedSources={data.connectedSources}
          />
          <div className="mt-6 space-y-4">
            <DayCard
              date={data.focusDate}
              summaries={data.focusSummaries}
              lastSyncBySource={data.lastSyncBySource}
              label={data.focusLabel}
            />
            <ActivityFeed activities={data.activities.slice(0, 8)} />
          </div>
        </>
      ) : null}

      {tab === "trends" ? (
        <div className="space-y-4 pt-2">
          <h1 className="mb-1 px-0.5 font-sans text-[22px] font-black tracking-[-0.02em] text-text">
            Trends
          </h1>
          <TrendCharts points={data.trends} />
          {data.showBody ? (
            <>
              <BodyCard snapshot={data.bodySnapshot} trend={data.bodyTrend} />
              <div className="min-w-0 rounded-card border border-line bg-surface p-4">
                <BodyVolumeChart points={data.derivedSeries} />
              </div>
            </>
          ) : null}
          <HistoryRail days={data.recentDays} />
        </div>
      ) : null}

      {tab === "plan" ? <PlanTab version={data.planVersion} /> : null}

      {tab === "you" ? (
        <YouTab
          email={data.email}
          connections={data.connections}
          configured={data.configured}
        />
      ) : null}

      {/* Bottom controls: column-aligned FAB above the tab bar. */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40">
        <div className="relative mx-auto max-w-[480px]">
          <CoachFab
            count={data.pendingCount}
            onClick={() => setCoachOpen(true)}
          />
          <BottomTabBar active={tab} onChange={setTab} />
        </div>
      </div>

      <CoachChat
        open={coachOpen}
        onClose={() => setCoachOpen(false)}
        scopeSources={data.connectedSources.length}
        scopeDays={data.derivedSeries.length}
      />

      <LogSessionSheet
        open={logOpen}
        onClose={() => setLogOpen(false)}
        context={data.logContext}
      />
    </div>
  );
}

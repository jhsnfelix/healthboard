import { Activity } from "lucide-react";
import { isSupabaseConfigured, requireUser } from "@/lib/auth";
import { configuredAdapters } from "@/lib/providers/registry";
import { type Source } from "@/lib/normalized/types";
import {
  getBodySnapshot,
  getBodyTrendSeries,
  getConnections,
  getDerivedBriefing,
  getDerivedSeries,
  getLatestSummaryDate,
  getRecentActivities,
  getRecentDays,
  getSummariesForDate,
  getTrendSeries,
} from "@/lib/queries/dashboard";
import { getCoachDailyNote } from "@/lib/coach/note";
import { getPendingPrompts } from "@/lib/coach/prompting";
import { getPendingProposals } from "@/lib/coach/plan";
import { TopBar } from "@/components/top-bar";
import { DailyBriefing } from "@/components/daily-briefing";
import { CoachChat } from "@/components/coach-chat";
import { AutoSync } from "@/components/auto-sync";
import { DayCard } from "@/components/day-card";
import { BodyCard } from "@/components/body-card";
import { ConnectionPanel } from "@/components/connection-panel";
import { ActivityFeed } from "@/components/activity-feed";
import { TrendCharts } from "@/components/trend-charts";
import { HistoryRail } from "@/components/history-rail";

// Always render fresh from the local DB (fast — no provider calls on this path).
export const dynamic = "force-dynamic";

interface CoachSurfaces {
  note: { note: string | null; evidence_tier: "established" | "reasonable" | "speculative" | null } | null;
  badge: number;
}

/** Coach reads for the dashboard, resilient to a pre-migration database. */
async function loadCoachSurfaces(
  userId: string,
  calendarToday: string,
  briefingDay: string | null,
): Promise<CoachSurfaces> {
  try {
    const [noteToday, noteFocus, prompts, proposals] = await Promise.all([
      getCoachDailyNote(userId, calendarToday),
      briefingDay && briefingDay !== calendarToday
        ? getCoachDailyNote(userId, briefingDay)
        : Promise.resolve(null),
      getPendingPrompts(userId),
      getPendingProposals(userId),
    ]);
    return {
      note: noteToday ?? noteFocus,
      badge: prompts.length + proposals.length,
    };
  } catch {
    // Coach tables not migrated yet — the rest of the dashboard still renders.
    return { note: null, badge: 0 };
  }
}

function SetupNotice() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="max-w-lg rounded-xl border border-border bg-panel p-6">
        <div className="mb-3 flex items-center gap-2">
          <Activity size={20} className="text-accent" />
          <h1 className="text-lg font-semibold text-text">Fitness Hub</h1>
        </div>
        <p className="text-sm text-text-dim">
          Supabase isn&apos;t configured yet. Copy{" "}
          <code className="font-mono text-text">.env.example</code> to{" "}
          <code className="font-mono text-text">.env.local</code>, fill in your
          project URL/keys and the token encryption key, run the migration in{" "}
          <code className="font-mono text-text">supabase/migrations</code>, then
          reload.
        </p>
      </div>
    </main>
  );
}

export default async function DashboardPage() {
  if (!isSupabaseConfigured()) return <SetupNotice />;

  const user = await requireUser();

  const [
    connections,
    latestDate,
    trends,
    activities,
    recentDays,
    bodySnapshot,
    bodyTrend,
    briefing,
    derivedSeries,
  ] = await Promise.all([
    getConnections(),
    getLatestSummaryDate(),
    getTrendSeries(90),
    getRecentActivities(40),
    getRecentDays(30),
    getBodySnapshot(),
    getBodyTrendSeries(180),
    getDerivedBriefing(),
    getDerivedSeries(90),
  ]);

  const summaries = latestDate ? await getSummariesForDate(latestDate) : [];
  const configured = configuredAdapters().map((a) => a.source);
  const lastSyncBySource: Partial<Record<Source, string | null>> = {};
  for (const c of connections) lastSyncBySource[c.source] = c.lastSyncAt;

  // Prefer the briefing's day so Details matches the synthesized report; fall
  // back to the newest stored summary when the derived layer hasn't run yet.
  const calendarToday = new Date().toISOString().slice(0, 10);
  const focusDate = briefing?.day ?? latestDate ?? calendarToday;
  const focusSummaries =
    focusDate === latestDate
      ? summaries
      : focusDate
        ? await getSummariesForDate(focusDate)
        : [];
  const showBody =
    bodySnapshot.latest != null || configured.includes("withings");
  const hasConnection = connections.some((c) => c.status !== "disconnected");

  // Coach surfaces: today's note for the briefing + pending-item badge count.
  // Degrades gracefully when the coach tables haven't been migrated yet.
  const coach = await loadCoachSurfaces(
    user.id,
    calendarToday,
    briefing?.day ?? null,
  );

  return (
    <div className="min-h-screen w-full max-w-[100vw] overflow-x-hidden">
      <TopBar email={user.email} />
      <main className="mx-auto w-full max-w-7xl space-y-5 overflow-x-hidden px-3 py-4 sm:space-y-6 sm:px-6 sm:py-6">
        <DailyBriefing
          briefing={briefing}
          series={derivedSeries}
          calendarToday={calendarToday}
          coachNote={coach.note}
        />

        <div className="flex items-center gap-3 pt-1">
          <span className="text-xs uppercase tracking-widest text-text-faint">
            Details
          </span>
          <span className="h-px flex-1 bg-border" />
        </div>

        <DayCard
          date={focusDate}
          summaries={focusSummaries}
          lastSyncBySource={lastSyncBySource}
          label={focusDate === calendarToday ? "Today" : "Latest day"}
        />

        {showBody ? (
          <BodyCard snapshot={bodySnapshot} trend={bodyTrend} />
        ) : null}

        <div className="grid min-w-0 gap-5 lg:grid-cols-3">
          <div className="min-w-0 space-y-5 lg:col-span-2">
            <TrendCharts points={trends} />
            <ActivityFeed activities={activities} />
          </div>
          <div className="min-w-0 space-y-5">
            <ConnectionPanel
              connections={connections}
              configured={configured}
            />
            <HistoryRail days={recentDays} />
          </div>
        </div>
      </main>
      <AutoSync enabled={hasConnection} />
      <CoachChat pendingCount={coach.badge} />
    </div>
  );
}

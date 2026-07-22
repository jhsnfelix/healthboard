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
  getPromptContext,
  getRecentDays,
  getSummariesForDate,
  getTrendSeries,
  type PromptContext,
} from "@/lib/queries/dashboard";
import { getCoachDailyNote } from "@/lib/coach/note";
import { getPendingPrompts } from "@/lib/coach/prompting";
import { getPendingProposals, getActivePlanVersion } from "@/lib/coach/plan";
import type { EvidenceTier, TrainingPlanVersionRow } from "@/lib/db/types";
import { DashboardShell } from "@/components/shell/dashboard-shell";

// Always render fresh from the local DB (fast — no provider calls on this path).
export const dynamic = "force-dynamic";

interface CoachSurfaces {
  note: { note: string | null; evidence_tier: EvidenceTier | null } | null;
  badge: number;
  planVersion: TrainingPlanVersionRow | null;
  logContext: PromptContext | null;
}

/** Coach reads for the dashboard, resilient to a pre-migration database. */
async function loadCoachSurfaces(
  userId: string,
  calendarToday: string,
  briefingDay: string | null,
): Promise<CoachSurfaces> {
  try {
    const [noteToday, noteFocus, prompts, proposals, planVersion] =
      await Promise.all([
        getCoachDailyNote(userId, calendarToday),
        briefingDay && briefingDay !== calendarToday
          ? getCoachDailyNote(userId, briefingDay)
          : Promise.resolve(null),
        getPendingPrompts(userId),
        getPendingProposals(userId),
        getActivePlanVersion(userId).catch(() => null),
      ]);
    // Surface the freshest pending "feel" prompt in the Log-session sheet.
    const feelPrompt = prompts.find((p) => p.kind === "feel");
    const logContext = feelPrompt
      ? await getPromptContext(feelPrompt.id)
      : null;
    return {
      note: noteToday ?? noteFocus,
      badge: prompts.length + proposals.length,
      planVersion,
      logContext,
    };
  } catch {
    // Coach tables not migrated yet — the rest of the dashboard still renders.
    return { note: null, badge: 0, planVersion: null, logContext: null };
  }
}

/** Derive a display name from the email local-part (no name field exists). */
function nameFromEmail(email?: string | null): string {
  const local = email?.split("@")[0] ?? "there";
  const first = local.split(/[.\-_]/)[0] ?? local;
  return first.charAt(0).toUpperCase() + first.slice(1);
}

function SetupNotice() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="max-w-lg rounded-card border border-line bg-surface p-6">
        <div className="mb-3 flex items-center gap-2">
          <Activity size={20} className="text-accent" />
          <h1 className="text-lg font-semibold text-text">Fitness Hub</h1>
        </div>
        <p className="text-sm text-muted">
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
  const connectedSources = connections
    .filter((c) => c.status !== "disconnected")
    .map((c) => c.source);
  const hasConnection = connectedSources.length > 0;

  const coach = await loadCoachSurfaces(
    user.id,
    calendarToday,
    briefing?.day ?? null,
  );

  return (
    <DashboardShell
      email={user.email}
      greetingName={nameFromEmail(user.email)}
      briefing={briefing}
      derivedSeries={derivedSeries}
      calendarToday={calendarToday}
      coachNote={coach.note}
      connections={connections}
      configured={configured}
      connectedSources={connectedSources}
      focusDate={focusDate}
      focusLabel={focusDate === calendarToday ? "Today" : "Latest day"}
      focusSummaries={focusSummaries}
      lastSyncBySource={lastSyncBySource}
      showBody={showBody}
      bodySnapshot={bodySnapshot}
      bodyTrend={bodyTrend}
      trends={trends}
      activities={activities}
      recentDays={recentDays}
      planVersion={coach.planVersion}
      latestBody={bodySnapshot.latest}
      logContext={coach.logContext}
      pendingCount={coach.badge}
      hasConnection={hasConnection}
    />
  );
}

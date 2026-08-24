import { Activity } from "lucide-react";
import { isSupabaseConfigured, requireUser } from "@/lib/auth";
import { configuredAdapters } from "@/lib/providers/registry";
import { type Source } from "@/lib/normalized/types";
import {
  getBodySnapshot,
  getBodyTrendSeries,
  getCircumferenceSeries,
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
import {
  expireStalePrompts,
  getPendingPromptsWithContext,
  type PendingPromptView,
} from "@/lib/coach/prompting";
import { getPendingProposals, getActivePlanVersion } from "@/lib/coach/plan";
import type { EvidenceTier, TrainingPlanVersionRow } from "@/lib/db/types";
import { DashboardShell } from "@/components/shell/dashboard-shell";

// Always render fresh from the local DB (fast — no provider calls on this path).
export const dynamic = "force-dynamic";

// Only auto-open the "how did that go?" sheet for a session that just happened.
// Anything older waits quietly in the Inbox tab instead of spamming on open.
const AUTO_PROMPT_MAX_AGE_MS = 3 * 60 * 60 * 1000;

interface CoachSurfaces {
  note: { note: string | null; evidence_tier: EvidenceTier | null } | null;
  notifications: PendingPromptView[];
  notificationCount: number;
  proposalCount: number;
  planVersion: TrainingPlanVersionRow | null;
  logContext: PromptContext | null;
}

/** Whether a prompt's session is recent enough to interrupt with the sheet. */
function isFresh(p: PendingPromptView): boolean {
  const end = p.endTime ?? p.startTime;
  if (!end) return false;
  return Date.now() - new Date(end).getTime() <= AUTO_PROMPT_MAX_AGE_MS;
}

/** Coach reads for the dashboard, resilient to a pre-migration database. */
async function loadCoachSurfaces(
  userId: string,
  calendarToday: string,
  briefingDay: string | null,
): Promise<CoachSurfaces> {
  try {
    // Age out anything past the capture window before reading the inbox.
    await expireStalePrompts(userId).catch(() => {});

    const [noteToday, noteFocus, prompts, proposals, planVersion] =
      await Promise.all([
        getCoachDailyNote(userId, calendarToday),
        briefingDay && briefingDay !== calendarToday
          ? getCoachDailyNote(userId, briefingDay)
          : Promise.resolve(null),
        getPendingPromptsWithContext(userId),
        getPendingProposals(userId),
        getActivePlanVersion(userId).catch(() => null),
      ]);

    // Auto-open the sheet only for the freshest still-recent "feel" prompt;
    // the full backlog is surfaced in the Notifications tab.
    const freshFeel = prompts.find((p) => p.kind === "feel" && isFresh(p));
    const logContext = freshFeel
      ? await getPromptContext(freshFeel.id)
      : null;

    return {
      note: noteToday ?? noteFocus,
      notifications: prompts,
      notificationCount: prompts.length,
      proposalCount: proposals.length,
      planVersion,
      logContext,
    };
  } catch {
    // Coach tables not migrated yet — the rest of the dashboard still renders.
    return {
      note: null,
      notifications: [],
      notificationCount: 0,
      proposalCount: 0,
      planVersion: null,
      logContext: null,
    };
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
    bodyCircumference,
    briefing,
    derivedSeries,
  ] = await Promise.all([
    getConnections(),
    getLatestSummaryDate(),
    getTrendSeries(90),
    getRecentActivities(40),
    getRecentDays(30),
    getBodySnapshot(),
    // Two years so the yearly average view has history; the panel buckets these
    // client-side, so the wider window is a cheap payload.
    getBodyTrendSeries(730),
    getCircumferenceSeries(730),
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
      bodyCircumference={bodyCircumference}
      trends={trends}
      activities={activities}
      recentDays={recentDays}
      planVersion={coach.planVersion}
      latestBody={bodySnapshot.latest}
      logContext={coach.logContext}
      notifications={coach.notifications}
      notificationCount={coach.notificationCount}
      pendingCount={coach.proposalCount}
      hasConnection={hasConnection}
    />
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { type Source } from "@/lib/normalized/types";
import {
  getActivitiesForDate,
  getConnections,
  getSummariesForDate,
} from "@/lib/queries/dashboard";
import { TopBar } from "@/components/top-bar";
import { DayCard } from "@/components/day-card";
import { ActivityFeed } from "@/components/activity-feed";

export const dynamic = "force-dynamic";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export default async function DayDetailPage({
  params,
}: {
  params: Promise<{ date: string }>;
}) {
  const { date } = await params;
  if (!DATE_RE.test(date)) notFound();

  const user = await requireUser();
  const [summaries, activities, connections] = await Promise.all([
    getSummariesForDate(date),
    getActivitiesForDate(date),
    getConnections(),
  ]);

  const lastSyncBySource: Partial<Record<Source, string | null>> = {};
  for (const c of connections) lastSyncBySource[c.source] = c.lastSyncAt;

  return (
    <div className="min-h-screen w-full max-w-[100vw] overflow-x-hidden">
      <TopBar email={user.email} />
      <main className="mx-auto w-full max-w-5xl space-y-5 overflow-x-hidden px-3 py-4 sm:px-6 sm:py-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm text-text-dim transition-colors hover:text-text"
        >
          <ArrowLeft size={15} /> Back to today
        </Link>

        <DayCard
          date={date}
          summaries={summaries}
          lastSyncBySource={lastSyncBySource}
          label="Day breakdown"
          showDetailLink={false}
        />

        <ActivityFeed
          activities={activities}
          title="Activities this day"
        />
      </main>
    </div>
  );
}

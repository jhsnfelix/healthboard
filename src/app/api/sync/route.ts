import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { syncUser, SYNC_FRESHNESS_MS } from "@/lib/sync/engine";

export const maxDuration = 60;

/**
 * On-demand sync for the signed-in user. Never called on the render path.
 *
 * `?mode=auto` is the stale-triggered variant fired on page load: it only syncs
 * sources past the freshness horizon (fresh ones are skipped, so we don't hammer
 * provider APIs), and returns `{ skipped: true }` when nothing was due.
 */
export async function POST(request: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const mode = new URL(request.url).searchParams.get("mode");
  const options = mode === "auto" ? { onlyStaleMs: SYNC_FRESHNESS_MS } : {};

  try {
    const report = await syncUser(user.id, options);
    if (report.sources.length === 0) {
      return NextResponse.json({ skipped: true, ...report });
    }
    return NextResponse.json(report);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "sync failed" },
      { status: 500 },
    );
  }
}

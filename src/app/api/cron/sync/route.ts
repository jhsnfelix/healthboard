import { NextResponse, type NextRequest } from "next/server";
import { getAdminDb } from "@/lib/db/server";
import { serverEnv } from "@/lib/env";
import { syncUser } from "@/lib/sync/engine";

export const maxDuration = 300;

/**
 * Scheduled sync for ALL users with active connections. Protected by
 * SYNC_CRON_SECRET (Bearer header or ?secret=). Point a cron job (Vercel Cron,
 * a VPS crontab hitting this URL, etc.) at it every 1-3 hours.
 */
export async function GET(request: NextRequest) {
  return run(request);
}
export async function POST(request: NextRequest) {
  return run(request);
}

async function run(request: NextRequest) {
  const secret = serverEnv().SYNC_CRON_SECRET;
  if (secret) {
    const auth = request.headers.get("authorization");
    const qsSecret = new URL(request.url).searchParams.get("secret");
    const provided = auth?.replace(/^Bearer\s+/i, "") ?? qsSecret;
    if (provided !== secret) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
  }

  const db = getAdminDb();
  const { data, error } = await db
    .from("provider_connection")
    .select("user_id")
    .neq("status", "disconnected");
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const userIds = [...new Set((data ?? []).map((r) => r.user_id))];
  const results = [];
  for (const userId of userIds) {
    try {
      const report = await syncUser(userId);
      results.push({ userId, overall: report.overall });
    } catch (err) {
      results.push({
        userId,
        overall: "error",
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return NextResponse.json({ ranAt: new Date().toISOString(), results });
}

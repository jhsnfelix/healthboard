import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { syncUser } from "@/lib/sync/engine";

export const maxDuration = 60;

/** On-demand sync for the signed-in user. Never called on the render path. */
export async function POST() {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  try {
    const report = await syncUser(user.id);
    return NextResponse.json(report);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "sync failed" },
      { status: 500 },
    );
  }
}

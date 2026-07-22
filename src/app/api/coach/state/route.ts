import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { getCoachState } from "@/lib/coach/state";

export const dynamic = "force-dynamic";

/** Hydrate the chat panel: history + pending prompts + pending proposals. */
export async function GET() {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const state = await getCoachState(user.id);
    return NextResponse.json(state);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "failed" },
      { status: 500 },
    );
  }
}

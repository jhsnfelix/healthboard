import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { getAdminDb } from "@/lib/db/server";
import { applyProposal } from "@/lib/coach/plan";

/**
 * Approve a pending proposal: apply its changes as a NEW plan version (versioned,
 * reversible) and mark the proposal approved with the version it produced.
 */
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id } = await params;
  const db = getAdminDb();

  const { data: proposal, error } = await db
    .from("plan_proposal")
    .select("*")
    .eq("user_id", user.id)
    .eq("id", id)
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!proposal) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (proposal.status !== "pending") {
    return NextResponse.json({ error: `proposal already ${proposal.status}` }, { status: 409 });
  }

  try {
    const version = await applyProposal(user.id, proposal);
    await db
      .from("plan_proposal")
      .update({ status: "approved", applied_version: version })
      .eq("id", id)
      .eq("user_id", user.id);
    return NextResponse.json({ ok: true, appliedVersion: version });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "approve failed" },
      { status: 500 },
    );
  }
}

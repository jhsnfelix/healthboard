import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { getAdminDb } from "@/lib/db/server";

/** Reject a pending proposal (status only; no plan version is created). */
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id } = await params;
  const db = getAdminDb();
  const { error } = await db
    .from("plan_proposal")
    .update({ status: "rejected" })
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("status", "pending");
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

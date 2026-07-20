import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { disconnect } from "@/lib/connections/service";
import { isSource } from "@/lib/normalized/types";

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ source: string }> },
) {
  const { source } = await params;
  if (!isSource(source)) {
    return NextResponse.json({ error: "unknown source" }, { status: 404 });
  }
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  await disconnect(user.id, source);
  return NextResponse.json({ ok: true });
}

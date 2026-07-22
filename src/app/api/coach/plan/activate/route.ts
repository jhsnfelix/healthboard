import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/auth";
import { activateVersion } from "@/lib/coach/plan";

const bodySchema = z.object({ version: z.number().int().positive() });

/** Re-activate a prior plan version (rollback / redo). */
export async function POST(request: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid request" }, { status: 400 });
  }

  try {
    await activateVersion(user.id, parsed.data.version);
    return NextResponse.json({ ok: true, activeVersion: parsed.data.version });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "activate failed" },
      { status: 500 },
    );
  }
}

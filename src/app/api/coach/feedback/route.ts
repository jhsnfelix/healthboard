import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/auth";
import { getAdminDb } from "@/lib/db/server";

const bodySchema = z.object({
  messageId: z.string().uuid(),
  rating: z.enum(["up", "down"]),
});

/** Record thumbs up/down on an assistant message. Feeds future coaching turns. */
export async function POST(request: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid request" }, { status: 400 });
  }

  const db = getAdminDb();
  const { error } = await db
    .from("coach_chat_message")
    .update({ feedback: parsed.data.rating === "up" ? 1 : -1 })
    .eq("id", parsed.data.messageId)
    .eq("user_id", user.id)
    .eq("role", "assistant");
  if (error) {
    // Column not migrated yet (0009) — don't hard-fail the UI.
    return NextResponse.json({ ok: false, deferred: true });
  }
  return NextResponse.json({ ok: true });
}

import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { handleChatMessage, RateLimitError } from "@/lib/coach/chat";
import { chatRequestSchema } from "@/lib/coach/schema";

export const maxDuration = 60;

/** Send a message to the coach. Returns the structured turn + any proposals. */
export async function POST(request: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = chatRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid request" }, { status: 400 });
  }

  try {
    const result = await handleChatMessage(user.id, parsed.data.message);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof RateLimitError) {
      return NextResponse.json({ error: err.message }, { status: 429 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "chat failed" },
      { status: 500 },
    );
  }
}

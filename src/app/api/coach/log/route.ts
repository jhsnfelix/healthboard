import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { createSessionLog } from "@/lib/coach/logging";
import { logRequestSchema } from "@/lib/coach/schema";

export const maxDuration = 30;

/**
 * Log a subjective session (tap RPE/flags or free text). Free text runs a cheap
 * extraction pass; low confidence returns a clarifying question the UI surfaces.
 */
export async function POST(request: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }
  const parsed = logRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid request", issues: parsed.error.issues },
      { status: 400 },
    );
  }
  if (parsed.data.source === "text" && !parsed.data.raw_text) {
    return NextResponse.json(
      { error: "raw_text required for text logs" },
      { status: 400 },
    );
  }

  try {
    const result = await createSessionLog(user.id, parsed.data);
    return NextResponse.json({
      log: result.log,
      clarifyingQuestion: result.clarifyingQuestion,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "log failed" },
      { status: 500 },
    );
  }
}

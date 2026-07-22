import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/auth";
import { addUserKbEntry, searchKb } from "@/lib/coach/kb";

const createSchema = z.object({
  slug: z
    .string()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9-]+$/, "slug must be lowercase kebab-case"),
  title: z.string().min(1).max(120),
  body: z.string().min(1).max(2000),
  evidence_tier: z.enum(["established", "reasonable", "speculative"]),
  tags: z.array(z.string().max(40)).max(12).default([]),
});

/** List (search) the caller's visible KB entries. */
export async function GET(request: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const q = new URL(request.url).searchParams.get("q") ?? "";
  const entries = await searchKb(user.id, q, 50);
  return NextResponse.json({ entries });
}

/** Add a personal KB entry the coach may then cite. */
export async function POST(request: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid request", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  try {
    const entry = await addUserKbEntry(user.id, parsed.data);
    return NextResponse.json({ entry });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "create failed" },
      { status: 500 },
    );
  }
}

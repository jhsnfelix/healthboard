import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { getUser } from "@/lib/auth";
import { getAdapter } from "@/lib/providers/registry";
import { isSource } from "@/lib/normalized/types";

const STATE_COOKIE = "fh_oauth_state";

/** Kick off a provider OAuth flow: set a CSRF state cookie, then redirect. */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ source: string }> },
) {
  const { origin } = new URL(request.url);
  const { source } = await params;
  if (!isSource(source)) {
    return NextResponse.json({ error: "unknown source" }, { status: 404 });
  }

  const user = await getUser();
  if (!user) return NextResponse.redirect(`${origin}/login`);

  const adapter = getAdapter(source);
  if (!adapter.isConfigured()) {
    return NextResponse.redirect(`${origin}/?error=not_configured`);
  }

  const state = `${source}.${randomUUID()}`;
  const store = await cookies();
  store.set(STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });

  return NextResponse.redirect(adapter.authorizeUrl(state));
}

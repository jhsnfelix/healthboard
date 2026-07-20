import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { getUser } from "@/lib/auth";
import { getAdapter } from "@/lib/providers/registry";
import { saveTokens, setConnectionStatus } from "@/lib/connections/service";
import { isSource } from "@/lib/normalized/types";

const STATE_COOKIE = "fh_oauth_state";

/** OAuth redirect target: verify state, exchange code, store encrypted tokens. */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ source: string }> },
) {
  const { origin, searchParams } = new URL(request.url);
  const { source } = await params;
  if (!isSource(source)) {
    return NextResponse.json({ error: "unknown source" }, { status: 404 });
  }

  const user = await getUser();
  if (!user) return NextResponse.redirect(`${origin}/login`);

  const providerError = searchParams.get("error");
  if (providerError) {
    return NextResponse.redirect(
      `${origin}/?error=${encodeURIComponent(providerError)}`,
    );
  }

  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const store = await cookies();
  const expectedState = store.get(STATE_COOKIE)?.value;
  store.delete(STATE_COOKIE);

  if (!code || !state || !expectedState || state !== expectedState) {
    return NextResponse.redirect(`${origin}/?error=oauth_state_mismatch`);
  }

  const adapter = getAdapter(source);
  try {
    const tokens = await adapter.exchangeCode(code);
    await saveTokens(user.id, source, tokens);
  } catch (err) {
    await setConnectionStatus(
      user.id,
      source,
      "error",
      err instanceof Error ? err.message : String(err),
    ).catch(() => {});
    return NextResponse.redirect(`${origin}/?error=token_exchange_failed`);
  }

  return NextResponse.redirect(`${origin}/?connected=${source}`);
}

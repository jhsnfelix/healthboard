import { type NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { AUTH_COOKIE_OPTIONS } from "@/lib/db/cookies";

/**
 * Refreshes the Supabase auth session cookie on navigation so Server
 * Components always see a valid session, and gates unauthenticated page
 * requests to /login (preserving the intended destination in ?next=). Skips
 * work when env isn't configured (so the app still boots before the DB is
 * wired). This is the Next.js 16 "proxy" convention (formerly middleware).
 */
export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return NextResponse.next();

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, anon, {
    cookieOptions: AUTH_COOKIE_OPTIONS,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        for (const { name, value } of toSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of toSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });
  // Must run before the response is committed so a refreshed token is written
  // back to the cookie; otherwise the next request refreshes again.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname, search } = request.nextUrl;
  if (!user && isProtectedPath(pathname)) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname + search);
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

/**
 * Page routes that require a session. API routes answer with 401 on their own
 * (redirecting them to an HTML login page would break fetches), and the login
 * and auth-callback routes must stay reachable while signed out.
 */
function isProtectedPath(pathname: string): boolean {
  if (pathname.startsWith("/api")) return false;
  if (pathname === "/login") return false;
  if (pathname.startsWith("/auth")) return false;
  return true;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};

import type { CookieOptions } from "@supabase/ssr";

/**
 * Auth-cookie options shared by every Supabase client factory (server, browser,
 * and proxy). They MUST be identical across all three: a refreshed session
 * cookie only overwrites the old one when name/path/sameSite match, so any
 * divergence causes duplicate cookies and surprise sign-outs.
 *
 * `maxAge` matches the library's ~400-day default (the browser cap) so the
 * session survives app restarts; `secure` is on in production so the cookie
 * rides only over HTTPS (required for installed/PWA contexts).
 */
export const AUTH_COOKIE_OPTIONS: CookieOptions = {
  path: "/",
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  maxAge: 400 * 24 * 60 * 60,
};

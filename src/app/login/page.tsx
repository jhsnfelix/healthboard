"use client";
import { useState } from "react";
import { Activity, Lock, Mail } from "lucide-react";
import { getBrowserDb } from "@/lib/db/browser";
import { clientEnv } from "@/lib/env";

type Method = "password" | "magic";

/**
 * Where to land after sign-in: the proxy's `?next=` value when it's a safe
 * same-origin path, otherwise the dashboard. Guards against open-redirects
 * (protocol-relative `//host` or absolute URLs).
 */
function nextDestination(): string {
  if (typeof window === "undefined") return "/";
  const raw = new URLSearchParams(window.location.search).get("next");
  if (raw && raw.startsWith("/") && !raw.startsWith("//")) return raw;
  return "/";
}

export default function LoginPage() {
  const configured = Boolean(
    clientEnv.NEXT_PUBLIC_SUPABASE_URL &&
      clientEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
  const [method, setMethod] = useState<Method>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<
    "idle" | "working" | "sent" | "error"
  >("idle");
  const [error, setError] = useState<string | null>(null);

  async function signInWithPassword(e: React.FormEvent) {
    e.preventDefault();
    setStatus("working");
    setError(null);
    try {
      const { error } = await getBrowserDb().auth.signInWithPassword({
        email,
        password,
      });
      if (error) throw error;
      // Full navigation so the SSR layer picks up the freshly-set auth cookie.
      window.location.assign(nextDestination());
    } catch (err) {
      setStatus("error");
      setError(err instanceof Error ? err.message : "Sign-in failed");
    }
  }

  async function sendMagicLink(e: React.FormEvent) {
    e.preventDefault();
    setStatus("working");
    setError(null);
    try {
      const callback = new URL(
        "/auth/callback",
        clientEnv.NEXT_PUBLIC_APP_URL,
      );
      callback.searchParams.set("next", nextDestination());
      const { error } = await getBrowserDb().auth.signInWithOtp({
        email,
        options: { emailRedirectTo: callback.toString() },
      });
      if (error) throw error;
      setStatus("sent");
    } catch (err) {
      setStatus("error");
      setError(err instanceof Error ? err.message : "Failed to send link");
    }
  }

  function switchMethod(next: Method) {
    setMethod(next);
    setStatus("idle");
    setError(null);
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-border-strong bg-panel">
            <Activity size={22} className="text-accent" />
          </div>
          <h1 className="text-xl font-semibold text-text">
            Your day, all sources
          </h1>
          <p className="mt-1 text-sm text-text-dim">
            Recovery, sleep, and training from every device — one view.
          </p>
        </div>

        {!configured ? (
          <div className="rounded-lg border border-warn/40 bg-warn/10 p-4 text-sm text-warn">
            Supabase isn&apos;t configured yet. Add{" "}
            <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
            <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to{" "}
            <code className="font-mono">.env.local</code>.
          </div>
        ) : status === "sent" ? (
          <div className="rounded-lg border border-good/40 bg-good/10 p-4 text-center text-sm text-good">
            Check your inbox — we sent a magic sign-in link to{" "}
            <span className="font-medium">{email}</span>.
          </div>
        ) : (
          <div className="rounded-xl border border-border bg-panel p-5">
            <div className="mb-4 grid grid-cols-2 gap-1 rounded-lg border border-border bg-panel-2 p-1">
              <button
                type="button"
                onClick={() => switchMethod("password")}
                className={`cursor-pointer rounded-md py-1.5 text-xs font-medium transition-colors ${
                  method === "password"
                    ? "bg-accent text-bg"
                    : "text-text-dim hover:text-text"
                }`}
              >
                Password
              </button>
              <button
                type="button"
                onClick={() => switchMethod("magic")}
                className={`cursor-pointer rounded-md py-1.5 text-xs font-medium transition-colors ${
                  method === "magic"
                    ? "bg-accent text-bg"
                    : "text-text-dim hover:text-text"
                }`}
              >
                Magic link
              </button>
            </div>

            <form
              onSubmit={
                method === "password" ? signInWithPassword : sendMagicLink
              }
            >
              <label
                htmlFor="email"
                className="mb-1.5 block text-xs uppercase tracking-wide text-text-faint"
              >
                Email
              </label>
              <div className="relative">
                <Mail
                  size={16}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-faint"
                />
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-md border border-border bg-panel-2 py-2 pl-9 pr-3 text-sm text-text outline-none transition-colors focus:border-accent"
                />
              </div>

              {method === "password" ? (
                <>
                  <label
                    htmlFor="password"
                    className="mb-1.5 mt-4 block text-xs uppercase tracking-wide text-text-faint"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Lock
                      size={16}
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-faint"
                    />
                    <input
                      id="password"
                      type="password"
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-md border border-border bg-panel-2 py-2 pl-9 pr-3 text-sm text-text outline-none transition-colors focus:border-accent"
                    />
                  </div>
                </>
              ) : null}

              {error ? <p className="mt-2 text-xs text-bad">{error}</p> : null}

              <button
                type="submit"
                disabled={status === "working"}
                className="mt-4 w-full cursor-pointer rounded-md bg-accent py-2 text-sm font-medium text-bg transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                {status === "working"
                  ? method === "password"
                    ? "Signing in…"
                    : "Sending…"
                  : method === "password"
                    ? "Sign in"
                    : "Send magic link"}
              </button>
            </form>
          </div>
        )}
      </div>
    </main>
  );
}

"use client";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { getBrowserDb } from "@/lib/db/browser";

export function SignOutButton() {
  const router = useRouter();
  async function signOut() {
    await getBrowserDb().auth.signOut();
    router.push("/login");
    router.refresh();
  }
  return (
    <button
      onClick={signOut}
      title="Sign out"
      className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs text-text-dim transition-colors hover:border-border-strong hover:text-text"
    >
      <LogOut size={14} />
      <span className="hidden sm:inline">Sign out</span>
    </button>
  );
}

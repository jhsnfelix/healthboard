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
      aria-label="Sign out"
      className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md border border-border text-text-dim transition-colors hover:border-border-strong hover:text-text sm:h-auto sm:w-auto sm:gap-1.5 sm:px-2.5 sm:py-1.5 sm:text-xs"
    >
      <LogOut size={14} />
      <span className="hidden sm:inline">Sign out</span>
    </button>
  );
}

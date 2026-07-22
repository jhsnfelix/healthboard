import "server-only";
import { getAdminDb } from "@/lib/db/server";
import type { KbEntryRow } from "@/lib/db/types";

/**
 * Knowledge-base access. The KB is the coach's grounding: any physiological
 * claim must cite an entry. System entries have user_id null; a user may add
 * their own (user_id set). Reads return both for the given user.
 */

export async function searchKb(
  userId: string,
  query: string,
  limit = 6,
): Promise<KbEntryRow[]> {
  const db = getAdminDb();
  const terms = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 2);

  // Fetch the user's visible entries (system + own) and rank in code — small KB,
  // so this avoids depending on a full-text index being present.
  const { data, error } = await db
    .from("kb_entry")
    .select("*")
    .or(`user_id.is.null,user_id.eq.${userId}`);
  if (error) throw new Error(`searchKb: ${error.message}`);
  const entries = data ?? [];
  if (terms.length === 0) return entries.slice(0, limit);

  const scored = entries.map((e) => {
    const hay = `${e.slug} ${e.title} ${e.body} ${e.tags.join(" ")}`.toLowerCase();
    const score = terms.reduce((s, t) => s + (hay.includes(t) ? 1 : 0), 0);
    return { e, score };
  });
  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.e);
}

export async function getKbBySlug(
  userId: string,
  slug: string,
): Promise<KbEntryRow | null> {
  const db = getAdminDb();
  const { data, error } = await db
    .from("kb_entry")
    .select("*")
    .or(`user_id.is.null,user_id.eq.${userId}`)
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw new Error(`getKbBySlug: ${error.message}`);
  return data;
}

/** Add a user's own KB entry (visible only to them). Slug is per-user unique. */
export async function addUserKbEntry(
  userId: string,
  entry: {
    slug: string;
    title: string;
    body: string;
    evidence_tier: KbEntryRow["evidence_tier"];
    tags?: string[];
  },
): Promise<KbEntryRow> {
  const db = getAdminDb();
  const { data, error } = await db
    .from("kb_entry")
    .upsert(
      {
        user_id: userId,
        slug: entry.slug,
        title: entry.title,
        body: entry.body,
        evidence_tier: entry.evidence_tier,
        tags: entry.tags ?? [],
      },
      { onConflict: "user_id,slug" },
    )
    .select("*")
    .single();
  if (error) throw new Error(`addUserKbEntry: ${error.message}`);
  return data;
}

/** All KB slugs visible to a user — the valid citation set for validation. */
export async function getKbSlugs(userId: string): Promise<Set<string>> {
  const db = getAdminDb();
  const { data, error } = await db
    .from("kb_entry")
    .select("slug")
    .or(`user_id.is.null,user_id.eq.${userId}`);
  if (error) throw new Error(`getKbSlugs: ${error.message}`);
  return new Set((data ?? []).map((e) => e.slug));
}

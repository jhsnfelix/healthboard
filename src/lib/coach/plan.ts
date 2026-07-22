import "server-only";
import { getAdminDb } from "@/lib/db/server";
import type {
  PlanChange,
  PlanProposalRow,
  PlanSession,
  TrainingPlanVersionRow,
} from "@/lib/db/types";

/**
 * Training-plan state machine. The coach only ever creates `plan_proposal`s;
 * applying one is a user-approved, versioned, reversible operation performed
 * here (never by the model). A rolling 7-day session list is the whole plan.
 */

/** Ensure the user has a plan row and return it (creates an empty one lazily). */
async function ensurePlan(userId: string): Promise<{ id: string; active_version: number }> {
  const db = getAdminDb();
  const existing = await db
    .from("training_plan")
    .select("id, active_version")
    .eq("user_id", userId)
    .maybeSingle();
  if (existing.error) throw new Error(`ensurePlan(select): ${existing.error.message}`);
  if (existing.data) return existing.data;

  const created = await db
    .from("training_plan")
    .insert({ user_id: userId, active_version: 0 })
    .select("id, active_version")
    .single();
  if (created.error) throw new Error(`ensurePlan(insert): ${created.error.message}`);
  return created.data;
}

/** The currently active plan version, or null when no versions exist yet. */
export async function getActivePlanVersion(
  userId: string,
): Promise<TrainingPlanVersionRow | null> {
  const db = getAdminDb();
  const plan = await db
    .from("training_plan")
    .select("id, active_version")
    .eq("user_id", userId)
    .maybeSingle();
  if (plan.error) throw new Error(`getActivePlanVersion: ${plan.error.message}`);
  if (!plan.data || plan.data.active_version === 0) return null;

  const version = await db
    .from("training_plan_version")
    .select("*")
    .eq("plan_id", plan.data.id)
    .eq("version", plan.data.active_version)
    .maybeSingle();
  if (version.error) throw new Error(`getActivePlanVersion(v): ${version.error.message}`);
  return version.data;
}

/** Create a new version from an explicit session list (user-authored). */
export async function setPlanSessions(
  userId: string,
  sessions: PlanSession[],
  note: string | null = null,
  createdBy: "user" | "coach" = "user",
): Promise<TrainingPlanVersionRow> {
  const plan = await ensurePlan(userId);
  return commitVersion(userId, plan.id, sessions, createdBy, note);
}

/**
 * Apply an approved proposal: fold its changes onto the active session list and
 * commit a new version. Returns the new version number for the proposal record.
 */
export async function applyProposal(
  userId: string,
  proposal: PlanProposalRow,
): Promise<number> {
  const plan = await ensurePlan(userId);
  const active = await getActivePlanVersion(userId);
  const next = applyChanges(active?.sessions ?? [], proposal.changes);
  const version = await commitVersion(
    userId,
    plan.id,
    next,
    "coach",
    proposal.summary,
  );
  return version.version;
}

/** Re-activate a prior version number (rollback / redo). */
export async function activateVersion(
  userId: string,
  version: number,
): Promise<void> {
  const db = getAdminDb();
  const plan = await ensurePlan(userId);
  const exists = await db
    .from("training_plan_version")
    .select("version")
    .eq("plan_id", plan.id)
    .eq("version", version)
    .maybeSingle();
  if (exists.error) throw new Error(`activateVersion: ${exists.error.message}`);
  if (!exists.data) throw new Error(`activateVersion: version ${version} not found`);
  const { error } = await db
    .from("training_plan")
    .update({ active_version: version })
    .eq("id", plan.id);
  if (error) throw new Error(`activateVersion(update): ${error.message}`);
}

async function commitVersion(
  userId: string,
  planId: string,
  sessions: PlanSession[],
  createdBy: "user" | "coach",
  note: string | null,
): Promise<TrainingPlanVersionRow> {
  const db = getAdminDb();
  const last = await db
    .from("training_plan_version")
    .select("version")
    .eq("plan_id", planId)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (last.error) throw new Error(`commitVersion(last): ${last.error.message}`);
  const nextVersion = (last.data?.version ?? 0) + 1;

  const inserted = await db
    .from("training_plan_version")
    .insert({
      plan_id: planId,
      user_id: userId,
      version: nextVersion,
      sessions,
      created_by: createdBy,
      note,
    })
    .select("*")
    .single();
  if (inserted.error) throw new Error(`commitVersion(insert): ${inserted.error.message}`);

  const activated = await db
    .from("training_plan")
    .update({ active_version: nextVersion })
    .eq("id", planId);
  if (activated.error) throw new Error(`commitVersion(activate): ${activated.error.message}`);

  return inserted.data;
}

/** Pure fold of proposal changes onto a session list, keyed by day. */
export function applyChanges(
  base: PlanSession[],
  changes: PlanChange[],
): PlanSession[] {
  const byDay = new Map(base.map((s) => [s.day, s]));
  for (const change of changes) {
    if (change.action === "remove") {
      byDay.delete(change.day);
    } else if (change.session) {
      byDay.set(change.day, change.session);
    }
  }
  return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day));
}

export async function getPendingProposals(
  userId: string,
): Promise<PlanProposalRow[]> {
  const db = getAdminDb();
  const { data, error } = await db
    .from("plan_proposal")
    .select("*")
    .eq("user_id", userId)
    .eq("status", "pending")
    .order("created_at", { ascending: false });
  if (error) throw new Error(`getPendingProposals: ${error.message}`);
  return data ?? [];
}

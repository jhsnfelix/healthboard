/**
 * Maps a provider's raw `sport_type` to a coach-friendly `sport_family` and a
 * `load_model`. The load model is the guard rail that keeps load math honest:
 * ACWR and load sums are only ever computed WITHIN a single load model, because
 * a strength session's "load" and an endurance ride's "load" are not the same
 * currency and must never be added into one number.
 *
 * Heuristics are intentionally inline and keyword-based so a new sport a
 * provider invents degrades to `skill_low_load` + `confident: false` (which the
 * prompter treats as "unknown, ask" rather than silently miscategorizing).
 */

export const LOAD_MODELS = [
  "endurance",
  "intermittent",
  "strength",
  "skill_low_load",
] as const;
export type LoadModel = (typeof LOAD_MODELS)[number];

export interface SportClass {
  family: string;
  loadModel: LoadModel;
  /** False when we fell through to the default — the caller may want to ask. */
  confident: boolean;
}

/** Ordered rules: first keyword match wins. */
const RULES: { match: RegExp; family: string; loadModel: LoadModel }[] = [
  { match: /run|jog|trail/, family: "run", loadModel: "endurance" },
  {
    match: /ride|cycl|bike|spin|peloton/,
    family: "ride",
    loadModel: "endurance",
  },
  { match: /swim/, family: "swim", loadModel: "endurance" },
  { match: /row/, family: "row", loadModel: "endurance" },
  { match: /ski|nordic|skate/, family: "ski", loadModel: "endurance" },
  {
    match: /elliptical|stairmaster|stair|cardio/,
    family: "cardio",
    loadModel: "endurance",
  },
  { match: /walk|hike/, family: "walk", loadModel: "endurance" },
  { match: /padel|tennis|squash|badminton|pickle/, family: "racquet", loadModel: "intermittent" },
  {
    match: /soccer|football|basketball|hockey|rugby|handball|volleyball/,
    family: "team",
    loadModel: "intermittent",
  },
  { match: /box|mma|martial|kickbox|spar/, family: "combat", loadModel: "intermittent" },
  { match: /hiit|interval|crossfit|functional|circuit/, family: "hiit", loadModel: "intermittent" },
  {
    match: /weight|strength|lift|resistance|gym|powerlift/,
    family: "strength",
    loadModel: "strength",
  },
  { match: /yoga|pilates|stretch|mobility|meditat|breath/, family: "mind_body", loadModel: "skill_low_load" },
  { match: /golf/, family: "golf", loadModel: "skill_low_load" },
  { match: /climb|bould/, family: "climb", loadModel: "skill_low_load" },
];

export function classifySport(sportType: string | null | undefined): SportClass {
  const raw = (sportType ?? "").toLowerCase();
  for (const rule of RULES) {
    if (rule.match.test(raw)) {
      return { family: rule.family, loadModel: rule.loadModel, confident: true };
    }
  }
  return { family: "other", loadModel: "skill_low_load", confident: false };
}

/** Human label for a load model (UI + coach prose). */
export function loadModelLabel(model: LoadModel | null | undefined): string {
  switch (model) {
    case "endurance":
      return "endurance";
    case "intermittent":
      return "intermittent / mixed";
    case "strength":
      return "strength";
    case "skill_low_load":
      return "skill / low-load";
    default:
      return "unclassified";
  }
}

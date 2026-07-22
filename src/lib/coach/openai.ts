import "server-only";
import OpenAI from "openai";
import { serverEnv } from "@/lib/env";

/**
 * Shared OpenAI access for the coach. Two model tiers keep cost down:
 *   - CHEAP_MODEL: intent routing + free-text extraction (high volume, low stakes)
 *   - COACH_MODEL: the actual coaching turn with tool calling (low volume)
 *
 * The client is created lazily and returns null when no key is configured, so
 * every caller MUST handle the null case and fall back to deterministic
 * behavior — the coach is additive and never blocks sync or render.
 */

export const CHEAP_MODEL = "gpt-4o-mini";
export const COACH_MODEL = "gpt-4o";

let client: OpenAI | null | undefined;

export function getOpenAI(): OpenAI | null {
  if (client !== undefined) return client;
  const key = serverEnv().OPENAI_API_KEY;
  client = key ? new OpenAI({ apiKey: key }) : null;
  return client;
}

export function isCoachLlmEnabled(): boolean {
  return getOpenAI() != null;
}

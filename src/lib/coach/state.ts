import "server-only";
import { getChatHistory } from "@/lib/coach/chat";
import { getPendingPrompts } from "@/lib/coach/prompting";
import { getPendingProposals } from "@/lib/coach/plan";
import { isCoachLlmEnabled } from "@/lib/coach/openai";
import type {
  CoachChatMessageRow,
  CoachPromptRow,
  PlanProposalRow,
} from "@/lib/db/types";

export interface CoachState {
  history: CoachChatMessageRow[];
  prompts: CoachPromptRow[];
  proposals: PlanProposalRow[];
  llmEnabled: boolean;
}

/** Everything the chat panel needs to hydrate, in one round-trip. */
export async function getCoachState(userId: string): Promise<CoachState> {
  const [history, prompts, proposals] = await Promise.all([
    getChatHistory(userId, 30),
    getPendingPrompts(userId),
    getPendingProposals(userId),
  ]);
  return { history, prompts, proposals, llmEnabled: isCoachLlmEnabled() };
}

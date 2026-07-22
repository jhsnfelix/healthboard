"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  MessageCircle,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import type {
  CoachChatMessageRow,
  CoachPromptRow,
  EvidenceTier,
  PlanProposalRow,
} from "@/lib/db/types";

/**
 * Advisory coach surface: a floating bubble that opens a chat panel. It answers
 * proactive prompts (tap an RPE or reply in text), streams the coaching Q&A, and
 * renders plan proposals with Approve / Reject — the only place plan changes are
 * ever applied, and only on explicit user action.
 */

interface TurnMeta {
  evidence_tier?: EvidenceTier | null;
  citations?: { kind: string; ref: string }[];
  confidence?: number;
  refusal?: string | null;
}

const RPE_SCALE = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

const TIER_STYLE: Record<EvidenceTier, string> = {
  established: "bg-good/15 text-good",
  reasonable: "bg-accent/15 text-accent",
  speculative: "bg-warn/15 text-warn",
};

export function CoachChat({ pendingCount = 0 }: { pendingCount?: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [sending, setSending] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<CoachChatMessageRow[]>([]);
  const [prompts, setPrompts] = useState<CoachPromptRow[]>([]);
  const [proposals, setProposals] = useState<PlanProposalRow[]>([]);
  const [badge, setBadge] = useState(pendingCount);
  const scrollRef = useRef<HTMLDivElement>(null);

  const loadState = useCallback(async () => {
    const res = await fetch("/api/coach/state").then((r) => (r.ok ? r.json() : null));
    if (!res) return;
    setMessages(res.history ?? []);
    setPrompts(res.prompts ?? []);
    setProposals(res.proposals ?? []);
    setBadge((res.prompts?.length ?? 0) + (res.proposals?.length ?? 0));
    setLoaded(true);
  }, []);

  const openPanel = useCallback(() => {
    setOpen(true);
    if (!loaded) void loadState();
  }, [loaded, loadState]);

  useEffect(() => {
    if (open) scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages, open, prompts, proposals]);

  const send = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || sending) return;
      setSending(true);
      const optimistic: CoachChatMessageRow = {
        id: `tmp-${Date.now()}`,
        user_id: "",
        role: "user",
        content: trimmed,
        turn: null,
        created_at: new Date().toISOString(),
      };
      setMessages((m) => [...m, optimistic]);
      setInput("");
      try {
        const res = await fetch("/api/coach/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: trimmed }),
        });
        const data = await res.json();
        if (!res.ok) {
          setMessages((m) => [...m, assistantMsg(data.error ?? "Something went wrong.")]);
        } else {
          setMessages((m) => [...m, assistantMsg(renderTurn(data.turn), data.turn)]);
          if (Array.isArray(data.proposals) && data.proposals.length > 0) {
            setProposals((p) => [...data.proposals, ...p]);
          }
        }
      } catch {
        setMessages((m) => [...m, assistantMsg("Network error — try again.")]);
      } finally {
        setSending(false);
      }
    },
    [sending],
  );

  const logRpe = useCallback(
    async (prompt: CoachPromptRow, rpe: number) => {
      setPrompts((p) => p.filter((x) => x.id !== prompt.id));
      await fetch("/api/coach/log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          activity_group_id: prompt.activity_group_id,
          source: "taps",
          rpe,
        }),
      }).catch(() => {});
      setMessages((m) => [
        ...m,
        assistantMsg(`Logged RPE ${rpe} — thanks, that sharpens my read.`),
      ]);
    },
    [],
  );

  const dismissPrompt = useCallback(async (prompt: CoachPromptRow) => {
    setPrompts((p) => p.filter((x) => x.id !== prompt.id));
    await fetch(`/api/coach/prompts/${prompt.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "dismissed" }),
    }).catch(() => {});
  }, []);

  const decideProposal = useCallback(
    async (proposal: PlanProposalRow, decision: "approve" | "reject") => {
      setProposals((p) => p.filter((x) => x.id !== proposal.id));
      const res = await fetch(`/api/coach/proposals/${proposal.id}/${decision}`, {
        method: "POST",
      }).catch(() => null);
      if (decision === "approve" && res?.ok) {
        setMessages((m) => [...m, assistantMsg("Plan updated. You can roll it back anytime.")]);
        router.refresh();
      }
    },
    [router],
  );

  return (
    <>
      {!open ? (
        <button
          onClick={openPanel}
          aria-label="Open coach"
          className="fixed bottom-4 right-4 z-40 flex h-12 w-12 items-center justify-center rounded-full border border-border-strong bg-panel text-accent shadow-lg transition hover:border-accent hover:text-accent pb-[env(safe-area-inset-bottom)]"
        >
          <MessageCircle size={20} />
          {badge > 0 ? (
            <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[11px] font-semibold text-bg">
              {badge}
            </span>
          ) : null}
        </button>
      ) : (
        <div className="fixed inset-x-0 bottom-0 z-40 flex max-h-[85vh] flex-col rounded-t-2xl border border-border-strong bg-panel shadow-2xl fade-in sm:inset-x-auto sm:bottom-4 sm:right-4 sm:h-[600px] sm:max-h-[85vh] sm:w-[400px] sm:rounded-2xl">
          <header className="flex items-center justify-between border-b border-border px-4 py-3">
            <div className="flex items-center gap-2">
              <Sparkles size={15} className="text-accent" />
              <span className="text-sm font-medium text-text">Coach</span>
              <span className="rounded bg-panel-2 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-text-faint">
                advisory
              </span>
            </div>
            <button
              onClick={() => setOpen(false)}
              aria-label="Close coach"
              className="text-text-faint transition hover:text-text"
            >
              <X size={18} />
            </button>
          </header>

          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
            {messages.length === 0 && prompts.length === 0 && proposals.length === 0 ? (
              <p className="mt-8 text-center text-sm text-text-dim">
                Ask about today&apos;s training, how a session should look given
                your recovery, or log how a workout felt.
              </p>
            ) : null}

            {messages.map((m) => (
              <MessageBubble key={m.id} message={m} />
            ))}

            {proposals.map((p) => (
              <ProposalCard
                key={p.id}
                proposal={p}
                onDecide={decideProposal}
              />
            ))}

            {prompts.map((p) => (
              <PromptCard
                key={p.id}
                prompt={p}
                onRpe={logRpe}
                onDismiss={dismissPrompt}
                onText={(text) => send(text)}
              />
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send(input);
            }}
            className="flex items-center gap-2 border-t border-border p-3"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Message your coach…"
              className="min-w-0 flex-1 rounded-lg border border-border bg-panel-2 px-3 py-2 text-sm text-text outline-none placeholder:text-text-faint focus:border-accent"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Send"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-bg transition disabled:opacity-40"
            >
              <Send size={16} />
            </button>
          </form>
        </div>
      )}
    </>
  );
}

function MessageBubble({ message }: { message: CoachChatMessageRow }) {
  const isUser = message.role === "user";
  const turn = (message.turn ?? null) as TurnMeta | null;
  return (
    <div className={isUser ? "flex justify-end" : "flex justify-start"}>
      <div
        className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm ${
          isUser
            ? "rounded-br-sm bg-accent/15 text-text"
            : "rounded-bl-sm bg-panel-2 text-text-dim"
        }`}
      >
        {message.content}
        {!isUser && turn?.evidence_tier ? (
          <div className="mt-1.5 flex items-center gap-1.5">
            <TierBadge tier={turn.evidence_tier} />
            {turn.citations && turn.citations.length > 0 ? (
              <span className="text-[10px] text-text-faint">
                {turn.citations.length} citation
                {turn.citations.length > 1 ? "s" : ""}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function TierBadge({ tier }: { tier: EvidenceTier }) {
  return (
    <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${TIER_STYLE[tier]}`}>
      {tier}
    </span>
  );
}

function ProposalCard({
  proposal,
  onDecide,
}: {
  proposal: PlanProposalRow;
  onDecide: (p: PlanProposalRow, d: "approve" | "reject") => void;
}) {
  return (
    <div className="rounded-xl border border-accent/40 bg-panel-2 p-3">
      <div className="mb-1.5 flex items-center gap-2">
        <span className="text-[10px] uppercase tracking-wide text-accent">
          Proposed change
        </span>
        {proposal.evidence_tier ? <TierBadge tier={proposal.evidence_tier} /> : null}
      </div>
      <p className="text-sm text-text">{proposal.summary}</p>
      {proposal.changes.length > 0 ? (
        <ul className="mt-2 space-y-1">
          {proposal.changes.map((c, i) => (
            <li key={i} className="text-xs text-text-dim">
              <span className="font-mono text-text-faint">{c.day}</span>{" "}
              {c.action}
              {c.session
                ? ` → ${c.session.sport_family}/${c.session.intensity}${
                    c.session.duration_min ? ` ${c.session.duration_min}min` : ""
                  }`
                : ""}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-3 flex gap-2">
        <button
          onClick={() => onDecide(proposal, "approve")}
          className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-accent py-1.5 text-xs font-medium text-bg transition hover:opacity-90"
        >
          <Check size={13} /> Approve
        </button>
        <button
          onClick={() => onDecide(proposal, "reject")}
          className="flex-1 rounded-lg border border-border py-1.5 text-xs text-text-dim transition hover:border-border-strong hover:text-text"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}

function PromptCard({
  prompt,
  onRpe,
  onDismiss,
  onText,
}: {
  prompt: CoachPromptRow;
  onRpe: (p: CoachPromptRow, rpe: number) => void;
  onDismiss: (p: CoachPromptRow) => void;
  onText: (text: string) => void;
}) {
  return (
    <div className="rounded-xl border border-border bg-panel-2 p-3">
      <div className="mb-2 flex items-start justify-between gap-2">
        <p className="text-sm text-text">{prompt.question}</p>
        <button
          onClick={() => onDismiss(prompt)}
          aria-label="Dismiss"
          className="mt-0.5 shrink-0 text-text-faint transition hover:text-text"
        >
          <X size={14} />
        </button>
      </div>
      {prompt.kind === "feel" ? (
        <div className="flex flex-wrap gap-1">
          {RPE_SCALE.map((n) => (
            <button
              key={n}
              onClick={() => onRpe(prompt, n)}
              className="h-7 w-7 rounded-md border border-border text-xs text-text-dim transition hover:border-accent hover:text-accent"
            >
              {n}
            </button>
          ))}
        </div>
      ) : (
        <div className="flex gap-2">
          <button
            onClick={() => onText("That was one session.")}
            className="flex-1 rounded-lg border border-border py-1.5 text-xs text-text-dim transition hover:border-accent hover:text-accent"
          >
            One session
          </button>
          <button
            onClick={() => onText("That was two separate sessions.")}
            className="flex-1 rounded-lg border border-border py-1.5 text-xs text-text-dim transition hover:border-accent hover:text-accent"
          >
            Two sessions
          </button>
        </div>
      )}
      {prompt.kind === "feel" ? (
        <span className="mt-1.5 block text-[10px] text-text-faint">
          tap an RPE (1 easy · 10 max) or just tell me below
        </span>
      ) : null}
    </div>
  );
}

function assistantMsg(content: string, turn: unknown = null): CoachChatMessageRow {
  return {
    id: `tmp-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    user_id: "",
    role: "assistant",
    content,
    turn,
    created_at: new Date().toISOString(),
  };
}

function renderTurn(turn: TurnMeta & { assessment?: string; recommendation?: string }): string {
  if (turn.refusal && (turn.confidence ?? 1) < 0.3) return turn.refusal;
  const parts = [turn.assessment, turn.recommendation].filter(Boolean) as string[];
  if (turn.refusal) parts.push(turn.refusal);
  return parts.join("\n\n") || "…";
}

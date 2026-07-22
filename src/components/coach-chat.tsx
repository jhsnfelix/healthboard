"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  MessageCircle,
  Send,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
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
 * ever applied, and only on explicit user action. Assistant answers can be rated
 * up/down; that signal feeds future coaching turns.
 */

interface TurnMeta {
  evidence_tier?: EvidenceTier | null;
  citations?: { kind: string; ref: string }[];
  confidence?: number;
  refusal?: string | null;
}

type Rating = 1 | -1;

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
  const [feedback, setFeedback] = useState<Record<string, Rating>>({});
  const [badge, setBadge] = useState(pendingCount);
  const scrollRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  const loadState = useCallback(async () => {
    const res = await fetch("/api/coach/state").then((r) => (r.ok ? r.json() : null));
    if (!res) return;
    const history: CoachChatMessageRow[] = res.history ?? [];
    setMessages(history);
    setPrompts(res.prompts ?? []);
    setProposals(res.proposals ?? []);
    setBadge((res.prompts?.length ?? 0) + (res.proposals?.length ?? 0));
    const fb: Record<string, Rating> = {};
    for (const m of history) {
      if (m.feedback === 1 || m.feedback === -1) fb[m.id] = m.feedback;
    }
    setFeedback(fb);
    setLoaded(true);
  }, []);

  const openPanel = useCallback(() => {
    setOpen(true);
    if (!loaded) void loadState();
  }, [loaded, loadState]);

  useEffect(() => {
    if (open) scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages, open, prompts, proposals, sending]);

  const autosize = useCallback(() => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, []);

  const send = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || sending) return;
      setSending(true);
      setMessages((m) => [...m, localMsg("user", trimmed)]);
      setInput("");
      requestAnimationFrame(autosize);
      try {
        const res = await fetch("/api/coach/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: trimmed }),
        });
        const data = await res.json();
        if (!res.ok) {
          setMessages((m) => [...m, localMsg("assistant", data.error ?? "Something went wrong.")]);
        } else {
          setMessages((m) => [
            ...m,
            {
              ...localMsg("assistant", renderTurn(data.turn), data.turn),
              id: data.messageId ?? localId(),
            },
          ]);
          if (Array.isArray(data.proposals) && data.proposals.length > 0) {
            setProposals((p) => [...data.proposals, ...p]);
          }
        }
      } catch {
        setMessages((m) => [...m, localMsg("assistant", "Network error — try again.")]);
      } finally {
        setSending(false);
      }
    },
    [sending, autosize],
  );

  const rate = useCallback(async (messageId: string, rating: Rating) => {
    setFeedback((f) => ({ ...f, [messageId]: rating }));
    await fetch("/api/coach/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messageId, rating: rating === 1 ? "up" : "down" }),
    }).catch(() => {});
  }, []);

  const logRpe = useCallback(async (prompt: CoachPromptRow, rpe: number) => {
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
      localMsg("assistant", `Logged RPE ${rpe} — thanks, that sharpens my read.`),
    ]);
  }, []);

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
        setMessages((m) => [...m, localMsg("assistant", "Plan updated. You can roll it back anytime.")]);
        router.refresh();
      }
    },
    [router],
  );

  if (!open) {
    return (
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
    );
  }

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 flex h-[88dvh] max-h-[88dvh] flex-col overflow-hidden rounded-t-2xl border border-border-strong bg-panel shadow-2xl fade-in sm:inset-x-auto sm:bottom-4 sm:right-4 sm:h-[min(760px,calc(100dvh-2rem))] sm:max-h-[calc(100dvh-2rem)] sm:w-[min(440px,calc(100vw-2rem))] sm:rounded-2xl">
      <header className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3">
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

      <div
        ref={scrollRef}
        className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4"
      >
        {messages.length === 0 && prompts.length === 0 && proposals.length === 0 ? (
          <p className="mt-8 text-center text-sm text-text-dim">
            Ask about today&apos;s training, how a session should look given your
            recovery, or log how a workout felt.
          </p>
        ) : null}

        {messages.map((m) => (
          <MessageBubble
            key={m.id}
            message={m}
            rating={feedback[m.id]}
            onRate={rate}
          />
        ))}

        {sending ? <TypingIndicator /> : null}

        {proposals.map((p) => (
          <ProposalCard key={p.id} proposal={p} onDecide={decideProposal} />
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
        className="flex shrink-0 items-end gap-2 border-t border-border p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        <textarea
          ref={taRef}
          value={input}
          rows={2}
          onChange={(e) => {
            setInput(e.target.value);
            autosize();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send(input);
            }
          }}
          placeholder="Message your coach…"
          className="max-h-40 min-h-[52px] min-w-0 flex-1 resize-none rounded-lg border border-border bg-panel-2 px-3 py-2 text-sm leading-relaxed text-text outline-none placeholder:text-text-faint focus:border-accent"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          aria-label="Send"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent text-bg transition disabled:opacity-40"
        >
          <Send size={16} />
        </button>
      </form>
    </div>
  );
}

function MessageBubble({
  message,
  rating,
  onRate,
}: {
  message: CoachChatMessageRow;
  rating?: Rating;
  onRate: (id: string, r: Rating) => void;
}) {
  const isUser = message.role === "user";
  const turn = (message.turn ?? null) as TurnMeta | null;
  const persisted = !message.id.startsWith("tmp-");

  return (
    <div className={isUser ? "flex flex-col items-end" : "flex flex-col items-start"}>
      <div
        className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm leading-relaxed ${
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

      {!isUser && persisted ? (
        <div className="mt-1 flex items-center gap-1.5 pl-1">
          <span className="text-[10px] text-text-faint">How did the agent answer?</span>
          <button
            onClick={() => onRate(message.id, 1)}
            aria-label="Good answer"
            className={`rounded p-1 transition hover:text-good ${
              rating === 1 ? "text-good" : "text-text-faint"
            }`}
          >
            <ThumbsUp size={13} />
          </button>
          <button
            onClick={() => onRate(message.id, -1)}
            aria-label="Bad answer"
            className={`rounded p-1 transition hover:text-bad ${
              rating === -1 ? "text-bad" : "text-text-faint"
            }`}
          >
            <ThumbsDown size={13} />
          </button>
        </div>
      ) : null}
    </div>
  );
}

function TypingIndicator() {
  return (
    <div className="flex justify-start">
      <div className="flex items-center gap-1 rounded-2xl rounded-bl-sm bg-panel-2 px-3 py-2.5">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="h-1.5 w-1.5 animate-bounce rounded-full bg-text-faint"
            style={{ animationDelay: `${i * 150}ms` }}
          />
        ))}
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
              <span className="font-mono text-text-faint">{c.day}</span> {c.action}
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

function localId(): string {
  return `tmp-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function localMsg(
  role: "user" | "assistant",
  content: string,
  turn: unknown = null,
): CoachChatMessageRow {
  return {
    id: localId(),
    user_id: "",
    role,
    content,
    turn,
    feedback: null,
    created_at: new Date().toISOString(),
  };
}

function renderTurn(turn: TurnMeta & { assessment?: string; recommendation?: string }): string {
  if (turn.refusal && (turn.confidence ?? 1) < 0.3) return turn.refusal;
  const parts = [turn.assessment, turn.recommendation].filter(Boolean) as string[];
  if (turn.refusal) parts.push(turn.refusal);
  return parts.join("\n\n") || "…";
}

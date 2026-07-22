"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Send, ThumbsDown, ThumbsUp, X } from "lucide-react";
import type {
  CoachChatMessageRow,
  CoachPromptRow,
  EvidenceTier,
  PlanProposalRow,
} from "@/lib/db/types";
import { Button, ChatBubble, EvidenceBadge } from "@/components/ui";

/**
 * Advisory coach surface: a controlled chat panel (opened from the shell FAB).
 * It answers proactive prompts (quick-reply an effort or reply in text), streams
 * the coaching Q&A, and renders plan proposals with Approve / Reject — the only
 * place plan changes are ever applied, and only on explicit user action.
 * Assistant answers can be rated up/down; that signal feeds future turns.
 */

interface TurnMeta {
  assessment?: string;
  recommendation?: string;
  reasoning?: string;
  evidence_tier?: EvidenceTier | null;
  citations?: { kind: string; ref: string }[];
  confidence?: number;
  refusal?: string | null;
}

type Rating = 1 | -1;

/** Quick-reply effort → representative RPE for the log path. */
const EFFORT_CHIPS: { label: string; rpe: number }[] = [
  { label: "Easy", rpe: 3 },
  { label: "Moderate", rpe: 5 },
  { label: "Hard", rpe: 8 },
];

export function CoachChat({
  open,
  onClose,
  scopeSources = 0,
  scopeDays = 0,
}: {
  open: boolean;
  onClose: () => void;
  scopeSources?: number;
  scopeDays?: number;
}) {
  const router = useRouter();
  const [loaded, setLoaded] = useState(false);
  const [sending, setSending] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<CoachChatMessageRow[]>([]);
  const [prompts, setPrompts] = useState<CoachPromptRow[]>([]);
  const [proposals, setProposals] = useState<PlanProposalRow[]>([]);
  const [feedback, setFeedback] = useState<Record<string, Rating>>({});
  const scrollRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  const loadState = useCallback(async () => {
    const res = await fetch("/api/coach/state").then((r) => (r.ok ? r.json() : null));
    if (!res) return;
    const history: CoachChatMessageRow[] = res.history ?? [];
    setMessages(history);
    setPrompts(res.prompts ?? []);
    setProposals(res.proposals ?? []);
    const fb: Record<string, Rating> = {};
    for (const m of history) {
      if (m.feedback === 1 || m.feedback === -1) fb[m.id] = m.feedback;
    }
    setFeedback(fb);
    setLoaded(true);
  }, []);

  useEffect(() => {
    // loadState only mutates state after an awaited fetch (not a synchronous
    // cascade), so this lazy load-on-open is safe.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (open && !loaded) void loadState();
  }, [open, loaded, loadState]);

  useEffect(() => {
    if (open) scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages, open, prompts, proposals, sending]);

  const autosize = useCallback(() => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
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

  if (!open) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-50 mx-auto flex h-[92dvh] max-h-[92dvh] w-full max-w-[480px] flex-col overflow-hidden rounded-t-sheet border border-line bg-bg shadow-2xl fade-in sm:bottom-4 sm:h-[min(760px,calc(100dvh-2rem))] sm:max-h-[calc(100dvh-2rem)] sm:rounded-sheet">
      <header className="flex shrink-0 items-center gap-3 border-b border-line px-4 py-3.5">
        <span className="grid h-[27px] w-[27px] shrink-0 place-items-center rounded-[9px] bg-accent font-sans text-[13px] font-black text-white">
          C
        </span>
        <div className="min-w-0">
          <div className="font-sans text-[14.5px] font-bold tracking-[-0.015em] text-text">
            Coach
          </div>
          <div className="font-mono text-[10px] tracking-[0.05em] text-dim">
            {scopeSources > 0
              ? `Reading ${scopeSources} source${scopeSources === 1 ? "" : "s"} · ${scopeDays} days`
              : "Advisory · you approve every change"}
          </div>
        </div>
        <button
          onClick={onClose}
          aria-label="Close coach"
          className="ml-auto rounded p-1 text-dim transition hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <X size={20} />
        </button>
      </header>

      <div
        ref={scrollRef}
        className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4"
      >
        {messages.length === 0 && prompts.length === 0 && proposals.length === 0 ? (
          <p className="mt-8 text-center font-sans text-sm text-muted">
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
        className="flex shrink-0 items-end gap-2.5 border-t border-line px-4 pb-[max(0.9rem,env(safe-area-inset-bottom))] pt-3"
      >
        <textarea
          ref={taRef}
          value={input}
          rows={1}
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
          placeholder="Ask or log a session…"
          className="max-h-[132px] min-h-[44px] min-w-0 flex-1 resize-none rounded-[22px] border border-line bg-surface px-4 py-3 font-sans text-[13.5px] leading-snug text-text outline-none placeholder:text-dim focus:border-accent"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          aria-label="Send"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-accent text-white transition hover:bg-accent-deep disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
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
  const showCaveat =
    !isUser &&
    turn?.reasoning &&
    (turn.evidence_tier === "reasonable" || turn.evidence_tier === "speculative");

  return (
    <div className={isUser ? "flex flex-col items-end" : "flex flex-col items-start"}>
      <ChatBubble role={isUser ? "user" : "assistant"}>
        {message.content}
        {showCaveat ? (
          <span className="mt-2.5 block border-t border-line pt-2.5 font-mono text-[10.5px] leading-[1.55] tracking-[0.01em] text-accent">
            ⚠ {turn?.reasoning}
          </span>
        ) : null}
        {!isUser && turn?.evidence_tier ? (
          <span className="mt-2.5 flex items-center gap-2">
            <EvidenceBadge tier={turn.evidence_tier} />
            {turn.citations && turn.citations.length > 0 ? (
              <span className="font-mono text-[9.5px] tracking-[0.03em] text-dim">
                {turn.citations.length} citation
                {turn.citations.length > 1 ? "s" : ""}
              </span>
            ) : null}
          </span>
        ) : null}
      </ChatBubble>

      {!isUser && persisted ? (
        <div className="mb-1 mt-1 flex items-center gap-1.5 pl-1">
          <span className="font-mono text-[9.5px] tracking-[0.04em] text-dim">
            How did the agent answer?
          </span>
          <button
            onClick={() => onRate(message.id, 1)}
            aria-label="Good answer"
            className={`rounded p-1 transition hover:text-cool ${
              rating === 1 ? "text-cool" : "text-dim"
            }`}
          >
            <ThumbsUp size={13} />
          </button>
          <button
            onClick={() => onRate(message.id, -1)}
            aria-label="Bad answer"
            className={`rounded p-1 transition hover:text-alert ${
              rating === -1 ? "text-alert" : "text-dim"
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
      <div className="flex items-center gap-1 rounded-[15px] rounded-bl-[5px] border border-line bg-surface px-4 py-3">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="h-1.5 w-1.5 rounded-full bg-dim motion-safe:animate-bounce"
            style={{ animationDelay: `${i * 150}ms` }}
          />
        ))}
      </div>
    </div>
  );
}

function ProposalCard({
  proposal,
  onDecide,
}: {
  proposal: PlanProposalRow;
  onDecide: (p: PlanProposalRow, d: "approve" | "reject") => void;
}) {
  const reversibility =
    proposal.changes.length > 0
      ? `${proposal.changes
          .map((c) => `${c.day} ${c.action}`)
          .join(" · ")} · reversible`
      : "reversible";
  return (
    <div className="rounded-card border border-line bg-surface-2 p-4">
      <div className="mb-1.5 flex items-center gap-2">
        <span className="font-mono text-[9px] font-medium uppercase tracking-[0.12em] text-accent">
          Proposed change
        </span>
        {proposal.evidence_tier ? <EvidenceBadge tier={proposal.evidence_tier} /> : null}
      </div>
      <p className="font-sans text-[13.5px] leading-relaxed text-text">
        {proposal.summary}
      </p>
      {proposal.changes.length > 0 ? (
        <ul className="mt-2.5 space-y-1">
          {proposal.changes.map((c, i) => (
            <li key={i} className="font-sans text-xs text-muted">
              <span className="font-mono text-dim">{c.day}</span> {c.action}
              {c.session
                ? ` → ${c.session.sport_family}/${c.session.intensity}${
                    c.session.duration_min ? ` ${c.session.duration_min}min` : ""
                  }`
                : ""}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-4 flex gap-2">
        <Button onClick={() => onDecide(proposal, "reject")}>Keep plan</Button>
        <Button variant="primary" onClick={() => onDecide(proposal, "approve")}>
          Approve change
        </Button>
      </div>
      <p className="mt-3 text-center font-mono text-[10px] leading-[1.5] tracking-[0.04em] text-dim">
        {reversibility}
      </p>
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
    <div className="rounded-card border border-line bg-surface p-4">
      <div className="mb-2.5 flex items-start justify-between gap-2">
        <p className="font-sans text-[13.5px] leading-relaxed text-text">
          {prompt.question}
        </p>
        <button
          onClick={() => onDismiss(prompt)}
          aria-label="Dismiss"
          className="mt-0.5 shrink-0 rounded p-0.5 text-dim transition hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <X size={14} />
        </button>
      </div>
      {prompt.kind === "feel" ? (
        <div className="flex flex-wrap gap-[7px]">
          {EFFORT_CHIPS.map((c) => (
            <button
              key={c.label}
              onClick={() => onRpe(prompt, c.rpe)}
              className="rounded-[21px] border border-line bg-surface px-3.5 py-2.5 font-sans text-xs font-medium text-muted transition hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {c.label}
            </button>
          ))}
          <button
            onClick={() => onText("Let me describe how it felt.")}
            className="rounded-[21px] border border-line bg-surface px-3.5 py-2.5 font-sans text-xs font-medium text-muted transition hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            Type instead
          </button>
        </div>
      ) : (
        <div className="flex gap-2">
          <Button onClick={() => onText("That was one session.")}>
            One session
          </Button>
          <Button onClick={() => onText("That was two separate sessions.")}>
            Two sessions
          </Button>
        </div>
      )}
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

function renderTurn(turn: TurnMeta): string {
  if (turn.refusal && (turn.confidence ?? 1) < 0.3) return turn.refusal;
  const parts = [turn.assessment, turn.recommendation].filter(Boolean) as string[];
  if (turn.refusal) parts.push(turn.refusal);
  return parts.join("\n\n") || "…";
}

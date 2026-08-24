"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { BottomSheet, Button } from "@/components/ui";

interface FieldDef {
  key: string;
  label: string;
  unit: string;
  step: string;
}

const COMPOSITION: FieldDef[] = [
  { key: "weight_kg", label: "Weight", unit: "kg", step: "0.1" },
  { key: "fat_ratio_pct", label: "Body fat", unit: "%", step: "0.1" },
  { key: "muscle_ratio_pct", label: "Muscle", unit: "%", step: "0.1" },
  { key: "visceral_fat", label: "Visceral fat", unit: "", step: "0.1" },
];

const TAPE: FieldDef[] = [
  { key: "waist_cm", label: "Waist", unit: "cm", step: "0.1" },
  { key: "chest_cm", label: "Chest", unit: "cm", step: "0.1" },
  { key: "hips_cm", label: "Hips", unit: "cm", step: "0.1" },
  { key: "neck_cm", label: "Neck", unit: "cm", step: "0.1" },
  { key: "left_arm_cm", label: "Arm (L)", unit: "cm", step: "0.1" },
  { key: "right_arm_cm", label: "Arm (R)", unit: "cm", step: "0.1" },
  { key: "left_thigh_cm", label: "Thigh (L)", unit: "cm", step: "0.1" },
  { key: "right_thigh_cm", label: "Thigh (R)", unit: "cm", step: "0.1" },
];

function todayLocal(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

function NumberField({
  def,
  value,
  onChange,
}: {
  def: FieldDef;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-dim">
        {def.label}
        {def.unit ? ` · ${def.unit}` : ""}
      </span>
      <input
        type="number"
        inputMode="decimal"
        step={def.step}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="—"
        className="tnum w-full rounded-[9px] border border-line bg-surface px-2.5 py-2 font-mono text-[13px] text-text outline-none placeholder:text-dim focus:border-accent"
      />
    </label>
  );
}

/** Manual body-composition + tape-measurement entry. Fill in whatever you
 * measured — blank fields are skipped. Weigh-ins join the same series as the
 * scale, so they flow into every trend and average. */
function LogBodySheet({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [date, setDate] = useState(todayLocal());
  const [values, setValues] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function set(key: string, v: string) {
    setValues((cur) => ({ ...cur, [key]: v }));
  }

  function collect(defs: FieldDef[]): Record<string, number> {
    const out: Record<string, number> = {};
    for (const d of defs) {
      const raw = values[d.key]?.trim();
      if (!raw) continue;
      const n = Number(raw);
      if (!Number.isNaN(n)) out[d.key] = n;
    }
    return out;
  }

  async function save() {
    if (saving) return;
    setError(null);
    const composition = collect(COMPOSITION);
    const circumference = collect(TAPE);
    if (
      Object.keys(composition).length === 0 &&
      Object.keys(circumference).length === 0
    ) {
      setError("Enter at least one measurement.");
      return;
    }

    setSaving(true);
    // Noon local avoids the entry landing on the previous calendar day once
    // converted to UTC for storage.
    const measuredAt = new Date(`${date}T12:00:00`).toISOString();
    const res = await fetch("/api/body", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        measured_at: measuredAt,
        tz_offset_minutes: -new Date().getTimezoneOffset(),
        note: note.trim() || null,
        ...composition,
        ...circumference,
      }),
    }).catch(() => null);
    setSaving(false);

    if (!res || !res.ok) {
      setError("Couldn't save — try again.");
      return;
    }
    setValues({});
    setNote("");
    onClose();
    router.refresh();
  }

  return (
    <BottomSheet open={open} onClose={onClose}>
      <div className="px-0.5 pb-4">
        <div className="font-sans text-[20px] font-black leading-tight tracking-[-0.03em] text-text">
          Log measurements
        </div>
        <div className="mt-2 font-mono text-[10.5px] tracking-[0.05em] text-dim">
          Fill in what you measured — blanks are skipped.
        </div>
      </div>

      <label className="mb-4 flex flex-col gap-1">
        <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-dim">
          Date
        </span>
        <input
          type="date"
          value={date}
          max={todayLocal()}
          onChange={(e) => setDate(e.target.value)}
          className="tnum w-full rounded-[9px] border border-line bg-surface px-2.5 py-2 font-mono text-[13px] text-text outline-none focus:border-accent"
        />
      </label>

      <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.15em] text-dim">
        Composition
      </div>
      <div className="mb-5 grid grid-cols-2 gap-2.5">
        {COMPOSITION.map((d) => (
          <NumberField key={d.key} def={d} value={values[d.key] ?? ""} onChange={(v) => set(d.key, v)} />
        ))}
      </div>

      <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.15em] text-dim">
        Tape measurements
      </div>
      <div className="mb-5 grid grid-cols-2 gap-2.5">
        {TAPE.map((d) => (
          <NumberField key={d.key} def={d} value={values[d.key] ?? ""} onChange={(v) => set(d.key, v)} />
        ))}
      </div>

      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Note (optional)"
        className="mb-3 min-h-[52px] w-full resize-none rounded-[11px] border border-line bg-surface p-3 font-sans text-[13px] leading-[1.55] text-text outline-none placeholder:text-dim focus:border-accent"
      />

      {error ? (
        <p className="mb-3 font-mono text-[11px] text-bad">{error}</p>
      ) : null}

      <div className="flex gap-2">
        <Button onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button variant="primary" onClick={save} disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
    </BottomSheet>
  );
}

/** Header button that opens the manual body-entry sheet. */
export function LogBodyButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-1 rounded-md border border-border px-2 py-1 font-mono text-[10px] uppercase tracking-[0.08em] text-text-dim transition-colors hover:text-text"
      >
        <Plus size={12} />
        Log
      </button>
      <LogBodySheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}

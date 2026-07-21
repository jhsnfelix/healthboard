import { ArrowDownRight, ArrowUpRight, Scale } from "lucide-react";
import type { BodySnapshot, BodyTrendPoint } from "@/lib/queries/dashboard";
import { SourceBadge } from "@/components/source-badge";
import { Metric } from "@/components/metric";
import { BodyTrendChart } from "@/components/body-trend-chart";
import { fmtNum, relativeTime } from "@/lib/format";

function kg(v: number | null): string {
  return fmtNum(v, 1);
}

/** Weight change since the previous weigh-in, rendered as a signed chip. */
function WeightDelta({
  latest,
  previous,
}: {
  latest: number | null;
  previous: number | null;
}) {
  if (latest == null || previous == null) return null;
  const delta = latest - previous;
  if (Math.abs(delta) < 0.05) {
    return <span className="text-xs text-text-faint">no change</span>;
  }
  const up = delta > 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className="flex items-center gap-0.5 text-xs text-text-dim">
      <Icon size={13} />
      {up ? "+" : "−"}
      {Math.abs(delta).toFixed(1)} kg
    </span>
  );
}

/**
 * Body-composition panel driven by Withings weigh-ins. Weight is the hero
 * readout with a since-last delta; the rest of the composition (fat, muscle,
 * water...) fills a dense grid, and a trend chart sits beneath. Any metric the
 * device didn't report shows an em dash rather than a fabricated value.
 */
export function BodyCard({
  snapshot,
  trend,
}: {
  snapshot: BodySnapshot;
  trend: BodyTrendPoint[];
}) {
  const { latest, previous } = snapshot;

  return (
    <section className="fade-in min-w-0 rounded-xl border border-border-strong bg-panel p-4 sm:p-5">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Scale size={16} className="text-text-faint" />
          <h2 className="text-xs uppercase tracking-widest text-text-faint">
            Body composition
          </h2>
        </div>
        <div className="flex items-center gap-3">
          {latest ? (
            <span className="text-xs text-text-faint">
              {relativeTime(latest.measured_at)}
            </span>
          ) : null}
          <SourceBadge source="withings" size="xs" />
        </div>
      </header>

      {!latest ? (
        <p className="py-10 text-center text-sm text-text-dim">
          No body data yet. Connect Withings and sync to see weight and body
          composition.
        </p>
      ) : (
        <div className="grid min-w-0 gap-5 lg:grid-cols-2">
          <div className="space-y-4">
            <div className="flex flex-col gap-1 rounded-lg border border-border bg-panel-2 p-4">
              <span className="text-[11px] uppercase tracking-wide text-text-faint">
                Weight
              </span>
              <div className="flex items-baseline gap-2">
                <span className="tnum font-mono text-3xl font-semibold leading-none text-text sm:text-4xl">
                  {kg(latest.weight_kg)}
                  <span className="ml-1 text-base font-normal text-text-dim">
                    kg
                  </span>
                </span>
              </div>
              <WeightDelta
                latest={latest.weight_kg}
                previous={previous?.weight_kg ?? null}
              />
            </div>

            <div className="grid grid-cols-2 gap-x-3 gap-y-3 rounded-lg border border-border bg-panel-2 p-3 sm:gap-x-4 sm:p-4">
              <Metric
                label="Body fat"
                value={
                  latest.fat_ratio_pct != null ? kg(latest.fat_ratio_pct) : "—"
                }
                unit="%"
              />
              <Metric
                label="Fat mass"
                value={kg(latest.fat_mass_kg)}
                unit="kg"
              />
              <Metric
                label="Muscle"
                value={kg(latest.muscle_mass_kg)}
                unit="kg"
              />
              <Metric
                label="Lean mass"
                value={kg(latest.fat_free_mass_kg)}
                unit="kg"
              />
              <Metric label="Water" value={kg(latest.hydration_kg)} unit="kg" />
              <Metric label="Bone" value={kg(latest.bone_mass_kg)} unit="kg" />
              <Metric
                label="Visceral fat"
                value={fmtNum(latest.visceral_fat, 1)}
              />
              <Metric
                label="BMR"
                value={
                  latest.bmr_kcal != null ? fmtNum(latest.bmr_kcal, 0) : "—"
                }
                unit="kcal"
              />
            </div>
          </div>

          <div className="min-w-0 rounded-lg border border-border bg-panel-2 p-3 sm:p-4">
            <BodyTrendChart points={trend} />
          </div>
        </div>
      )}
    </section>
  );
}

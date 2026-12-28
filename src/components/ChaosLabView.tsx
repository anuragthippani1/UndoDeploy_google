import { useState } from "react";
import { AlertCircle, CheckCircle2, Flame, ShieldAlert } from "lucide-react";
import { DigitalTwin } from "./DigitalTwin.tsx";
import { AnimatedCounter } from "./AnimatedCounter.tsx";
import type { ChaosLabResult, Scenario } from "../types.ts";

interface ChaosLabViewProps {
  scenarios: Scenario[];
}

export function ChaosLabView({ scenarios }: ChaosLabViewProps) {
  const [scenarioId, setScenarioId] = useState("standard");
  const [duplicateCount, setDuplicateCount] = useState(2);
  const [missingFieldCount, setMissingFieldCount] = useState(2);
  const [negativeAmountCount, setNegativeAmountCount] = useState(2);
  const [idConflictCount, setIdConflictCount] = useState(1);
  const [ticketConflictCount, setTicketConflictCount] = useState(1);
  const [shuffleOrder, setShuffleOrder] = useState(true);
  const [injectBadAiProposal, setInjectBadAiProposal] = useState(true);
  const [seed, setSeed] = useState(4242);

  const [result, setResult] = useState<ChaosLabResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function runStressTest() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/chaos-lab", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scenarioId,
          duplicateCount,
          missingFieldCount,
          negativeAmountCount,
          idConflictCount,
          ticketConflictCount,
          shuffleOrder,
          injectBadAiProposal,
          seed,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error((data as { error?: string }).error || "Chaos lab simulation failed.");
      }
      setResult(data as ChaosLabResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unexpected error running Chaos Lab.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-8 view-enter">
      <section className="space-y-4">
        <div>
          <h2 className="font-display text-xl font-bold tracking-tight text-[#0F172A]">
            Chaos Lab
          </h2>
          <p className="text-xs text-slate-600 mt-1 max-w-2xl leading-relaxed">
            Inject duplicate deliveries, missing fields, negative amounts, key collisions, out-of-order delivery, and simulated tampered AI output to stress-test the isolated SQLite sandbox.
          </p>
        </div>

        <div className="ud-card p-5 sm:p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="chaos-scenario" className="block text-xs font-semibold text-slate-700">
                Base fixture
              </label>
              <select
                id="chaos-scenario"
                value={scenarioId}
                onChange={(e) => setScenarioId(e.target.value)}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-[#FAF9F7] border border-slate-300 text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]"
              >
                {scenarios.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="chaos-seed" className="block text-xs font-semibold text-slate-700">
                Shuffle seed (reproducible)
              </label>
              <input
                id="chaos-seed"
                type="number"
                min={1}
                max={999999}
                value={seed}
                onChange={(e) => setSeed(Number(e.target.value) || 4242)}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-[#FAF9F7] border border-slate-300 font-mono text-xs text-[#0F172A] tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="chaos-dups" className="flex justify-between text-xs text-slate-700 font-medium">
                <span>Duplicate events</span>
                <span className="font-mono font-semibold text-[#1A73E8] tabular-nums">{duplicateCount}</span>
              </label>
              <input
                id="chaos-dups"
                type="range"
                min={0}
                max={5}
                value={duplicateCount}
                onChange={(e) => setDuplicateCount(Number(e.target.value))}
                className="w-full accent-[#1A73E8]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="chaos-missing" className="flex justify-between text-xs text-slate-700 font-medium">
                <span>Missing-field events</span>
                <span className="font-mono font-semibold text-[#1A73E8] tabular-nums">{missingFieldCount}</span>
              </label>
              <input
                id="chaos-missing"
                type="range"
                min={0}
                max={5}
                value={missingFieldCount}
                onChange={(e) => setMissingFieldCount(Number(e.target.value))}
                className="w-full accent-[#1A73E8]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="chaos-neg" className="flex justify-between text-xs text-slate-700 font-medium">
                <span>Bad / negative amounts</span>
                <span className="font-mono font-semibold text-[#1A73E8] tabular-nums">{negativeAmountCount}</span>
              </label>
              <input
                id="chaos-neg"
                type="range"
                min={0}
                max={5}
                value={negativeAmountCount}
                onChange={(e) => setNegativeAmountCount(Number(e.target.value))}
                className="w-full accent-[#1A73E8]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="chaos-idconf" className="flex justify-between text-xs text-slate-700 font-medium">
                <span>Event ID conflicts</span>
                <span className="font-mono font-semibold text-[#1A73E8] tabular-nums">{idConflictCount}</span>
              </label>
              <input
                id="chaos-idconf"
                type="range"
                min={0}
                max={3}
                value={idConflictCount}
                onChange={(e) => setIdConflictCount(Number(e.target.value))}
                className="w-full accent-[#1A73E8]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="chaos-tconf" className="flex justify-between text-xs text-slate-700 font-medium">
                <span>Ticket ID conflicts</span>
                <span className="font-mono font-semibold text-[#1A73E8] tabular-nums">{ticketConflictCount}</span>
              </label>
              <input
                id="chaos-tconf"
                type="range"
                min={0}
                max={3}
                value={ticketConflictCount}
                onChange={(e) => setTicketConflictCount(Number(e.target.value))}
                className="w-full accent-[#1A73E8]"
              />
            </div>

            <div className="flex flex-col justify-center gap-2 text-xs text-slate-700">
              <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={shuffleOrder}
                  onChange={(e) => setShuffleOrder(e.target.checked)}
                  className="rounded border-slate-300 accent-[#1A73E8]"
                />
                Shuffle delivery order
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={injectBadAiProposal}
                  onChange={(e) => setInjectBadAiProposal(e.target.checked)}
                  className="rounded border-slate-300 accent-[#1A73E8]"
                />
                Inject tampered AI proposal
              </label>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-600 tabular-nums">
              Total stress stream:{" "}
              <strong className="text-[#0F172A] font-mono">
                {3 + duplicateCount + missingFieldCount + negativeAmountCount + idConflictCount + ticketConflictCount}
              </strong>{" "}
              synthetic events
            </span>
            <button
              type="button"
              disabled={loading}
              onClick={() => void runStressTest()}
              className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-[#1A73E8] hover:bg-[#1557B0] text-white shadow-xs transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] focus-visible:ring-offset-1"
            >
              <Flame className="w-4 h-4" aria-hidden="true" />
              {loading ? "Running chaos test…" : "Run Chaos Stress Test"}
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="card-enter p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {result && (
        <div key={result.chaosId} className="space-y-8 view-enter">
          <section className="ud-card p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-display text-lg font-bold text-[#0F172A]">
                {result.invariantsPassed === result.invariantsTotal ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" aria-hidden="true" />
                ) : (
                  <ShieldAlert className="w-5 h-5 text-red-600" aria-hidden="true" />
                )}
                <span>
                  <AnimatedCounter value={result.invariantsPassed} /> / {result.invariantsTotal} safety invariants held
                </span>
              </div>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                Seed {result.seed} · {result.injectedCounts.totalEvents} events · {result.run.recoveredRows.length} rows committed
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {result.invariants.map((inv, idx) => (
                <div
                  key={inv.id}
                  className={`card-enter stagger-${Math.min(4, idx + 1)} p-4 rounded-xl border ${
                    inv.passed
                      ? "bg-emerald-50/55 border-emerald-200"
                      : "bg-red-50/70 border-red-200"
                  } space-y-1`}
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
                    {inv.passed ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                    ) : (
                      <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" aria-hidden="true" />
                    )}
                    <span>{inv.label}</span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{inv.detail}</p>
                </div>
              ))}
            </div>
          </section>

          <DigitalTwin
            run={result.run}
            autoPlay
            title="Rollback digital twin — chaos stream"
          />
        </div>
      )}
    </div>
  );
}

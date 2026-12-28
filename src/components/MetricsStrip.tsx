import { CheckCircle2, AlertTriangle, ShieldCheck, ShieldAlert } from "lucide-react";
import { AnimatedCounter } from "./AnimatedCounter.tsx";
import type { RunResult } from "../types.ts";

interface MetricsStripProps {
  run: RunResult;
}

export function MetricsStrip({ run }: MetricsStripProps) {
  const total = run.counts.total;

  return (
    <section
      aria-label="Recovery rehearsal metrics"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
    >
      <div className="ud-card ud-card-interactive card-enter stagger-1 p-5">
        <div className="text-xs font-medium text-slate-500">
          Baseline snapshot restore
        </div>
        <div className="mt-2 font-mono text-3xl font-semibold text-slate-700 tabular-nums tracking-tight">
          <AnimatedCounter value={run.baselineNewRecovered} />{" "}
          <span className="text-lg text-slate-400 font-normal">/ {total}</span>
        </div>
        <div className="mt-1.5 text-xs text-slate-500">
          New post-snapshot events recovered
        </div>
      </div>

      <div className="ud-card ud-card-interactive card-enter stagger-2 p-5">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Restored safely</span>
        </div>
        <div className="mt-2 font-mono text-3xl font-semibold text-emerald-600 tabular-nums tracking-tight">
          <AnimatedCounter value={run.counts.restored} />{" "}
          <span className="text-lg text-emerald-600/50 font-normal">/ {total}</span>
        </div>
        <div className="mt-1.5 text-xs text-slate-500">
          Mode: {run.mode === "gemini" ? "Gemini AI" : "Offline"} · {run.recoveredRows.length} total rows
        </div>
      </div>

      <div className="ud-card ud-card-interactive card-enter stagger-3 p-5">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-700">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Held for review</span>
        </div>
        <div className="mt-2 font-mono text-3xl font-semibold text-amber-600 tabular-nums tracking-tight">
          <AnimatedCounter value={run.counts.review} />
        </div>
        <div className="mt-1.5 text-xs text-slate-500 tabular-nums">
          Duplicates skipped: {run.counts.duplicate}
        </div>
      </div>

      <div className="ud-card ud-card-interactive card-enter stagger-4 p-5">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
          {run.sourceUnchanged ? (
            <ShieldCheck className="w-3.5 h-3.5 text-[#1A73E8] shrink-0" aria-hidden="true" />
          ) : (
            <ShieldAlert className="w-3.5 h-3.5 text-red-600 shrink-0" aria-hidden="true" />
          )}
          <span>Source snapshot integrity</span>
        </div>
        <div
          className={`mt-2 font-display text-xl font-bold leading-tight ${
            run.sourceUnchanged ? "text-[#1A73E8]" : "text-red-600"
          }`}
        >
          {run.sourceUnchanged ? "Unchanged" : "Digest mismatch"}
        </div>
        <div
          className="mt-2 font-mono text-[11px] text-slate-500 truncate tabular-nums"
          title={`SHA-256: ${run.sourceDigestBefore}`}
        >
          SHA-256 {run.sourceDigestBefore.slice(0, 16)}…
        </div>
      </div>
    </section>
  );
}

import { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
} from "lucide-react";
import { DigitalTwin } from "./DigitalTwin.tsx";
import { ProgressRing } from "./ProgressRing.tsx";
import type { GateVerdict, SafetyGateReport, Scenario } from "../types.ts";

interface SafetyGateViewProps {
  releaseName: string;
  oldSchema: string;
  newSchema: string;
  scenarios: Scenario[];
  selectedScenario: string;
  onReleaseNameChange: (name: string) => void;
  onScenarioChange: (id: string) => void;
  onEditSchemas: () => void;
  onOpenRepair?: () => void;
  onGateComplete?: (report: SafetyGateReport) => void;
}

function verdictStyle(verdict: GateVerdict) {
  if (verdict === "PASS") {
    return {
      container: "bg-emerald-50/80 border-emerald-200",
      text: "text-emerald-800",
      subtext: "text-emerald-700",
      title: "PASS — Viable recovery path verified",
      nextStep: "Safe to deploy with baseline snapshot and deterministic replay guard enabled.",
      Icon: ShieldCheck,
    };
  }
  if (verdict === "WARN") {
    return {
      container: "bg-amber-50/80 border-amber-200",
      text: "text-amber-900",
      subtext: "text-amber-800",
      title: "WARN — Conditional recovery path",
      nextStep: "Compatible records replay safely; ensure reviewers are assigned for held events before cutover.",
      Icon: AlertTriangle,
    };
  }
  return {
    container: "bg-red-50/85 border-red-200",
    text: "text-red-900",
    subtext: "text-red-800",
    title: "BLOCK — No safe automated rollback path",
    nextStep: "Use AI Migration Repair to convert destructive changes into a backward-compatible migration, then re-run this gate.",
    Icon: ShieldAlert,
  };
}

export function SafetyGateView({
  releaseName,
  oldSchema,
  newSchema,
  scenarios,
  selectedScenario,
  onReleaseNameChange,
  onScenarioChange,
  onEditSchemas,
  onOpenRepair,
  onGateComplete,
}: SafetyGateViewProps) {
  const [minRecoveryPct, setMinRecoveryPct] = useState(60);
  const [history, setHistory] = useState<SafetyGateReport[]>([]);
  const [report, setReport] = useState<SafetyGateReport | null>(null);
  const [loadingMode, setLoadingMode] = useState<"offline" | "gemini" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function evaluateGate(mode: "offline" | "gemini") {
    setLoadingMode(mode);
    setError(null);
    try {
      const res = await fetch("/api/safety-gate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          releaseName,
          oldSchema,
          newSchema,
          scenarioId: selectedScenario,
          mode,
          minRecoveryPct,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error((data as { error?: string }).error || "Safety gate evaluation failed.");
      }
      const saved = data as SafetyGateReport;
      setReport(saved);
      setHistory((prev) => [saved, ...prev.slice(0, 19)]);
      onGateComplete?.(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unexpected error running safety gate.");
    } finally {
      setLoadingMode(null);
    }
  }

  const badge = report ? verdictStyle(report.verdict) : null;

  return (
    <div className="space-y-8 view-enter">
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold tracking-tight text-[#0F172A]">
              Deployment Safety Gate
            </h2>
            <p className="text-xs text-slate-600 mt-1 max-w-2xl leading-relaxed">
              Before deploying an update, run schema compatibility checks and an isolated SQLite recovery rehearsal to prove a viable rollback path.
            </p>
          </div>
          <button
            type="button"
            onClick={onEditSchemas}
            className="min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-medium bg-white hover:bg-[#F4F5F7] border border-slate-200 text-slate-700 transition-colors self-start sm:self-auto whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]"
          >
            Edit Schemas
          </button>
        </div>

        <div className="ud-card p-5 sm:p-6 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="gate-release-name" className="block text-xs font-semibold text-slate-700">
                Candidate release name
              </label>
              <input
                id="gate-release-name"
                type="text"
                maxLength={120}
                value={releaseName}
                onChange={(e) => onReleaseNameChange(e.target.value)}
                className="w-full min-h-[40px] px-3.5 py-2 rounded-lg bg-[#FAF9F7] border border-slate-300 text-sm text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="gate-scenario" className="block text-xs font-semibold text-slate-700">
                Rehearsal traffic fixture
              </label>
              <select
                id="gate-scenario"
                value={selectedScenario}
                onChange={(e) => onScenarioChange(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#FAF9F7] border border-slate-300 text-sm text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]"
              >
                {scenarios.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label} ({s.eventCount} events)
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="gate-threshold" className="block text-xs font-semibold text-slate-700">
                Minimum recovery coverage
              </label>
              <select
                id="gate-threshold"
                value={minRecoveryPct}
                onChange={(e) => setMinRecoveryPct(Number(e.target.value))}
                className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#FAF9F7] border border-slate-300 text-sm text-[#0F172A] font-mono tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]"
              >
                <option value={50}>50%</option>
                <option value={60}>60%</option>
                <option value={80}>80%</option>
                <option value={100}>100%</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200/80">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={loadingMode !== null}
                onClick={() => void evaluateGate("offline")}
                className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-medium bg-white hover:bg-[#F4F5F7] border border-slate-300 text-[#0F172A] shadow-xs transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]"
              >
                <Terminal className="w-4 h-4 text-slate-600" aria-hidden="true" />
                {loadingMode === "offline" ? "Evaluating gate…" : "Run Gate Offline"}
              </button>

              <button
                type="button"
                disabled={loadingMode !== null}
                onClick={() => void evaluateGate("gemini")}
                className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-[#1A73E8] hover:bg-[#1557B0] text-white shadow-xs transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] focus-visible:ring-offset-1"
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                {loadingMode === "gemini" ? "Running Gemini gate…" : "Run Gate with Gemini AI"}
              </button>
            </div>

            {history.length > 1 && (
              <div className="flex items-center gap-2">
                <label htmlFor="gate-history" className="text-xs text-slate-500">
                  History:
                </label>
                <select
                  id="gate-history"
                  value={report?.gateId ?? ""}
                  onChange={(e) => {
                    const match = history.find((h) => h.gateId === e.target.value);
                    if (match) setReport(match);
                  }}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#FAF9F7] border border-slate-300 font-mono text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]"
                >
                  {history.map((h) => (
                    <option key={h.gateId} value={h.gateId}>
                      {h.verdict} · {h.releaseName} ({h.gateId})
                    </option>
                  ))}
                </select>
              </div>
            )}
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

      {loadingMode !== null && (
        <div aria-busy="true" aria-label="Running safety gate checks" className="ud-card p-6 h-32 animate-pulse flex items-center gap-5">
          <div className="w-20 h-20 rounded-full bg-slate-200 shrink-0" />
          <div className="flex-1 space-y-2.5">
            <div className="h-5 w-64 bg-slate-200 rounded" />
            <div className="h-3.5 w-3/4 bg-slate-100 rounded" />
          </div>
        </div>
      )}

      {loadingMode === null && report && badge && (
        <div key={report.gateId} className="space-y-8 view-enter">
          {/* Verdict Hero Banner with Animated Coverage Progress Ring */}
          <section className={`p-6 rounded-2xl border shadow-xs ${badge.container} flex flex-col lg:flex-row lg:items-center justify-between gap-6`}>
            <div className="flex flex-col sm:flex-row sm:items-center gap-5 max-w-3xl">
              <ProgressRing
                percentage={report.recoveryCoveragePct}
                verdict={report.verdict}
                size={88}
                strokeWidth={8}
                label="Coverage"
              />
              <div className="space-y-1.5">
                <div className={`flex items-center gap-2 font-display text-xl font-bold tracking-tight ${badge.text}`}>
                  <badge.Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span>{badge.title}</span>
                </div>
                <p className="text-sm text-[#0F172A] leading-relaxed">{report.verdictSummary}</p>
                <p className={`text-xs font-medium ${badge.subtext}`}>
                  Next step: {badge.nextStep}
                </p>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-600 font-mono tabular-nums pt-0.5">
                  <span>Gate {report.gateId}</span>
                  <span aria-hidden="true">·</span>
                  <span>Target ≥ {report.minRecoveryPct}%</span>
                  <span aria-hidden="true">·</span>
                  <span>Mode: {report.mode}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-center shrink-0">
              {onOpenRepair && report.verdict !== "PASS" && (
                <button
                  type="button"
                  onClick={onOpenRepair}
                  className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold bg-[#1A73E8] hover:bg-[#1557B0] text-white shadow-xs transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] focus-visible:ring-offset-1"
                >
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  Repair with AI
                </button>
              )}
              <a
                href={`/api/safety-gates/${encodeURIComponent(report.gateId)}/report`}
                className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg text-xs font-medium bg-white hover:bg-[#F4F5F7] border border-slate-300 text-[#0F172A] shadow-xs transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                Export Gate Report
              </a>
            </div>
          </section>

          {/* 6-Check Policy Matrix */}
          <section className="space-y-3">
            <h3 className="font-display text-lg font-semibold text-[#0F172A]">
              Policy check matrix
            </h3>
            <div className="ud-card overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse min-w-[680px]">
                <thead className="bg-[#F4F5F7] text-slate-600 border-b border-slate-200/80">
                  <tr>
                    <th scope="col" className="py-3 px-4 font-semibold">Check</th>
                    <th scope="col" className="py-3 px-3 font-semibold">Result</th>
                    <th scope="col" className="py-3 px-3 font-semibold">Measured</th>
                    <th scope="col" className="py-3 px-4 font-semibold">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70">
                  {report.checks.map((c) => (
                    <tr key={c.id} className="hover:bg-[#FAF9F7] transition-colors">
                      <td className="py-3.5 px-4 font-semibold text-[#0F172A] whitespace-nowrap">
                        {c.label}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {c.status === "PASS" && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 font-semibold text-emerald-700 text-[11px]">
                            <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                            PASS
                          </span>
                        )}
                        {c.status === "WARN" && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 font-semibold text-amber-800 text-[11px]">
                            <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                            WARN
                          </span>
                        )}
                        {c.status === "BLOCK" && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-50 border border-red-200 font-semibold text-red-700 text-[11px]">
                            <ShieldAlert className="w-3 h-3" aria-hidden="true" />
                            BLOCK
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 font-mono text-slate-700 whitespace-nowrap tabular-nums">
                        {c.metric}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 leading-relaxed max-w-md">
                        {c.detail}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Embedded Digital Twin */}
          <DigitalTwin
            run={report.rehearsal}
            autoPlay={false}
            title="Rollback digital twin — gate rehearsal"
          />
        </div>
      )}
    </div>
  );
}

import { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
} from "lucide-react";
import { ProgressRing } from "./ProgressRing.tsx";
import type { GateVerdict, MigrationRepairResult, SchemaPreset } from "../types.ts";

interface MigrationRepairViewProps {
  presets: SchemaPreset[];
  releaseName: string;
  oldSchema: string;
  newSchema: string;
  selectedScenario: string;
  onSelectPreset: (preset: SchemaPreset) => void;
  onApplyRepairedSchema: (repairedSql: string) => void;
  onRepairComplete?: (result: MigrationRepairResult) => void;
}

function verdictMeta(verdict: GateVerdict) {
  if (verdict === "PASS") {
    return {
      text: "text-emerald-700",
      box: "bg-emerald-50/75 border-emerald-200",
      Icon: ShieldCheck,
    };
  }
  if (verdict === "WARN") {
    return {
      text: "text-amber-800",
      box: "bg-amber-50/75 border-amber-200",
      Icon: AlertTriangle,
    };
  }
  return {
    text: "text-red-700",
    box: "bg-red-50/80 border-red-200",
    Icon: ShieldAlert,
  };
}

export function MigrationRepairView({
  presets,
  releaseName,
  oldSchema,
  newSchema,
  selectedScenario,
  onSelectPreset,
  onApplyRepairedSchema,
  onRepairComplete,
}: MigrationRepairViewProps) {
  const [result, setResult] = useState<MigrationRepairResult | null>(null);
  const [loadingMode, setLoadingMode] = useState<"offline" | "gemini" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function runRepair(mode: "offline" | "gemini") {
    setLoadingMode(mode);
    setError(null);
    try {
      const res = await fetch("/api/migration-repair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          releaseName,
          oldSchema,
          newSchema,
          scenarioId: selectedScenario,
          mode,
          minRecoveryPct: 60,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error((data as { error?: string }).error || "Migration repair failed.");
      }
      const typed = data as MigrationRepairResult;
      setResult(typed);
      onRepairComplete?.(typed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unexpected error running repair.");
    } finally {
      setLoadingMode(null);
    }
  }

  async function copyRepaired() {
    if (!result?.repairedSchema) return;
    try {
      await navigator.clipboard.writeText(result.repairedSchema);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable.
    }
  }

  function downloadRepaired() {
    if (!result?.repairedSchema) return;
    const blob = new Blob([result.repairedSchema], { type: "text/sql;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `undodeploy-repaired-${result.repairId}.sql`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const schemaBefore = result ? verdictMeta(result.schemaCheckBefore) : null;
  const schemaAfter = result?.schemaCheckAfter ? verdictMeta(result.schemaCheckAfter) : null;
  const gateBefore = result ? verdictMeta(result.beforeGate.verdict) : null;
  const gateAfter = result?.afterGate ? verdictMeta(result.afterGate.verdict) : null;

  return (
    <div className="space-y-8 view-enter">
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold tracking-tight text-[#0F172A]">
              AI Migration Repair
            </h2>
            <p className="text-xs text-slate-600 mt-1 max-w-2xl leading-relaxed">
              Generate a backward-compatible expand-and-contract migration for your candidate schema and automatically verify before vs. after safety in the SQLite sandbox.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {presets.slice(0, 2).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  onSelectPreset(p);
                  setError(null);
                }}
                className={`min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] ${
                  releaseName === p.name
                    ? "bg-[#E8F0FE] border-[#1A73E8]/35 text-[#1557B0]"
                    : "bg-white hover:bg-[#F4F5F7] border-slate-200 text-slate-700"
                }`}
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>

        <div className="ud-card p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1 text-xs text-slate-600">
            <div>
              Active target:{" "}
              <span className="font-semibold text-[#0F172A]">{releaseName}</span>
              <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
              <span>Scenario: </span>
              <span className="font-mono font-medium text-[#1557B0]">{selectedScenario}</span>
            </div>
            <p className="text-slate-500">
              Proposed DDL is parsed strictly as plain text and validated against DROP/DELETE/ALTER statements before re-running the Safety Gate.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={loadingMode !== null}
              onClick={() => void runRepair("offline")}
              className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-medium bg-white hover:bg-[#F4F5F7] border border-slate-300 text-[#0F172A] shadow-xs transition-colors disabled:opacity-50 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]"
            >
              <Terminal className="w-4 h-4 text-slate-600" aria-hidden="true" />
              {loadingMode === "offline" ? "Repairing…" : "Repair Offline (Deterministic)"}
            </button>
            <button
              type="button"
              disabled={loadingMode !== null}
              onClick={() => void runRepair("gemini")}
              className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-[#1A73E8] hover:bg-[#1557B0] text-white shadow-xs transition-colors disabled:opacity-50 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] focus-visible:ring-offset-1"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              {loadingMode === "gemini" ? "Asking Gemini…" : "Repair with Gemini AI"}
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

      {loadingMode !== null && (
        <div aria-busy="true" aria-label="Generating migration repair" className="grid grid-cols-1 lg:grid-cols-2 gap-4 animate-pulse">
          <div className="ud-card p-6 h-36" />
          <div className="ud-card p-6 h-36" />
        </div>
      )}

      {loadingMode === null && result && schemaBefore && gateBefore && (
        <div key={result.repairId} className="space-y-8 view-enter">
          {result.providerStatus === "failed" && (
            <div
              role="alert"
              className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900 flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <div className="font-semibold">
                  Gemini migration repair failed — no silent fallback executed
                </div>
                <p className="text-xs text-amber-800 mt-1">{result.providerError}</p>
              </div>
            </div>
          )}

          {/* Before → After comparison cards */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-display text-lg font-semibold text-[#0F172A]">
                Before vs. after sandbox verification
              </h3>
              <span className="text-xs font-mono text-slate-500">
                Mode: {result.mode === "gemini" ? `Gemini (${result.model})` : "Offline deterministic"}
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-11 gap-4 items-stretch">
              {/* BEFORE */}
              <div className={`card-enter stagger-1 lg:col-span-5 p-5 rounded-2xl border shadow-xs ${gateBefore.box} flex items-center justify-between gap-4`}>
                <div className="space-y-3 flex-1 min-w-0">
                  <div className="text-xs font-medium text-slate-600">Before repair</div>
                  <div className={`flex items-center gap-1.5 font-display text-xl font-bold ${schemaBefore.text}`}>
                    <schemaBefore.Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                    Schema: {result.schemaCheckBefore}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-slate-700">
                    <span>Gate: <strong>{result.beforeGate.verdict}</strong></span>
                    <span>Critical: <strong className="text-red-700">{result.beforeGate.schemaDiff.counts.critical}</strong></span>
                    <span>Warn: <strong>{result.beforeGate.schemaDiff.counts.warning}</strong></span>
                  </div>
                </div>
                <ProgressRing
                  percentage={result.beforeGate.recoveryCoveragePct}
                  verdict={result.beforeGate.verdict}
                  size={74}
                  strokeWidth={6}
                  label="Before"
                />
              </div>

              <div className="lg:col-span-1 flex items-center justify-center">
                <div className="w-9 h-9 rounded-full bg-white border border-slate-200 shadow-xs flex items-center justify-center text-[#1A73E8]">
                  <ArrowRight className="w-4 h-4 rotate-90 lg:rotate-0" aria-hidden="true" />
                </div>
              </div>

              {/* AFTER */}
              {result.afterGate && schemaAfter && gateAfter ? (
                <div className={`card-enter stagger-2 lg:col-span-5 p-5 rounded-2xl border shadow-xs ${gateAfter.box} flex items-center justify-between gap-4`}>
                  <div className="space-y-3 flex-1 min-w-0">
                    <div className="text-xs font-medium text-slate-700">After repair (verified)</div>
                    <div className={`flex items-center gap-1.5 font-display text-xl font-bold ${schemaAfter.text}`}>
                      <schemaAfter.Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                      Schema: {result.schemaCheckAfter}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-slate-700">
                      <span>Gate: <strong>{result.afterGate.verdict}</strong></span>
                      <span>
                        Critical: <strong className="text-emerald-700">{result.afterGate.schemaDiff.counts.critical}</strong>
                        {result.criticalDelta < 0 && (
                          <span className="ml-1 text-emerald-700 font-semibold">({result.criticalDelta})</span>
                        )}
                      </span>
                      <span>Warn: <strong>{result.afterGate.schemaDiff.counts.warning}</strong></span>
                    </div>
                  </div>
                  <ProgressRing
                    percentage={result.afterGate.recoveryCoveragePct}
                    verdict={result.schemaCheckAfter === "PASS" ? "PASS" : result.afterGate.verdict}
                    size={74}
                    strokeWidth={6}
                    label="After"
                  />
                </div>
              ) : (
                <div className="ud-card lg:col-span-5 p-5 flex items-center justify-center text-xs text-slate-500">
                  Repair verification did not run because Gemini returned an error.
                </div>
              )}
            </div>

            <p className="text-sm text-slate-700 leading-relaxed max-w-4xl">
              {result.summary}
            </p>
          </section>

          {result.repairedSchema && (
            <>
              {/* DDL comparison */}
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-display text-lg font-semibold text-[#0F172A]">
                    Schema DDL comparison
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void copyRepaired()}
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium bg-white hover:bg-[#F4F5F7] border border-slate-200 text-slate-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]"
                    >
                      {copied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          Copy SQL
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={downloadRepaired}
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium bg-white hover:bg-[#F4F5F7] border border-slate-200 text-slate-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      Download .sql
                    </button>
                    <button
                      type="button"
                      onClick={() => onApplyRepairedSchema(result.repairedSchema)}
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#1A73E8] hover:bg-[#1557B0] text-white shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]"
                    >
                      Apply Repaired Schema
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="ud-card grid grid-cols-1 lg:grid-cols-2 overflow-hidden divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80">
                  <div className="p-4 space-y-2">
                    <div className="text-xs font-semibold text-red-700">Original candidate schema</div>
                    <pre className="p-3.5 rounded-lg bg-[#FAF9F7] border border-red-200/80 font-mono text-xs text-slate-800 overflow-x-auto leading-relaxed">
                      {result.originalNewSchema}
                    </pre>
                  </div>
                  <div className="p-4 space-y-2">
                    <div className="text-xs font-semibold text-emerald-700">Repaired backward-compatible schema</div>
                    <pre className="p-3.5 rounded-lg bg-emerald-50/40 border border-emerald-200 font-mono text-xs text-[#0F172A] overflow-x-auto leading-relaxed">
                      {result.repairedSchema}
                    </pre>
                  </div>
                </div>
              </section>

              {/* Change explanations */}
              <section className="space-y-3">
                <h3 className="font-display text-lg font-semibold text-[#0F172A]">
                  Repair explanations ({result.changes.length})
                </h3>
                <div className="ud-card divide-y divide-slate-200/80 overflow-hidden">
                  {result.changes.map((ch, idx) => (
                    <div key={`${ch.target}-${idx}`} className="p-4 sm:p-5 space-y-1.5 hover:bg-[#FAF9F7] transition-colors">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                        <span className="font-mono font-semibold text-[#0F172A]">{ch.target}</span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="text-[#1557B0] bg-[#E8F0FE]/70 px-2 py-0.5 rounded font-mono text-[11px]">
                          {ch.changeType}
                        </span>
                      </div>
                      <p className="text-sm text-[#0F172A]">{ch.explanation}</p>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        <span className="text-[#0F172A] font-semibold">Safety benefit: </span>
                        {ch.safetyBenefit}
                      </p>
                    </div>
                  ))}
                </div>
              </section>

              {result.notes.length > 0 && (
                <section className="p-5 rounded-xl border border-slate-200/80 bg-[#F4F5F7] space-y-2">
                  <div className="text-xs font-semibold text-[#0F172A]">Rollout notes</div>
                  <ul className="space-y-1.5 text-xs text-slate-600 list-disc list-inside">
                    {result.notes.map((n, i) => (
                      <li key={i} className="leading-relaxed">{n}</li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

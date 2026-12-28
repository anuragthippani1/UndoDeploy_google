import { useRef, useState, type ChangeEvent } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Info,
  ShieldAlert,
  Sparkles,
  Terminal,
  Upload,
} from "lucide-react";
import { AnimatedCounter } from "./AnimatedCounter.tsx";
import type {
  ChangeSeverity,
  MappingStrategy,
  SchemaDiffResult,
  SchemaPreset,
} from "../types.ts";

interface SchemaDiffViewProps {
  presets: SchemaPreset[];
  releaseName: string;
  oldSchema: string;
  newSchema: string;
  onReleaseNameChange: (name: string) => void;
  onOldSchemaChange: (sql: string) => void;
  onNewSchemaChange: (sql: string) => void;
  onSelectPreset: (preset: SchemaPreset) => void;
  onSendToGate: () => void;
  onDiffComplete?: (result: SchemaDiffResult) => void;
}

const MAX_UPLOAD_BYTES = 32 * 1024;

function severityBadge(severity: ChangeSeverity) {
  if (severity === "critical") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-50 border border-red-200 text-red-700 text-[11px] font-semibold capitalize">
        <ShieldAlert className="w-3 h-3 shrink-0" aria-hidden="true" />
        Critical
      </span>
    );
  }
  if (severity === "warning") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold capitalize">
        <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
        Warning
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#E8F0FE] border border-blue-200 text-[#1557B0] text-[11px] font-semibold capitalize">
      <Info className="w-3 h-3 shrink-0" aria-hidden="true" />
      Additive
    </span>
  );
}

function strategyDisplay(strategy: MappingStrategy): { label: string; badge: string } {
  switch (strategy) {
    case "direct_copy":
      return {
        label: "Direct copy",
        badge: "bg-emerald-50 border-emerald-200 text-emerald-700",
      };
    case "transform_with_default":
      return {
        label: "Validate / default",
        badge: "bg-amber-50 border-amber-200 text-amber-800",
      };
    case "hold_for_review":
      return {
        label: "Hold for review",
        badge: "bg-red-50 border-red-200 text-red-700",
      };
  }
}

export function SchemaDiffView({
  presets,
  releaseName,
  oldSchema,
  newSchema,
  onReleaseNameChange,
  onOldSchemaChange,
  onNewSchemaChange,
  onSelectPreset,
  onSendToGate,
  onDiffComplete,
}: SchemaDiffViewProps) {
  const [result, setResult] = useState<SchemaDiffResult | null>(null);
  const [loadingMode, setLoadingMode] = useState<"offline" | "gemini" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const oldFileRef = useRef<HTMLInputElement>(null);
  const newFileRef = useRef<HTMLInputElement>(null);

  async function handleFileUpload(
    e: ChangeEvent<HTMLInputElement>,
    target: "old" | "new"
  ) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (file.size > MAX_UPLOAD_BYTES) {
      setError(`Schema file exceeds the ${MAX_UPLOAD_BYTES / 1024} KB limit.`);
      return;
    }

    const allowed = /\.(sql|txt|ddl)$/i.test(file.name);
    if (!allowed) {
      setError("Please upload a .sql, .ddl, or .txt schema file.");
      return;
    }

    try {
      const content = await file.text();
      setError(null);
      if (target === "old") onOldSchemaChange(content);
      else onNewSchemaChange(content);
    } catch {
      setError("Could not read the uploaded schema file.");
    }
  }

  async function runDiff(mode: "offline" | "gemini") {
    setLoadingMode(mode);
    setError(null);
    try {
      const res = await fetch("/api/schema-diff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: releaseName,
          oldSchema,
          newSchema,
          mode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error((data as { error?: string }).error || "Schema diff analysis failed.");
      }
      const typed = data as SchemaDiffResult;
      setResult(typed);
      onDiffComplete?.(typed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unexpected error analyzing schemas.");
    } finally {
      setLoadingMode(null);
    }
  }

  const riskStyle = (risk: SchemaDiffResult["rollbackRisk"]) => {
    if (risk === "critical" || risk === "high") return "text-red-600";
    if (risk === "medium") return "text-amber-600";
    return "text-emerald-600";
  };

  return (
    <div className="space-y-8 view-enter">
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold tracking-tight text-[#0F172A]">
              Schema Diff Intelligence
            </h2>
            <p className="text-xs text-slate-600 mt-1 max-w-2xl leading-relaxed">
              Upload or paste baseline and candidate SQL DDL schemas to detect breaking changes and safe event mappings. Schemas are parsed as plain text and never executed.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {presets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  onSelectPreset(preset);
                  setError(null);
                }}
                className={`min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] ${
                  releaseName === preset.name
                    ? "bg-[#E8F0FE] border-[#1A73E8]/35 text-[#1557B0]"
                    : "bg-white hover:bg-[#F4F5F7] border-slate-200 text-slate-700"
                }`}
              >
                {preset.name}
              </button>
            ))}
          </div>
        </div>

        <div className="ud-card p-5 sm:p-6 space-y-5">
          <div className="max-w-md space-y-1.5">
            <label htmlFor="diff-release-name" className="block text-xs font-semibold text-slate-700">
              Release or migration label
            </label>
            <input
              id="diff-release-name"
              type="text"
              maxLength={120}
              value={releaseName}
              onChange={(e) => onReleaseNameChange(e.target.value)}
              placeholder="e.g. bookings-v2.0-rc1"
              className="w-full min-h-[40px] px-3.5 py-2 rounded-lg bg-[#FAF9F7] border border-slate-300 text-sm text-[#0F172A] placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] focus-visible:border-[#1A73E8]"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Old schema */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="old-schema-input" className="text-xs font-semibold text-slate-700">
                  Baseline schema (current production)
                </label>
                <input
                  ref={oldFileRef}
                  type="file"
                  accept=".sql,.ddl,.txt"
                  className="hidden"
                  onChange={(e) => void handleFileUpload(e, "old")}
                />
                <button
                  type="button"
                  onClick={() => oldFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1A73E8] hover:text-[#1557B0] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] rounded px-1"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  Upload .sql
                </button>
              </div>
              <textarea
                id="old-schema-input"
                rows={10}
                spellCheck={false}
                value={oldSchema}
                onChange={(e) => onOldSchemaChange(e.target.value)}
                className="w-full p-3.5 rounded-lg bg-[#F4F5F7] border border-slate-200 font-mono text-xs text-[#0F172A] leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] focus-visible:bg-white transition-colors"
              />
            </div>

            {/* New schema */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="new-schema-input" className="text-xs font-semibold text-slate-700">
                  Candidate schema (upcoming release)
                </label>
                <input
                  ref={newFileRef}
                  type="file"
                  accept=".sql,.ddl,.txt"
                  className="hidden"
                  onChange={(e) => void handleFileUpload(e, "new")}
                />
                <button
                  type="button"
                  onClick={() => newFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1A73E8] hover:text-[#1557B0] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] rounded px-1"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  Upload .sql
                </button>
              </div>
              <textarea
                id="new-schema-input"
                rows={10}
                spellCheck={false}
                value={newSchema}
                onChange={(e) => onNewSchemaChange(e.target.value)}
                className="w-full p-3.5 rounded-lg bg-[#F4F5F7] border border-slate-200 font-mono text-xs text-[#0F172A] leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] focus-visible:bg-white transition-colors"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200/80">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={loadingMode !== null}
                onClick={() => void runDiff("offline")}
                className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-medium bg-white hover:bg-[#F4F5F7] border border-slate-300 text-[#0F172A] shadow-xs transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]"
              >
                <Terminal className="w-4 h-4 text-slate-600" aria-hidden="true" />
                {loadingMode === "offline" ? "Analyzing…" : "Analyze Offline (Deterministic)"}
              </button>
              <button
                type="button"
                disabled={loadingMode !== null}
                onClick={() => void runDiff("gemini")}
                className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-[#1A73E8] hover:bg-[#1557B0] text-white shadow-xs transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] focus-visible:ring-offset-1"
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                {loadingMode === "gemini" ? "Analyzing with Gemini…" : "Analyze with Gemini AI"}
              </button>
            </div>

            <button
              type="button"
              onClick={onSendToGate}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold bg-[#E8F0FE] hover:bg-blue-100 text-[#1557B0] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]"
            >
              Next: Evaluate in Safety Gate
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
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
        <div aria-busy="true" aria-label="Analyzing schemas" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="ud-card p-5 h-[108px] space-y-3">
              <div className="h-3 w-24 bg-slate-200 rounded" />
              <div className="h-7 w-16 bg-slate-200 rounded" />
              <div className="h-2.5 w-32 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
      )}

      {loadingMode === null && result && (
        <div key={result.diffId} className="space-y-8 view-enter">
          {result.providerStatus === "failed" && (
            <div
              role="alert"
              className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900 flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <div className="font-semibold">
                  Gemini schema analysis failed — no silent fallback executed
                </div>
                <p className="text-xs text-amber-800 mt-1">{result.providerError}</p>
              </div>
            </div>
          )}

          {/* Summary strip */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="ud-card ud-card-interactive card-enter stagger-1 p-5">
              <div className="text-xs font-medium text-slate-500">Rollback risk</div>
              <div className={`mt-2 font-display text-2xl font-bold uppercase tracking-tight ${riskStyle(result.rollbackRisk)}`}>
                {result.rollbackRisk}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {result.mode === "gemini" ? `Gemini (${result.model})` : "Offline deterministic"}
              </div>
            </div>
            <div className="ud-card ud-card-interactive card-enter stagger-2 p-5">
              <div className="text-xs font-semibold text-red-700">Critical breaks</div>
              <div className="mt-2 font-mono text-3xl font-semibold text-red-600 tabular-nums">
                <AnimatedCounter value={result.counts.critical} />
              </div>
              <div className="mt-1 text-xs text-slate-500">Block automated rollback</div>
            </div>
            <div className="ud-card ud-card-interactive card-enter stagger-3 p-5">
              <div className="text-xs font-semibold text-amber-700">Warnings / additive</div>
              <div className="mt-2 font-mono text-3xl font-semibold text-amber-600 tabular-nums">
                <AnimatedCounter value={result.counts.warning} />
                <span className="text-base text-slate-500 font-normal ml-2">
                  / {result.counts.info} info
                </span>
              </div>
              <div className="mt-1 text-xs text-slate-500">Review or safe additions</div>
            </div>
            <div className="ud-card ud-card-interactive card-enter stagger-4 p-5">
              <div className="text-xs font-medium text-slate-500">Schema SHA-256</div>
              <div className="mt-2 font-mono text-[11px] text-slate-700 tabular-nums truncate" title={result.oldDigest}>
                old: {result.oldDigest.slice(0, 14)}…
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#1A73E8] tabular-nums truncate" title={result.newDigest}>
                new: {result.newDigest.slice(0, 14)}…
              </div>
            </div>
          </section>

          <p className="text-sm text-slate-700 leading-relaxed max-w-4xl">
            {result.summary}
          </p>

          {/* Breaking changes */}
          <section className="space-y-3">
            <h3 className="font-display text-lg font-semibold text-[#0F172A]">
              Detected schema changes ({result.breakingChanges.length})
            </h3>
            {result.breakingChanges.length === 0 ? (
              <div className="ud-card p-6 text-sm text-slate-500">
                No breaking changes reported for this analysis.
              </div>
            ) : (
              <div className="ud-card divide-y divide-slate-200/80 overflow-hidden">
                {result.breakingChanges.map((ch, idx) => (
                  <div
                    key={ch.id}
                    className={`card-enter p-5 space-y-2.5 hover:bg-[#FAF9F7] transition-colors stagger-${Math.min(4, idx + 1)}`}
                  >
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {severityBadge(ch.severity)}
                      <span className="font-mono font-semibold text-[#0F172A]">{ch.id}</span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="font-mono font-medium text-[#1557B0] bg-[#E8F0FE]/70 px-2 py-0.5 rounded">
                        {ch.target}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-[#0F172A]">{ch.description}</p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1 text-xs text-slate-600 leading-relaxed">
                      <div className="p-3 rounded-lg bg-[#FAF9F7] border border-slate-200/60">
                        <span className="text-[#0F172A] font-semibold">Rollback impact: </span>
                        {ch.rollbackImpact}
                      </div>
                      <div className="p-3 rounded-lg bg-[#FAF9F7] border border-slate-200/60">
                        <span className="text-[#0F172A] font-semibold">Recommendation: </span>
                        {ch.recommendation}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Event mappings */}
          {result.eventMappings.length > 0 && (
            <section className="space-y-3">
              <h3 className="font-display text-lg font-semibold text-[#0F172A]">
                Proposed safe event mappings
              </h3>
              <div className="ud-card overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse min-w-[700px]">
                  <thead className="bg-[#F4F5F7] text-slate-600 border-b border-slate-200/80">
                    <tr>
                      <th scope="col" className="py-3 px-4 font-semibold">Source event</th>
                      <th scope="col" className="py-3 px-3 font-semibold">Target table</th>
                      <th scope="col" className="py-3 px-3 font-semibold">Strategy</th>
                      <th scope="col" className="py-3 px-3 font-semibold">Mapped / hold fields</th>
                      <th scope="col" className="py-3 px-4 font-semibold">Rationale</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70">
                    {result.eventMappings.map((m, i) => {
                      const strat = strategyDisplay(m.strategy);
                      return (
                        <tr key={`${m.sourceEvent}-${i}`} className="hover:bg-[#FAF9F7] transition-colors">
                          <td className="py-3 px-4 font-mono font-medium text-[#0F172A] whitespace-nowrap">
                            {m.sourceEvent}
                          </td>
                          <td className="py-3 px-3 font-mono text-slate-600 whitespace-nowrap">
                            {m.targetTable}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-semibold ${strat.badge}`}>
                              {strat.label}
                            </span>
                          </td>
                          <td className="py-3 px-3 font-mono text-[11px] text-slate-700">
                            <div>
                              <span className="text-emerald-700 font-semibold">ok:</span>{" "}
                              {m.mappedFields.length ? m.mappedFields.join(", ") : "none"}
                            </div>
                            {m.unmappedFields.length > 0 && (
                              <div className="mt-0.5">
                                <span className="text-amber-700 font-semibold">hold:</span>{" "}
                                {m.unmappedFields.join(", ")}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-slate-600 max-w-sm leading-relaxed">
                            {m.rationale}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Pre-deploy checklist */}
          {result.preDeployChecks.length > 0 && (
            <section className="space-y-3">
              <h3 className="font-display text-lg font-semibold text-[#0F172A]">
                Pre-deploy checklist
              </h3>
              <ul className="ud-card p-5 space-y-2.5">
                {result.preDeployChecks.map((check, i) => (
                  <li key={i} className="flex items-start gap-2.5 text-sm text-slate-700">
                    <CheckCircle2 className="w-4 h-4 text-[#1A73E8] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{check}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

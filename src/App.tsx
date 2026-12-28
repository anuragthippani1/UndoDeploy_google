import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Download, RotateCcw, Sparkles, Terminal } from "lucide-react";
import { ReleaseTimeline } from "./components/ReleaseTimeline.tsx";
import { MetricsStrip } from "./components/MetricsStrip.tsx";
import { TransactionTable } from "./components/TransactionTable.tsx";
import { ReviewQueue } from "./components/ReviewQueue.tsx";
import { SnapshotCompare } from "./components/SnapshotCompare.tsx";
import { DigitalTwin } from "./components/DigitalTwin.tsx";
import { SchemaDiffView } from "./components/SchemaDiffView.tsx";
import { SafetyGateView } from "./components/SafetyGateView.tsx";
import { MigrationRepairView } from "./components/MigrationRepairView.tsx";
import { ChaosLabView } from "./components/ChaosLabView.tsx";
import { CiWorkflowView } from "./components/CiWorkflowView.tsx";
import { DemoJourneyBar } from "./components/DemoJourneyBar.tsx";
import type {
  HealthInfo,
  Incident,
  ReviewAction,
  RunMode,
  RunResult,
  Scenario,
  SchemaPreset,
  TimelineStage,
} from "./types.ts";

type ActiveTab = "schema-diff" | "safety-gate" | "ai-repair" | "chaos-lab" | "rehearsal" | "ci-cd";

function RehearsalSkeleton() {
  return (
    <div aria-busy="true" aria-label="Running isolated SQLite rehearsal" className="space-y-6 animate-pulse">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="ud-card p-5 h-[116px] space-y-3">
            <div className="h-3 w-28 bg-slate-200 rounded" />
            <div className="h-7 w-16 bg-slate-200 rounded" />
            <div className="h-2.5 w-36 bg-slate-100 rounded" />
          </div>
        ))}
      </div>
      <div className="ud-card overflow-hidden">
        <div className="h-10 bg-[#F4F5F7] border-b border-slate-200/80" />
        {[0, 1, 2].map((r) => (
          <div key={r} className="h-12 px-4 flex items-center gap-6 border-b border-slate-100 last:border-b-0">
            <div className="h-3 w-16 bg-slate-200 rounded" />
            <div className="h-3 w-28 bg-slate-200 rounded" />
            <div className="h-3 w-32 bg-slate-100 rounded" />
            <div className="h-3 flex-1 bg-slate-100 rounded" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("schema-diff");

  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [presets, setPresets] = useState<SchemaPreset[]>([]);
  const [timeline, setTimeline] = useState<TimelineStage[]>([]);

  // Real guided journey completion tracking
  const [completedDiff, setCompletedDiff] = useState(false);
  const [completedGate, setCompletedGate] = useState(false);
  const [completedRehearsal, setCompletedRehearsal] = useState(false);
  const [completedReview, setCompletedReview] = useState(false);

  // Shared Schema Diff & Safety Gate state
  const [releaseName, setReleaseName] = useState("Bookings v1 → v2 (Group Tickets)");
  const [oldSchema, setOldSchema] = useState("");
  const [newSchema, setNewSchema] = useState("");

  // Recovery Rehearsal state
  const [selectedScenario, setSelectedScenario] = useState("standard");
  const [activeIncident, setActiveIncident] = useState<Incident | null>(null);
  const [runHistory, setRunHistory] = useState<RunResult[]>([]);
  const [run, setRun] = useState<RunResult | null>(null);
  const [reviews, setReviews] = useState<ReviewAction[]>([]);

  const [bootLoading, setBootLoading] = useState(true);
  const [runningMode, setRunningMode] = useState<RunMode | null>(null);
  const [lastAttemptedMode, setLastAttemptedMode] = useState<RunMode>("offline");
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const loadBootstrap = useCallback(async () => {
    setBootLoading(true);
    setError(null);
    try {
      const [hRes, sRes, pRes] = await Promise.all([
        fetch("/api/health"),
        fetch("/api/scenarios"),
        fetch("/api/schema-presets"),
      ]);
      if (!hRes.ok || !sRes.ok || !pRes.ok) {
        throw new Error("Unable to reach the UndoDeploy backend API.");
      }
      const hData = (await hRes.json()) as HealthInfo;
      const sData = (await sRes.json()) as {
        scenarios: Scenario[];
        timeline: TimelineStage[];
      };
      const pData = (await pRes.json()) as { presets: SchemaPreset[] };

      setHealth(hData);
      setScenarios(sData.scenarios ?? []);
      setTimeline(sData.timeline ?? []);
      setPresets(pData.presets ?? []);

      if (pData.presets && pData.presets.length > 0) {
        const first = pData.presets[0];
        setReleaseName(first.name);
        setOldSchema(first.oldSchema);
        setNewSchema(first.newSchema);
        setSelectedScenario(first.suggestedScenarioId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not connect to UndoDeploy server.");
    } finally {
      setBootLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  const currentScenario = useMemo(
    () => scenarios.find((s) => s.id === selectedScenario) ?? null,
    [scenarios, selectedScenario]
  );

  const heldEvents = useMemo(
    () => (run ? run.events.filter((e) => e.status === "review") : []),
    [run]
  );

  function handleSelectPreset(preset: SchemaPreset) {
    setReleaseName(preset.name);
    setOldSchema(preset.oldSchema);
    setNewSchema(preset.newSchema);
    setSelectedScenario(preset.suggestedScenarioId);
  }

  async function selectRunFromHistory(runId: string) {
    setError(null);
    setStatusNotice(null);
    try {
      const res = await fetch(`/api/runs/${encodeURIComponent(runId)}`);
      if (!res.ok) throw new Error("Failed to load selected run.");
      const data = (await res.json()) as { run: RunResult; reviews: ReviewAction[] };
      setRun(data.run);
      setReviews(data.reviews ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load run history item.");
    }
  }

  async function triggerRun(mode: RunMode) {
    setRunningMode(mode);
    setLastAttemptedMode(mode);
    setError(null);
    setStatusNotice(null);
    try {
      let incident = activeIncident;
      if (!incident || incident.scenarioId !== selectedScenario) {
        const incRes = await fetch("/api/incidents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ scenarioId: selectedScenario }),
        });
        if (!incRes.ok) {
          const payload = (await incRes.json().catch(() => ({}))) as { error?: string };
          throw new Error(payload.error || "Failed to create incident workspace.");
        }
        incident = (await incRes.json()) as Incident;
        setActiveIncident(incident);
      }

      const runRes = await fetch(`/api/incidents/${encodeURIComponent(incident.id)}/runs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      if (!runRes.ok) {
        const payload = (await runRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(payload.error || "Recovery rehearsal failed.");
      }

      const runData = (await runRes.json()) as RunResult;
      setRun(runData);
      setReviews([]);
      setCompletedRehearsal(true);

      const historyRes = await fetch(`/api/incidents/${encodeURIComponent(incident.id)}/runs`);
      if (historyRes.ok) {
        const historyPayload = (await historyRes.json()) as { runs: RunResult[] };
        setRunHistory(historyPayload.runs ?? [runData]);
      } else {
        setRunHistory((prev) => [runData, ...prev]);
      }

      if (mode === "offline") {
        setStatusNotice(
          `Offline rehearsal complete: ${runData.counts.restored} restored, ${runData.counts.review} held, ${runData.counts.duplicate} duplicate skipped.`
        );
      } else if (runData.providerStatus === "ok") {
        setStatusNotice(
          `Gemini rehearsal complete: ${runData.counts.restored} restored, ${runData.counts.review} held, ${runData.counts.duplicate} duplicate skipped.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unexpected error running rehearsal.");
    } finally {
      setRunningMode(null);
    }
  }

  async function handleSubmitReview(
    eventIndex: number,
    disposition: "acknowledged" | "escalated",
    note: string
  ) {
    if (!run) return;
    setError(null);
    const res = await fetch(`/api/runs/${encodeURIComponent(run.runId)}/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventIndex, disposition, note }),
    });
    if (!res.ok) {
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(payload.error || "Failed to record review action.");
    }
    const saved = (await res.json()) as ReviewAction;
    setReviews((prev) => [...prev, saved]);
    setCompletedReview(true);
    setStatusNotice(
      `Recorded "${disposition}" for ${saved.eventId}. The event remains held and was not replayed.`
    );
  }

  function handleScenarioChange(nextId: string) {
    setSelectedScenario(nextId);
    setActiveIncident(null);
    setRunHistory([]);
    setRun(null);
    setReviews([]);
    setError(null);
    setStatusNotice(null);
  }

  const navItems: Array<{ id: ActiveTab; label: string }> = [
    { id: "schema-diff", label: "Schema Diff" },
    { id: "safety-gate", label: "Safety Gate" },
    { id: "ai-repair", label: "AI Repair" },
    { id: "chaos-lab", label: "Chaos Lab" },
    { id: "rehearsal", label: "Twin" },
    { id: "ci-cd", label: "CI/CD" },
  ];

  function handleApplyRepairedSchema(repairedSql: string) {
    setNewSchema(repairedSql);
    setReleaseName((prev) => (prev.includes("(repaired)") ? prev : `${prev} (repaired)`));
    setActiveTab("safety-gate");
  }

  return (
    <div className="min-h-screen bg-[#FAF9F7] text-[#0F172A] flex flex-col">
      {/* Compact light navigation bar (clean 3-zone contract) */}
      <header className="sticky top-0 z-20 bg-white/90 backdrop-blur-md border-b border-slate-200/85">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={() => setActiveTab("schema-diff")}
            className="font-display text-base font-extrabold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] rounded"
          >
            UndoDeploy
          </button>

          <nav
            aria-label="Primary workspace views"
            className="flex items-center gap-4 sm:gap-6 overflow-x-auto"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={active ? "page" : undefined}
                  className={`relative h-14 inline-flex items-center text-xs sm:text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] ${
                    active ? "text-[#1557B0] font-semibold" : "text-slate-600 hover:text-[#0F172A]"
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-[2px] bg-[#1A73E8] rounded-t-full"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="hidden sm:flex items-center shrink-0">
            {activeTab === "rehearsal" && run ? (
              <a
                href={`/api/runs/${encodeURIComponent(run.runId)}/report`}
                className="inline-flex items-center gap-1.5 min-h-[34px] px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#1A73E8] text-white hover:bg-[#1557B0] shadow-xs transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] focus-visible:ring-offset-1"
              >
                <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Export Audit JSON
              </a>
            ) : (
              <button
                type="button"
                onClick={() =>
                  setActiveTab(activeTab === "safety-gate" ? "rehearsal" : "safety-gate")
                }
                className="inline-flex items-center min-h-[34px] px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#1A73E8] text-white hover:bg-[#1557B0] shadow-xs transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] focus-visible:ring-offset-1"
              >
                {activeTab === "safety-gate" ? "Open Twin" : "Safety Gate"}
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-7">
        {/* Clean Editorial Hero Band */}
        <section className="space-y-3">
          <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#0F172A] max-w-4xl [text-wrap:balance]">
            UndoDeploy <span className="text-slate-300 font-light">—</span>{" "}
            <span className="text-[#1A73E8]">Roll back the release, not the users.</span>
          </h1>
          <p className="text-sm sm:text-[15px] text-slate-600 max-w-3xl leading-relaxed">
            Catch breaking database migrations before deploy, enforce rollback safety gates with isolated SQLite rehearsals, and repair unsafe releases with verifiable backward-compatible diffs.
          </p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span>Pre-deploy & post-incident</span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span>No executable AI-generated SQL</span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            {health ? (
              <span>
                Gemini:{" "}
                <strong
                  className={`font-semibold ${
                    health.geminiConfigured ? "text-emerald-700" : "text-amber-700"
                  }`}
                >
                  {health.geminiConfigured
                    ? `Configured (${health.model})`
                    : `Not configured (${health.model})`}
                </strong>
              </span>
            ) : (
              <span>Checking server configuration…</span>
            )}
          </div>
        </section>

        {/* Guided Demo Journey: Analyze → Evaluate → Rehearse → Review */}
        <DemoJourneyBar
          activeTab={activeTab}
          completed={{
            analyze: completedDiff,
            evaluate: completedGate,
            rehearse: completedRehearsal,
            review: completedReview,
          }}
          onNavigate={(tab) => setActiveTab(tab)}
        />

        {/* Tab content */}
        {activeTab === "schema-diff" && (
          <SchemaDiffView
            presets={presets}
            releaseName={releaseName}
            oldSchema={oldSchema}
            newSchema={newSchema}
            onReleaseNameChange={setReleaseName}
            onOldSchemaChange={setOldSchema}
            onNewSchemaChange={setNewSchema}
            onSelectPreset={handleSelectPreset}
            onSendToGate={() => setActiveTab("safety-gate")}
            onDiffComplete={() => setCompletedDiff(true)}
          />
        )}

        {activeTab === "safety-gate" && (
          <SafetyGateView
            releaseName={releaseName}
            oldSchema={oldSchema}
            newSchema={newSchema}
            scenarios={scenarios}
            selectedScenario={selectedScenario}
            onReleaseNameChange={setReleaseName}
            onScenarioChange={setSelectedScenario}
            onEditSchemas={() => setActiveTab("schema-diff")}
            onOpenRepair={() => setActiveTab("ai-repair")}
            onGateComplete={(r) => {
              setCompletedGate(true);
              setCompletedRehearsal(true);
              void r;
            }}
          />
        )}

        {activeTab === "ai-repair" && (
          <MigrationRepairView
            presets={presets}
            releaseName={releaseName}
            oldSchema={oldSchema}
            newSchema={newSchema}
            selectedScenario={selectedScenario}
            onSelectPreset={handleSelectPreset}
            onApplyRepairedSchema={handleApplyRepairedSchema}
            onRepairComplete={(r) => {
              if (r.providerStatus === "ok") setCompletedReview(true);
            }}
          />
        )}

        {activeTab === "chaos-lab" && <ChaosLabView scenarios={scenarios} />}

        {activeTab === "ci-cd" && <CiWorkflowView scenarios={scenarios} />}

        {activeTab === "rehearsal" && (
          <div className="space-y-10 view-enter">
            {!bootLoading && timeline.length > 0 && (
              <ReleaseTimeline stages={timeline} hasRun={run !== null} />
            )}

            <section id="rehearsal" aria-labelledby="rehearsal-heading" className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2
                  id="rehearsal-heading"
                  className="font-display text-lg font-semibold tracking-tight text-[#0F172A]"
                >
                  Recovery rehearsal console
                </h2>
                {activeIncident && (
                  <span className="text-xs font-mono text-slate-500 tabular-nums">
                    Incident {activeIncident.id}
                  </span>
                )}
              </div>

              <div className="ud-card p-5 sm:p-6 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <label
                      htmlFor="scenario-select"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Scenario fixture
                    </label>
                    <select
                      id="scenario-select"
                      value={selectedScenario}
                      disabled={bootLoading || runningMode !== null}
                      onChange={(e) => handleScenarioChange(e.target.value)}
                      className="w-full lg:max-w-md min-h-[42px] px-3 py-2 rounded-lg bg-[#FAF9F7] border border-slate-300 text-sm text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] disabled:opacity-60"
                    >
                      {scenarios.length === 0 ? (
                        <option value="standard">Standard v2 rollback</option>
                      ) : (
                        scenarios.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label} ({s.eventCount} events)
                          </option>
                        ))
                      )}
                    </select>
                    {currentScenario && (
                      <p className="text-xs text-slate-500 leading-relaxed">
                        {currentScenario.description}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      disabled={bootLoading || runningMode !== null}
                      onClick={() => void triggerRun("offline")}
                      className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-lg text-xs sm:text-sm font-medium bg-white hover:bg-[#F4F5F7] border border-slate-300 text-[#0F172A] shadow-xs transition-colors disabled:opacity-50 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]"
                    >
                      <Terminal className="w-4 h-4 shrink-0 text-slate-600" aria-hidden="true" />
                      {runningMode === "offline" ? "Running offline…" : "Offline (Deterministic)"}
                    </button>

                    <button
                      type="button"
                      disabled={bootLoading || runningMode !== null}
                      onClick={() => void triggerRun("gemini")}
                      className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-[#1A73E8] hover:bg-[#1557B0] text-white shadow-xs transition-colors disabled:opacity-50 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] focus-visible:ring-offset-1"
                    >
                      <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                      {runningMode === "gemini" ? "Calling Gemini…" : "Run with Gemini AI"}
                    </button>
                  </div>
                </div>

                {runHistory.length > 1 && (
                  <div className="pt-3 border-t border-slate-200/80 flex flex-wrap items-center gap-3">
                    <label
                      htmlFor="run-history-select"
                      className="text-xs text-slate-500 whitespace-nowrap"
                    >
                      Previous runs:
                    </label>
                    <select
                      id="run-history-select"
                      value={run?.runId ?? ""}
                      onChange={(e) => void selectRunFromHistory(e.target.value)}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#FAF9F7] border border-slate-300 font-mono text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]"
                    >
                      {runHistory.map((item) => (
                        <option key={item.runId} value={item.runId}>
                          {item.runId} · {item.mode} · {item.counts.restored} restored / {item.counts.review} held
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {error && (
                <div
                  role="alert"
                  className="card-enter p-4 rounded-xl bg-red-50 border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5 text-sm text-red-800">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{error}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      scenarios.length === 0 ? void loadBootstrap() : void triggerRun(lastAttemptedMode)
                    }
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium bg-white hover:bg-red-50 border border-red-200 text-red-800 whitespace-nowrap self-start sm:self-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    Retry
                  </button>
                </div>
              )}

              {run && run.mode === "gemini" && run.providerStatus !== "ok" && (
                <div
                  role="alert"
                  className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5 text-sm text-amber-900">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <div className="font-semibold">
                        Gemini mode {run.providerStatus === "failed" ? "failed" : "partially failed"} — no silent fallback executed
                      </div>
                      <p className="text-xs text-amber-800 mt-1 leading-relaxed">
                        {run.providerError || "One or more events could not be validated from Gemini output and were held safely before SQL."}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void triggerRun("offline")}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium bg-white hover:bg-amber-50 border border-amber-300 text-amber-900 whitespace-nowrap self-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                  >
                    Run Offline (Deterministic)
                  </button>
                </div>
              )}

              {statusNotice && !error && (
                <div
                  role="status"
                  aria-live="polite"
                  className="card-enter px-4 py-2.5 rounded-xl bg-[#F4F5F7] border border-slate-200/80 text-xs text-slate-700 font-medium"
                >
                  {statusNotice}
                </div>
              )}
            </section>

            {runningMode !== null ? (
              <RehearsalSkeleton />
            ) : run ? (
              <div key={run.runId} className="space-y-10 view-enter">
                <MetricsStrip run={run} />
                <DigitalTwin run={run} autoPlay />
                <TransactionTable events={run.events} />
                <ReviewQueue
                  runId={run.runId}
                  heldEvents={heldEvents}
                  reviews={reviews}
                  onSubmitReview={handleSubmitReview}
                />
                <SnapshotCompare run={run} />
              </div>
            ) : (
              <section className="ud-card p-10 text-center space-y-4">
                <div className="font-display text-base font-bold text-[#0F172A]">
                  Ready to rehearse recovery
                </div>
                <p className="text-sm text-slate-600 max-w-xl mx-auto leading-relaxed">
                  Choose a scenario fixture above and run either{" "}
                  <strong className="text-[#0F172A] font-semibold">Offline (Deterministic)</strong> or{" "}
                  <strong className="text-[#0F172A] font-semibold">Run with Gemini AI</strong> to launch the animated digital twin, recovery metrics, review queue, and SHA-256 snapshot proof.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    disabled={bootLoading}
                    onClick={() => void triggerRun("offline")}
                    className="min-h-[40px] px-4 py-2 rounded-lg text-xs font-medium bg-white hover:bg-[#F4F5F7] border border-slate-300 text-[#0F172A] shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]"
                  >
                    Run Offline (Deterministic)
                  </button>
                  <button
                    type="button"
                    disabled={bootLoading}
                    onClick={() => void triggerRun("gemini")}
                    className="min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold bg-[#1A73E8] hover:bg-[#1557B0] text-white shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]"
                  >
                    Run with Gemini AI
                  </button>
                </div>
              </section>
            )}
          </div>
        )}
      </main>

      <footer className="border-t border-slate-200/80 bg-white/60 py-6 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
          <span>UndoDeploy · Pre-deploy safety gate & incident recovery platform</span>
          <span>All records are synthetic demo fixtures; no production database connectors are attached.</span>
        </div>
      </footer>
    </div>
  );
}

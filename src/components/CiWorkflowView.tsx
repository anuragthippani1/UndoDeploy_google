import { useEffect, useState } from "react";
import { AlertCircle, Check, CheckCircle2, Copy, Download } from "lucide-react";
import type { GeneratedCiWorkflow, Scenario } from "../types.ts";

interface CiWorkflowViewProps {
  scenarios: Scenario[];
}

export function CiWorkflowView({ scenarios }: CiWorkflowViewProps) {
  const [branch, setBranch] = useState("main");
  const [oldSchemaPath, setOldSchemaPath] = useState("db/schema.baseline.sql");
  const [newSchemaPath, setNewSchemaPath] = useState("db/schema.candidate.sql");
  const [scenarioId, setScenarioId] = useState("standard");
  const [minRecoveryPct, setMinRecoveryPct] = useState(80);
  const [mode, setMode] = useState<"offline" | "gemini">("offline");
  const [failOnWarn, setFailOnWarn] = useState(false);

  const [generated, setGenerated] = useState<GeneratedCiWorkflow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedTarget, setCopiedTarget] = useState<"yaml" | "script" | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/ci-workflow", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        branch,
        oldSchemaPath,
        newSchemaPath,
        scenarioId,
        minRecoveryPct,
        mode,
        failOnWarn,
      }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error((data as { error?: string }).error || "Failed to generate workflow.");
        if (active) {
          setGenerated(data as GeneratedCiWorkflow);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Unexpected error.");
      });
    return () => {
      active = false;
    };
  }, [branch, oldSchemaPath, newSchemaPath, scenarioId, minRecoveryPct, mode, failOnWarn]);

  async function copyContent(target: "yaml" | "script", content: string) {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedTarget(target);
      setTimeout(() => setCopiedTarget(null), 1500);
    } catch {
      // Clipboard unavailable.
    }
  }

  function downloadFile(filename: string, content: string) {
    const baseName = filename.split("/").pop() ?? filename;
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = baseName;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-8 view-enter">
      <section className="space-y-4">
        <div>
          <h2 className="font-display text-xl font-bold tracking-tight text-[#0F172A]">
            CI/CD Integration (GitHub Actions)
          </h2>
          <p className="text-xs text-slate-600 mt-1 max-w-2xl leading-relaxed">
            Run the UndoDeploy Safety Gate automatically on every pull request touching database schema files and fail the check whenever rollback recovery is unsafe.
          </p>
        </div>

        <div className="ud-card p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="ci-branch" className="block text-xs font-semibold text-slate-700">
              Protected branch
            </label>
            <input
              id="ci-branch"
              type="text"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-[#FAF9F7] border border-slate-300 font-mono text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ci-old-path" className="block text-xs font-semibold text-slate-700">
              Baseline schema path
            </label>
            <input
              id="ci-old-path"
              type="text"
              value={oldSchemaPath}
              onChange={(e) => setOldSchemaPath(e.target.value)}
              className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-[#FAF9F7] border border-slate-300 font-mono text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ci-new-path" className="block text-xs font-semibold text-slate-700">
              Candidate schema path
            </label>
            <input
              id="ci-new-path"
              type="text"
              value={newSchemaPath}
              onChange={(e) => setNewSchemaPath(e.target.value)}
              className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-[#FAF9F7] border border-slate-300 font-mono text-xs text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ci-scenario" className="block text-xs font-semibold text-slate-700">
              Rehearsal fixture
            </label>
            <select
              id="ci-scenario"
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
            <label htmlFor="ci-threshold" className="block text-xs font-semibold text-slate-700">
              Min recovery coverage (%)
            </label>
            <select
              id="ci-threshold"
              value={minRecoveryPct}
              onChange={(e) => setMinRecoveryPct(Number(e.target.value))}
              className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-[#FAF9F7] border border-slate-300 font-mono text-xs text-[#0F172A] tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]"
            >
              <option value={50}>50%</option>
              <option value={60}>60%</option>
              <option value={80}>80%</option>
              <option value={100}>100%</option>
            </select>
          </div>

          <div className="flex flex-col justify-center gap-2 text-xs text-slate-700 font-medium">
            <div className="flex items-center gap-4">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="ci-mode"
                  checked={mode === "offline"}
                  onChange={() => setMode("offline")}
                  className="accent-[#1A73E8]"
                />
                Offline
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="ci-mode"
                  checked={mode === "gemini"}
                  onChange={() => setMode("gemini")}
                  className="accent-[#1A73E8]"
                />
                Gemini AI
              </label>
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={failOnWarn}
                onChange={(e) => setFailOnWarn(e.target.checked)}
                className="accent-[#1A73E8]"
              />
              Fail PR check on WARN too
            </label>
          </div>
        </div>

        {error && (
          <div role="alert" className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {generated && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* YAML */}
            <section className="ud-card overflow-hidden">
              <div className="px-4 py-3 bg-[#F4F5F7] border-b border-slate-200/80 flex items-center justify-between gap-2">
                <code className="text-xs font-mono font-medium text-[#1557B0] truncate">
                  {generated.filename}
                </code>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => void copyContent("yaml", generated.yaml)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] rounded"
                  >
                    {copiedTarget === "yaml" ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    Copy
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadFile(generated.filename, generated.yaml)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1A73E8] hover:text-[#1557B0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] rounded"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    Save
                  </button>
                </div>
              </div>
              <pre className="p-4 text-[11px] font-mono text-slate-800 bg-white overflow-x-auto leading-relaxed max-h-[380px]">
                {generated.yaml}
              </pre>
            </section>

            {/* CLI script */}
            <section className="ud-card overflow-hidden">
              <div className="px-4 py-3 bg-[#F4F5F7] border-b border-slate-200/80 flex items-center justify-between gap-2">
                <code className="text-xs font-mono font-medium text-[#1557B0] truncate">
                  {generated.scriptFilename}
                </code>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => void copyContent("script", generated.cliScript)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] rounded"
                  >
                    {copiedTarget === "script" ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    Copy
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadFile(generated.scriptFilename, generated.cliScript)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1A73E8] hover:text-[#1557B0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] rounded"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    Save
                  </button>
                </div>
              </div>
              <pre className="p-4 text-[11px] font-mono text-slate-800 bg-white overflow-x-auto leading-relaxed max-h-[380px]">
                {generated.cliScript}
              </pre>
            </section>
          </div>

          <section className="p-5 rounded-xl border border-slate-200/80 bg-[#F4F5F7] space-y-2.5">
            <h3 className="text-xs font-semibold text-[#0F172A]">Setup checklist</h3>
            <ul className="space-y-2">
              {generated.checklist.map((item, i) => (
                <li key={i} className="flex items-start gap-2 text-xs text-slate-700">
                  <CheckCircle2 className="w-4 h-4 text-[#1A73E8] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}

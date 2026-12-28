import { useState } from "react";
import type { TimelineStage } from "../types.ts";

interface ReleaseTimelineProps {
  stages: TimelineStage[];
  hasRun: boolean;
}

export function ReleaseTimeline({ stages, hasRun }: ReleaseTimelineProps) {
  const [selectedId, setSelectedId] = useState<string>(hasRun ? "rehearsal" : "snapshot");

  const activeStage = stages.find((s) => s.id === selectedId) ?? stages[0];
  if (!stages.length || !activeStage) return null;

  return (
    <section id="timeline" aria-labelledby="timeline-heading" className="space-y-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="timeline-heading"
          className="font-display text-lg font-semibold tracking-tight text-[#0F172A]"
        >
          Release timeline
        </h2>
        <span className="text-xs text-slate-500">
          Select a stage to inspect schema state and recovery impact
        </span>
      </div>

      <div
        role="tablist"
        aria-label="Incident release timeline stages"
        className="ud-card grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 overflow-hidden divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80"
      >
        {stages.map((stage) => {
          const isSelected = stage.id === activeStage.id;
          const isRehearsalComplete = stage.id === "rehearsal" && hasRun;
          return (
            <button
              key={stage.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`timeline-panel-${stage.id}`}
              onClick={() => setSelectedId(stage.id)}
              className={`relative text-left p-4 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1A73E8] ${
                isSelected
                  ? "bg-[#E8F0FE]/60 text-[#0F172A]"
                  : "bg-white text-slate-700 hover:bg-[#F4F5F7]/70"
              }`}
            >
              {isSelected && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-[2px] bg-[#1A73E8]"
                />
              )}
              <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums">
                <span className={isSelected || isRehearsalComplete ? "text-[#1A73E8] font-medium" : "text-slate-500"}>
                  {stage.step}. {stage.timestamp}
                </span>
                {isRehearsalComplete && (
                  <span className="text-emerald-700 font-sans text-[11px] font-semibold">
                    Executed
                  </span>
                )}
              </div>
              <div className="mt-2 font-display text-sm font-semibold text-[#0F172A]">
                {stage.title}
              </div>
              <div className="mt-1 text-xs text-slate-600 leading-relaxed">
                {stage.summary}
              </div>
            </button>
          );
        })}
      </div>

      <div
        key={activeStage.id}
        id={`timeline-panel-${activeStage.id}`}
        role="tabpanel"
        className="card-enter px-5 py-3.5 rounded-xl bg-[#F4F5F7] border border-slate-200/80 flex flex-col md:flex-row md:items-center justify-between gap-2"
      >
        <div className="text-sm text-slate-700 leading-relaxed max-w-4xl">
          <span className="font-semibold text-[#0F172A] mr-2">{activeStage.title}:</span>
          {activeStage.detail}
        </div>
        <div className="text-xs font-mono text-slate-500 whitespace-nowrap shrink-0 tabular-nums">
          Stage {activeStage.step} / 0{stages.length}
        </div>
      </div>
    </section>
  );
}

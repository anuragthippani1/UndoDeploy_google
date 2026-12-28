import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CopyCheck,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  StepForward,
} from "lucide-react";
import type { EventResult, RunResult } from "../types.ts";

interface DigitalTwinProps {
  run: RunResult;
  autoPlay?: boolean;
  title?: string;
}

export function DigitalTwin({
  run,
  autoPlay = false,
  title = "Rollback digital twin",
}: DigitalTwinProps) {
  const total = run.events.length;
  const [processedCount, setProcessedCount] = useState<number>(autoPlay ? 0 : total);
  const [playing, setPlaying] = useState<boolean>(autoPlay);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<EventResult | null>(null);

  useEffect(() => {
    setProcessedCount(autoPlay ? 0 : run.events.length);
    setPlaying(autoPlay);
    setActiveIndex(null);
    setSelectedEvent(run.events[0] ?? null);
  }, [run.runId, autoPlay, run.events]);

  useEffect(() => {
    if (!playing) return;
    if (processedCount >= total) {
      setPlaying(false);
      setActiveIndex(null);
      return;
    }

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      setProcessedCount(total);
      setPlaying(false);
      setActiveIndex(null);
      return;
    }

    setActiveIndex(processedCount);
    const timer = setTimeout(() => {
      setProcessedCount((prev) => prev + 1);
      setActiveIndex(null);
    }, 560);

    return () => clearTimeout(timer);
  }, [playing, processedCount, total]);

  const queued = run.events.slice(processedCount);
  const current = activeIndex !== null ? run.events[activeIndex] ?? null : null;
  const routed = run.events.slice(0, processedCount);
  const restored = routed.filter((e) => e.status === "restored");
  const duplicates = routed.filter((e) => e.status === "duplicate");
  const held = routed.filter((e) => e.status === "review");
  const progressPct = total > 0 ? Math.round((processedCount / total) * 100) : 100;

  function handleReplay() {
    setProcessedCount(0);
    setActiveIndex(null);
    setPlaying(true);
  }

  function handleStep() {
    setPlaying(false);
    setActiveIndex(null);
    setProcessedCount((prev) => Math.min(total, prev + 1));
  }

  function handleReset() {
    setPlaying(false);
    setActiveIndex(null);
    setProcessedCount(0);
  }

  return (
    <section aria-label={title} className="space-y-4 card-enter">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-semibold tracking-tight text-[#0F172A]">
            {title}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            Isolated SQLite sandbox simulation · {processedCount} / {total} events routed ({progressPct}%)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {playing ? (
            <button
              type="button"
              onClick={() => setPlaying(false)}
              className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-medium bg-white hover:bg-[#F4F5F7] border border-slate-200 text-[#0F172A] shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]"
            >
              <Pause className="w-3.5 h-3.5" aria-hidden="true" />
              Pause
            </button>
          ) : (
            <button
              type="button"
              onClick={processedCount >= total ? handleReplay : () => setPlaying(true)}
              className="inline-flex items-center gap-1.5 min-h-[34px] px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[#1A73E8] hover:bg-[#1557B0] text-white shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] focus-visible:ring-offset-1"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              {processedCount >= total ? "Replay Flow" : "Play Flow"}
            </button>
          )}
          <button
            type="button"
            disabled={processedCount >= total}
            onClick={handleStep}
            className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-medium bg-white hover:bg-[#F4F5F7] border border-slate-200 text-slate-700 transition-colors disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]"
          >
            <StepForward className="w-3.5 h-3.5" aria-hidden="true" />
            Step
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-medium bg-white hover:bg-[#F4F5F7] border border-slate-200 text-slate-600 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reset
          </button>
        </div>
      </div>

      {/* Smooth progress bar */}
      <div className="h-1.5 w-full rounded-full bg-slate-200/80 overflow-hidden">
        <div
          className="h-full rounded-full bg-[#1A73E8] transition-all duration-300 ease-out"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Twin flow pipeline */}
      <div className="ud-card grid grid-cols-1 lg:grid-cols-12 overflow-hidden divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80">
        {/* Incoming queue */}
        <div className="lg:col-span-3 p-4 space-y-3 bg-[#FAF9F7]/70">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#0F172A]">Event log</span>
            <span className="font-mono text-slate-500 tabular-nums">{queued.length} queued</span>
          </div>
          <div className="space-y-2 min-h-[140px]">
            {queued.length === 0 ? (
              <div className="text-xs text-slate-400 py-8 text-center">
                All events processed
              </div>
            ) : (
              queued.map((ev) => {
                const isMoving = current?.index === ev.index;
                return (
                  <button
                    key={ev.index}
                    type="button"
                    onClick={() => setSelectedEvent(ev)}
                    className={`w-full text-left px-3 py-2 rounded-lg border text-xs transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] ${
                      isMoving
                        ? "bg-[#E8F0FE] border-[#1A73E8]/50 translate-x-2 shadow-sm scale-[1.02]"
                        : selectedEvent?.index === ev.index
                          ? "bg-white border-[#1A73E8]/40 shadow-xs"
                          : "bg-white border-slate-200/90 hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[#0F172A] tabular-nums">
                      <span className="font-medium">{ev.event.id}</span>
                      <span className="text-[11px] text-slate-400">#{ev.index + 1}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 truncate">{ev.event.type}</div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Validator gate */}
        <div className="lg:col-span-2 p-4 bg-[#F4F5F7] flex flex-col justify-between gap-3">
          <div className="text-xs font-semibold text-[#1557B0] text-center">
            Validator gate
          </div>
          <div className="flex-1 flex flex-col items-center justify-center text-center gap-2 py-4">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center border transition-all duration-200 ${
                current
                  ? "bg-[#E8F0FE] border-[#1A73E8]/40 text-[#1A73E8] gate-active shadow-sm"
                  : "bg-white border-slate-200 text-slate-500"
              }`}
            >
              {current ? (
                <ArrowRight className="w-5 h-5 translate-x-0.5" aria-hidden="true" />
              ) : (
                <ShieldCheck className="w-5 h-5" aria-hidden="true" />
              )}
            </div>
            {current ? (
              <div className="space-y-0.5">
                <div className="font-mono text-xs font-semibold text-[#0F172A] tabular-nums">
                  {current.event.id}
                </div>
                <div className="text-[11px] text-[#1A73E8] font-medium">
                  Validating…
                </div>
              </div>
            ) : (
              <div className="text-[11px] text-slate-500">
                {processedCount >= total ? "Complete" : "Ready"}
              </div>
            )}
          </div>
          <div className="text-[11px] text-slate-500 text-center font-mono tabular-nums">
            {run.mode === "gemini" ? "Gemini + Rules" : "Rules only"}
          </div>
        </div>

        {/* Destination lanes */}
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 bg-white">
          {/* Restored */}
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                Restored
              </span>
              <span className="font-mono font-semibold text-emerald-700 tabular-nums">{restored.length}</span>
            </div>
            <div className="space-y-2 min-h-[140px]">
              {restored.map((ev) => (
                <button
                  key={ev.index}
                  type="button"
                  onClick={() => setSelectedEvent(ev)}
                  className={`lane-arrive w-full text-left px-3 py-2 rounded-lg border text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
                    selectedEvent?.index === ev.index
                      ? "bg-emerald-50 border-emerald-400 shadow-xs"
                      : "bg-emerald-50/55 border-emerald-200/90 hover:border-emerald-300"
                  }`}
                >
                  <div className="font-mono font-semibold text-emerald-900 tabular-nums">{ev.event.id}</div>
                  <div className="text-[11px] text-emerald-700 truncate mt-0.5">
                    {ev.mappedRow?.ticket_id ?? ev.event.type}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Duplicate */}
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                <CopyCheck className="w-3.5 h-3.5" aria-hidden="true" />
                Duplicate
              </span>
              <span className="font-mono font-semibold text-slate-700 tabular-nums">{duplicates.length}</span>
            </div>
            <div className="space-y-2 min-h-[140px]">
              {duplicates.map((ev) => (
                <button
                  key={ev.index}
                  type="button"
                  onClick={() => setSelectedEvent(ev)}
                  className={`lane-arrive w-full text-left px-3 py-2 rounded-lg border text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 ${
                    selectedEvent?.index === ev.index
                      ? "bg-slate-100 border-slate-400 shadow-xs"
                      : "bg-[#F4F5F7] border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <div className="font-mono font-semibold text-[#0F172A] tabular-nums">{ev.event.id}</div>
                  <div className="text-[11px] text-slate-600 truncate mt-0.5">Skipped safely</div>
                </button>
              ))}
            </div>
          </div>

          {/* Review */}
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700">
                <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                Review queue
              </span>
              <span className="font-mono font-semibold text-amber-700 tabular-nums">{held.length}</span>
            </div>
            <div className="space-y-2 min-h-[140px]">
              {held.map((ev) => (
                <button
                  key={ev.index}
                  type="button"
                  onClick={() => setSelectedEvent(ev)}
                  className={`lane-arrive w-full text-left px-3 py-2 rounded-lg border text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 ${
                    selectedEvent?.index === ev.index
                      ? "bg-amber-50 border-amber-400 shadow-xs"
                      : "bg-amber-50/60 border-amber-200/90 hover:border-amber-300"
                  }`}
                >
                  <div className="font-mono font-semibold text-amber-950 tabular-nums">{ev.event.id}</div>
                  <div className="text-[11px] text-amber-800 truncate mt-0.5">
                    {ev.errorCode ?? "Held"}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Selected transaction inspector */}
      {selectedEvent && (
        <div
          key={selectedEvent.index}
          className="card-enter px-4 py-3 rounded-xl bg-[#F4F5F7] border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
        >
          <div className="text-slate-700 leading-relaxed">
            <span className="font-mono font-semibold text-[#0F172A] mr-2 tabular-nums">
              {selectedEvent.event.id} (#{selectedEvent.index + 1})
            </span>
            {selectedEvent.reason}
          </div>
          <span
            className={`font-mono text-[11px] font-semibold px-2.5 py-0.5 rounded-full border whitespace-nowrap shrink-0 ${
              selectedEvent.status === "restored"
                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                : selectedEvent.status === "review"
                  ? "bg-amber-50 text-amber-700 border-amber-200"
                  : "bg-white text-slate-600 border-slate-200"
            }`}
          >
            {selectedEvent.status.toUpperCase()}
          </span>
        </div>
      )}
    </section>
  );
}

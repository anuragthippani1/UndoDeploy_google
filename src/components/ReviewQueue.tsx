import { useState } from "react";
import { AlertTriangle, Check } from "lucide-react";
import type { EventResult, ReviewAction } from "../types.ts";

interface ReviewQueueProps {
  runId: string;
  heldEvents: EventResult[];
  reviews: ReviewAction[];
  onSubmitReview: (
    eventIndex: number,
    disposition: "acknowledged" | "escalated",
    note: string
  ) => Promise<void>;
}

export function ReviewQueue({
  runId,
  heldEvents,
  reviews,
  onSubmitReview,
}: ReviewQueueProps) {
  const [noteByIndex, setNoteByIndex] = useState<Record<number, string>>({});
  const [submittingIndex, setSubmittingIndex] = useState<number | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  async function handleAction(
    eventIndex: number,
    disposition: "acknowledged" | "escalated"
  ) {
    setLocalError(null);
    const rawNote = (noteByIndex[eventIndex] ?? "").trim();
    const note =
      rawNote.length > 0
        ? rawNote
        : disposition === "escalated"
          ? "Escalated for manual schema review."
          : "Acknowledged held event during rollback triage.";

    setSubmittingIndex(eventIndex);
    try {
      await onSubmitReview(eventIndex, disposition, note);
      setNoteByIndex((prev) => ({ ...prev, [eventIndex]: "" }));
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Could not save review action.");
    } finally {
      setSubmittingIndex(null);
    }
  }

  return (
    <section id="review-queue" aria-labelledby="review-queue-heading" className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2
            id="review-queue-heading"
            className="font-display text-lg font-semibold tracking-tight text-[#0F172A]"
          >
            Human review queue
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Recording a note updates the audit trail for run{" "}
            <span className="font-mono text-slate-700 font-medium">{runId}</span>. Held events are never replayed automatically.
          </p>
        </div>
        <span className="text-xs font-mono font-medium text-amber-700 tabular-nums">
          {heldEvents.length} held · {reviews.length} logged
        </span>
      </div>

      {localError && (
        <div
          role="alert"
          className="px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs"
        >
          {localError}
        </div>
      )}

      {heldEvents.length === 0 ? (
        <div className="ud-card p-6 text-sm text-slate-500">
          No events are currently held for review in this run.
        </div>
      ) : (
        <div className="ud-card divide-y divide-slate-200/80 overflow-hidden">
          {heldEvents.map((ev) => {
            const evReviews = reviews.filter((r) => r.eventIndex === ev.index);
            const busy = submittingIndex === ev.index;

            return (
              <div key={ev.index} className="p-5 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="space-y-1.5 max-w-2xl">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                      <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                        {ev.event.id} (#{ev.index + 1})
                      </span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="font-mono text-slate-600">{ev.event.type}</span>
                      {ev.errorCode && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="font-mono font-medium text-amber-700">{ev.errorCode}</span>
                        </>
                      )}
                    </div>
                    <p className="text-sm text-slate-700 leading-relaxed flex items-start gap-2">
                      <AlertTriangle
                        className="w-4 h-4 text-amber-600 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>{ev.reason}</span>
                    </p>
                  </div>

                  <div className="flex flex-col gap-2 w-full lg:w-[360px] shrink-0">
                    <label htmlFor={`review-note-${ev.index}`} className="sr-only">
                      Operator review note for {ev.event.id}
                    </label>
                    <input
                      id={`review-note-${ev.index}`}
                      type="text"
                      maxLength={500}
                      placeholder="Add operator note (optional)…"
                      value={noteByIndex[ev.index] ?? ""}
                      onChange={(e) =>
                        setNoteByIndex((prev) => ({
                          ...prev,
                          [ev.index]: e.target.value,
                        }))
                      }
                      className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#FAF9F7] border border-slate-300 text-xs text-[#0F172A] placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] focus-visible:border-[#1A73E8]"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleAction(ev.index, "acknowledged")}
                        className="flex-1 min-h-[38px] px-3 py-2 rounded-lg text-xs font-medium bg-white hover:bg-[#F4F5F7] border border-slate-300 text-[#0F172A] transition-colors disabled:opacity-50 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]"
                      >
                        {busy ? "Saving…" : "Acknowledge"}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleAction(ev.index, "escalated")}
                        className="flex-1 min-h-[38px] px-3 py-2 rounded-lg text-xs font-semibold bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-800 transition-colors disabled:opacity-50 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                      >
                        {busy ? "Saving…" : "Escalate"}
                      </button>
                    </div>
                  </div>
                </div>

                {evReviews.length > 0 && (
                  <div className="pt-3 border-t border-slate-200/70 space-y-2">
                    <div className="text-xs font-semibold text-slate-500">Audit trail</div>
                    <ul className="space-y-1.5">
                      {evReviews.map((rev) => (
                        <li
                          key={rev.id}
                          className="card-enter flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs text-slate-700"
                        >
                          <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 self-center" aria-hidden="true" />
                          <span
                            className={`font-semibold capitalize ${
                              rev.disposition === "escalated" ? "text-amber-700" : "text-[#0F172A]"
                            }`}
                          >
                            {rev.disposition}
                          </span>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span>{rev.note}</span>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                            {new Date(rev.createdAt).toLocaleTimeString()}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

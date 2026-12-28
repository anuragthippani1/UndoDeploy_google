import { Fragment, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CopyCheck,
} from "lucide-react";
import type { EventResult, EventStatus } from "../types.ts";

interface TransactionTableProps {
  events: EventResult[];
}

type FilterOption = "all" | EventStatus;

function formatAmount(totalCents: unknown): string {
  if (typeof totalCents !== "number" || !Number.isFinite(totalCents)) {
    return "—";
  }
  const major = totalCents / 100;
  return `₹${major.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function sourceLabel(source: EventResult["source"]): string {
  switch (source) {
    case "deterministic":
      return "Deterministic rules";
    case "gemini":
      return "Gemini proposal";
    case "validator_rejected":
      return "Validator rejected";
    case "gemini_error":
      return "Gemini error";
  }
}

export function TransactionTable({ events }: TransactionTableProps) {
  const [filter, setFilter] = useState<FilterOption>("all");
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);

  const counts = useMemo(
    () => ({
      all: events.length,
      restored: events.filter((e) => e.status === "restored").length,
      review: events.filter((e) => e.status === "review").length,
      duplicate: events.filter((e) => e.status === "duplicate").length,
    }),
    [events]
  );

  const filtered = useMemo(
    () => (filter === "all" ? events : events.filter((e) => e.status === filter)),
    [events, filter]
  );

  const filterButtons: Array<{ id: FilterOption; label: string; count: number }> = [
    { id: "all", label: "All", count: counts.all },
    { id: "restored", label: "Restored", count: counts.restored },
    { id: "review", label: "Review", count: counts.review },
    { id: "duplicate", label: "Duplicate", count: counts.duplicate },
  ];

  return (
    <section id="transactions" aria-labelledby="transactions-heading" className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2
            id="transactions-heading"
            className="font-display text-lg font-semibold tracking-tight text-[#0F172A]"
          >
            Transaction validation log
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Every post-snapshot event is validated before touching the isolated SQLite sandbox.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Filter transactions by validation status"
          className="inline-flex items-center p-1 bg-[#F4F5F7] border border-slate-200/80 rounded-lg self-start"
        >
          {filterButtons.map((btn) => {
            const active = filter === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(btn.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all duration-150 whitespace-nowrap shrink-0 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] ${
                  active
                    ? "bg-white text-[#0F172A] shadow-xs"
                    : "text-slate-600 hover:text-[#0F172A]"
                }`}
              >
                {btn.label} ({btn.count})
              </button>
            );
          })}
        </div>
      </div>

      <div className="ud-card overflow-x-auto">
        <table className="w-full text-left text-sm border-collapse min-w-[740px]">
          <thead className="bg-[#F4F5F7] text-xs font-medium text-slate-600 border-b border-slate-200/80">
            <tr>
              <th scope="col" className="py-3 pl-4 pr-2 w-10">
                <span className="sr-only">Inspect row</span>
              </th>
              <th scope="col" className="py-3 px-3">Event</th>
              <th scope="col" className="py-3 px-3">Type</th>
              <th scope="col" className="py-3 px-3">Customer</th>
              <th scope="col" className="py-3 px-3 text-right">Amount</th>
              <th scope="col" className="py-3 px-3">Outcome</th>
              <th scope="col" className="py-3 px-3">Source</th>
              <th scope="col" className="py-3 pl-3 pr-4">Explanation</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 px-4 text-center text-sm text-slate-500">
                  No events match the selected filter.
                </td>
              </tr>
            ) : (
              filtered.map((ev) => {
                const isExpanded = expandedIndex === ev.index;
                const customer =
                  typeof ev.event.payload.customer === "string" ? ev.event.payload.customer : "—";

                return (
                  <Fragment key={`${ev.index}-${ev.event.id}`}>
                    <tr
                      className={`transition-colors duration-150 ${
                        isExpanded ? "bg-[#E8F0FE]/35" : "hover:bg-[#FAF9F7]"
                      }`}
                    >
                      <td className="py-3 pl-4 pr-2">
                        <button
                          type="button"
                          aria-expanded={isExpanded}
                          aria-label={`${isExpanded ? "Collapse" : "Inspect"} event ${ev.event.id}`}
                          onClick={() => setExpandedIndex(isExpanded ? null : ev.index)}
                          className="p-1 rounded-md text-slate-500 hover:text-[#0F172A] hover:bg-slate-200/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]"
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <ChevronRight className="w-4 h-4" aria-hidden="true" />
                          )}
                        </button>
                      </td>
                      <td className="py-3 px-3 font-mono text-xs font-medium text-[#0F172A] whitespace-nowrap tabular-nums">
                        {ev.event.id}
                        <span className="ml-2 text-slate-400 font-normal">#{ev.index + 1}</span>
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {ev.event.type}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-700 whitespace-nowrap">
                        {customer}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-[#0F172A] text-right whitespace-nowrap tabular-nums">
                        {formatAmount(ev.event.payload.total_cents)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {ev.status === "restored" && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            Restored
                          </span>
                        )}
                        {ev.status === "review" && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            Held for review
                          </span>
                        )}
                        {ev.status === "duplicate" && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                            <CopyCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            Duplicate skipped
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-500 whitespace-nowrap">
                        {sourceLabel(ev.source)}
                      </td>
                      <td className="py-3 pl-3 pr-4 text-xs text-slate-600 max-w-sm leading-relaxed">
                        {ev.reason}
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr className="bg-[#FAF9F7]">
                        <td colSpan={8} className="p-4 border-t border-slate-200/70">
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 card-enter">
                            <div>
                              <div className="text-xs font-semibold text-slate-600 mb-2">
                                Raw source event payload
                              </div>
                              <pre className="p-3.5 rounded-lg bg-white border border-slate-200 font-mono text-[11px] text-slate-700 overflow-x-auto leading-relaxed">
                                {JSON.stringify(
                                  {
                                    id: ev.event.id,
                                    type: ev.event.type,
                                    deliveredAt: ev.event.deliveredAt,
                                    payload: ev.event.payload,
                                  },
                                  null,
                                  2
                                )}
                              </pre>
                            </div>
                            <div>
                              <div className="text-xs font-semibold text-slate-600 mb-2">
                                Structured proposal & validator output
                              </div>
                              <pre className="p-3.5 rounded-lg bg-white border border-slate-200 font-mono text-[11px] text-slate-700 overflow-x-auto leading-relaxed">
                                {JSON.stringify(
                                  {
                                    source: ev.source,
                                    errorCode: ev.errorCode,
                                    validationErrors: ev.validationErrors,
                                    proposal: ev.proposal,
                                    mappedRow: ev.mappedRow,
                                  },
                                  null,
                                  2
                                )}
                              </pre>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

import { useState } from "react";
import { Check, Copy, ShieldCheck } from "lucide-react";
import type { RunResult, SnapshotRow } from "../types.ts";

interface SnapshotCompareProps {
  run: RunResult;
}

function formatAmount(totalCents: number): string {
  return `₹${(totalCents / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function RowsTable({ rows }: { rows: SnapshotRow[] }) {
  return (
    <table className="w-full text-left text-xs border-collapse">
      <thead className="text-slate-500 border-b border-slate-200/80">
        <tr>
          <th scope="col" className="py-2 pr-3 font-medium">event_id</th>
          <th scope="col" className="py-2 px-3 font-medium">ticket_id</th>
          <th scope="col" className="py-2 px-3 font-medium">customer</th>
          <th scope="col" className="py-2 pl-3 font-medium text-right">total</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-200/60">
        {rows.map((row) => (
          <tr key={row.event_id}>
            <td className="py-2.5 pr-3 font-mono font-medium text-[#0F172A] whitespace-nowrap tabular-nums">
              {row.event_id}
            </td>
            <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap tabular-nums">
              {row.ticket_id}
            </td>
            <td className="py-2.5 px-3 text-slate-700">{row.customer}</td>
            <td className="py-2.5 pl-3 font-mono text-[#0F172A] text-right whitespace-nowrap tabular-nums">
              {formatAmount(row.total_cents)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function SnapshotCompare({ run }: SnapshotCompareProps) {
  const [copiedKey, setCopiedKey] = useState<"before" | "after" | null>(null);

  async function copyDigest(key: "before" | "after", value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // Clipboard may be unavailable in restricted frames.
    }
  }

  return (
    <section id="snapshot" aria-labelledby="snapshot-heading" className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2
            id="snapshot-heading"
            className="font-display text-lg font-semibold tracking-tight text-[#0F172A]"
          >
            Snapshot proof & SQLite sandbox state
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Canonical SHA-256 digests confirm the original v1 snapshot was never mutated during replay.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1A73E8]">
          <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
          {run.sourceUnchanged ? "SHA-256 match verified" : "SHA-256 mismatch detected"}
        </span>
      </div>

      <div className="ud-card grid grid-cols-1 lg:grid-cols-2 overflow-hidden divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80">
        <div className="p-5 space-y-4">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-[#0F172A]">
              Original v1 snapshot
            </h3>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {run.snapshotRows.length} row{run.snapshotRows.length === 1 ? "" : "s"}
            </span>
          </div>
          <div className="overflow-x-auto">
            <RowsTable rows={run.snapshotRows} />
          </div>
          <div className="pt-3 border-t border-slate-200/80 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-500">Digest before replay</span>
              <button
                type="button"
                onClick={() => copyDigest("before", run.sourceDigestBefore)}
                className="inline-flex items-center gap-1 text-slate-500 hover:text-[#1A73E8] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] rounded"
              >
                {copiedKey === "before" ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                    <span className="text-emerald-700 font-medium">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
            <code className="block p-2.5 rounded-lg bg-[#F4F5F7] font-mono text-[11px] text-slate-700 break-all leading-relaxed tabular-nums">
              {run.sourceDigestBefore}
            </code>
          </div>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-[#0F172A]">
              Isolated SQLite sandbox after replay
            </h3>
            <span className="text-xs font-mono font-semibold text-emerald-700 tabular-nums">
              {run.recoveredRows.length} row{run.recoveredRows.length === 1 ? "" : "s"}
            </span>
          </div>
          <div className="overflow-x-auto">
            <RowsTable rows={run.recoveredRows} />
          </div>
          <div className="pt-3 border-t border-slate-200/80 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-500">Source digest after replay</span>
              <button
                type="button"
                onClick={() => copyDigest("after", run.sourceDigestAfter)}
                className="inline-flex items-center gap-1 text-slate-500 hover:text-[#1A73E8] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] rounded"
              >
                {copiedKey === "after" ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                    <span className="text-emerald-700 font-medium">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
            <code className="block p-2.5 rounded-lg bg-[#E8F0FE]/60 font-mono text-[11px] text-[#1557B0] break-all leading-relaxed tabular-nums">
              {run.sourceDigestAfter}
            </code>
          </div>
        </div>
      </div>
    </section>
  );
}

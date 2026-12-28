import { Check, ChevronRight } from "lucide-react";

export type JourneyTab =
  | "schema-diff"
  | "safety-gate"
  | "rehearsal"
  | "ai-repair";

interface DemoJourneyBarProps {
  activeTab: string;
  completed: {
    analyze: boolean;
    evaluate: boolean;
    rehearse: boolean;
    review: boolean;
  };
  onNavigate: (tab: JourneyTab) => void;
}

export function DemoJourneyBar({
  activeTab,
  completed,
  onNavigate,
}: DemoJourneyBarProps) {
  const steps: Array<{
    key: keyof DemoJourneyBarProps["completed"];
    number: string;
    label: string;
    hint: string;
    tab: JourneyTab;
    matches: string[];
  }> = [
    {
      key: "analyze",
      number: "1",
      label: "Analyze",
      hint: "Diff old & new schemas",
      tab: "schema-diff",
      matches: ["schema-diff"],
    },
    {
      key: "evaluate",
      number: "2",
      label: "Evaluate",
      hint: "Run safety gate",
      tab: "safety-gate",
      matches: ["safety-gate"],
    },
    {
      key: "rehearse",
      number: "3",
      label: "Rehearse",
      hint: "Watch digital twin",
      tab: "rehearsal",
      matches: ["rehearsal", "chaos-lab"],
    },
    {
      key: "review",
      number: "4",
      label: "Review",
      hint: "Repair or export audit",
      tab: "ai-repair",
      matches: ["ai-repair", "ci-cd"],
    },
  ];

  return (
    <nav
      aria-label="Guided recovery demo journey"
      className="ud-card p-2 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-0"
    >
      {steps.map((step, idx) => {
        const isCurrent = step.matches.includes(activeTab);
        const isDone = completed[step.key];

        return (
          <div key={step.key} className="flex-1 flex items-center min-w-0">
            <button
              type="button"
              onClick={() => onNavigate(step.tab)}
              aria-current={isCurrent ? "step" : undefined}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-left transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] ${
                isCurrent
                  ? "bg-[#E8F0FE] text-[#1557B0]"
                  : "hover:bg-[#F4F5F7] text-[#0F172A]"
              }`}
            >
              <span
                className={`w-6 h-6 rounded-full inline-flex items-center justify-center text-xs font-semibold shrink-0 transition-colors ${
                  isDone
                    ? "bg-emerald-600 text-white"
                    : isCurrent
                      ? "bg-[#1A73E8] text-white"
                      : "bg-slate-200 text-slate-700"
                }`}
              >
                {isDone ? (
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  step.number
                )}
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-semibold truncate">
                  {step.label}
                </span>
                <span
                  className={`block text-[11px] truncate ${
                    isCurrent ? "text-[#1A73E8]" : "text-slate-500"
                  }`}
                >
                  {step.hint}
                </span>
              </span>
            </button>
            {idx < steps.length - 1 && (
              <ChevronRight
                className="hidden sm:block w-4 h-4 text-slate-300 shrink-0 mx-0.5"
                aria-hidden="true"
              />
            )}
          </div>
        );
      })}
    </nav>
  );
}

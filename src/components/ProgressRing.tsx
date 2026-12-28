import { useEffect, useState } from "react";
import type { GateVerdict } from "../types.ts";

interface ProgressRingProps {
  percentage: number;
  verdict: GateVerdict;
  size?: number;
  strokeWidth?: number;
  label?: string;
}

export function ProgressRing({
  percentage,
  verdict,
  size = 84,
  strokeWidth = 7,
  label = "Coverage",
}: ProgressRingProps) {
  const clamped = Math.max(0, Math.min(100, percentage));
  const [animatedPct, setAnimatedPct] = useState(0);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      setAnimatedPct(clamped);
      return;
    }

    const frame = requestAnimationFrame(() => setAnimatedPct(clamped));
    return () => cancelAnimationFrame(frame);
  }, [clamped]);

  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (animatedPct / 100) * circumference;

  const strokeColor =
    verdict === "PASS" ? "#059669" : verdict === "WARN" ? "#D97706" : "#DC2626";
  const trackColor =
    verdict === "PASS" ? "#D1FAE5" : verdict === "WARN" ? "#FEF3C7" : "#FEE2E2";
  const textColor =
    verdict === "PASS"
      ? "text-emerald-700"
      : verdict === "WARN"
        ? "text-amber-700"
        : "text-red-700";

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${label}: ${clamped}%`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{
            transition: "stroke-dashoffset 550ms cubic-bezier(0.16, 1, 0.3, 1)",
          }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className={`font-mono text-base font-semibold tabular-nums ${textColor}`}>
          {clamped}%
        </span>
        <span className="text-[9px] font-medium text-slate-500 mt-1">{label}</span>
      </div>
    </div>
  );
}

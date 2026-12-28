import crypto from "node:crypto";
import { INITIAL_SNAPSHOT, SCENARIOS } from "./fixtures.ts";
import { runRecovery, type RunMode, type RunResult } from "./replay.ts";
import {
  analyzeSchemaDiff,
  computeDeterministicSchemaDiff,
  type SchemaDiffCallOptions,
  type SchemaDiffResult,
} from "./schemaDiff.ts";
import type { GeminiCallOptions } from "./gemini.ts";

export type GateVerdict = "PASS" | "WARN" | "BLOCK";

export interface GateCheck {
  id: string;
  label: string;
  status: GateVerdict;
  metric: string;
  detail: string;
}

export interface SafetyGateReport {
  gateId: string;
  releaseName: string;
  scenarioId: string;
  mode: RunMode;
  minRecoveryPct: number;
  evaluatedAt: string;
  verdict: GateVerdict;
  verdictSummary: string;
  recoveryCoveragePct: number;
  schemaDiff: SchemaDiffResult;
  rehearsal: RunResult;
  checks: GateCheck[];
}

export interface EvaluateSafetyGateInput {
  releaseName: string;
  oldSchema: string;
  newSchema: string;
  scenarioId: string;
  mode: RunMode;
  minRecoveryPct?: number;
  schemaDiffOptions?: SchemaDiffCallOptions;
  geminiOptions?: GeminiCallOptions;
}

export async function evaluateSafetyGate(
  input: EvaluateSafetyGateInput
): Promise<SafetyGateReport> {
  const scenario = SCENARIOS[input.scenarioId];
  if (!scenario) {
    throw new Error(`Unknown scenario: ${input.scenarioId}`);
  }

  const releaseName = input.releaseName.trim().slice(0, 120) || "Candidate release";
  const minRecoveryPct =
    typeof input.minRecoveryPct === "number" &&
    Number.isFinite(input.minRecoveryPct) &&
    input.minRecoveryPct >= 0 &&
    input.minRecoveryPct <= 100
      ? Math.round(input.minRecoveryPct)
      : 60;

  // Run independent deterministic ground-truth diff even when Gemini mode is selected
  // so destructive schema drops can never slip past policy checks.
  const deterministicDiff = computeDeterministicSchemaDiff(
    releaseName,
    input.oldSchema,
    input.newSchema
  );

  const [schemaDiff, rehearsal] = await Promise.all([
    analyzeSchemaDiff(
      releaseName,
      input.oldSchema,
      input.newSchema,
      input.mode,
      input.schemaDiffOptions
    ),
    runRecovery(
      input.scenarioId,
      INITIAL_SNAPSHOT,
      scenario.events,
      input.mode,
      input.geminiOptions
    ),
  ]);

  const effectiveTotal = Math.max(1, rehearsal.counts.total - rehearsal.counts.duplicate);
  const recoveryCoveragePct = Math.round((rehearsal.counts.restored / effectiveTotal) * 100);

  const criticalCount = Math.max(
    deterministicDiff.counts.critical,
    schemaDiff.counts.critical
  );
  const warningCount = Math.max(
    deterministicDiff.counts.warning,
    schemaDiff.counts.warning
  );

  const checks: GateCheck[] = [];

  // 1. Snapshot immutability
  checks.push({
    id: "snapshot-integrity",
    label: "Snapshot immutability (SHA-256)",
    status: rehearsal.sourceUnchanged ? "PASS" : "BLOCK",
    metric: rehearsal.sourceUnchanged ? "Digest match" : "Mismatch",
    detail: rehearsal.sourceUnchanged
      ? `Original snapshot hash ${rehearsal.sourceDigestBefore.slice(0, 12)}… matched before and after isolated SQLite replay.`
      : "Source snapshot digest changed during rehearsal — deployment blocked.",
  });

  // 2. Schema compatibility & rollback risk
  let schemaStatus: GateVerdict = "PASS";
  if (schemaDiff.providerStatus === "failed") {
    schemaStatus = "BLOCK";
  } else if (criticalCount > 0) {
    schemaStatus = "BLOCK";
  } else if (warningCount > 0) {
    schemaStatus = "WARN";
  }
  checks.push({
    id: "schema-compatibility",
    label: "Schema compatibility & breaking changes",
    status: schemaStatus,
    metric:
      schemaDiff.providerStatus === "failed"
        ? "AI failed"
        : `${criticalCount} critical · ${warningCount} warning`,
    detail:
      schemaDiff.providerStatus === "failed"
        ? `Gemini schema analysis failed without silent fallback: ${schemaDiff.providerError ?? "unknown error"}`
        : criticalCount > 0
          ? `${criticalCount} critical breaking change(s) prevent lossless automated rollback. Expand-and-contract migration required.`
          : warningCount > 0
            ? `${warningCount} warning(s) require holding incompatible records in the review queue during rollback.`
            : "Only backward-compatible additive changes detected.",
  });

  // 3. Rehearsal provider execution
  let providerStatusCheck: GateVerdict = "PASS";
  if (rehearsal.providerStatus === "failed") providerStatusCheck = "BLOCK";
  else if (rehearsal.providerStatus === "degraded") providerStatusCheck = "WARN";
  checks.push({
    id: "provider-health",
    label: "Analysis provider execution",
    status: providerStatusCheck,
    metric: rehearsal.mode === "gemini" ? `Gemini (${rehearsal.providerStatus})` : "Offline (ok)",
    detail:
      rehearsal.providerStatus === "ok"
        ? `All ${rehearsal.counts.total} events were evaluated cleanly in ${rehearsal.mode} mode.`
        : rehearsal.providerError ?? "One or more Gemini proposals failed validation and were held before SQL.",
  });

  // 4. Recovery coverage ratio vs threshold
  let coverageStatus: GateVerdict = "PASS";
  if (rehearsal.counts.restored === 0 && rehearsal.counts.total > 0) {
    coverageStatus = "BLOCK";
  } else if (recoveryCoveragePct < minRecoveryPct) {
    coverageStatus = "BLOCK";
  } else if (rehearsal.counts.review > 0) {
    coverageStatus = "WARN";
  }
  checks.push({
    id: "recovery-coverage",
    label: `Recovery coverage (target ≥ ${minRecoveryPct}%)`,
    status: coverageStatus,
    metric: `${recoveryCoveragePct}% (${rehearsal.counts.restored}/${effectiveTotal})`,
    detail:
      coverageStatus === "BLOCK"
        ? `Only ${recoveryCoveragePct}% of non-duplicate events replayed safely, below the ${minRecoveryPct}% deployment threshold.`
        : rehearsal.counts.review > 0
          ? `${recoveryCoveragePct}% recovered automatically; ${rehearsal.counts.review} event(s) cleanly quarantined for operator review.`
          : `100% of non-duplicate events recovered cleanly in isolated SQLite sandbox.`,
  });

  // 5. Idempotency & conflict containment
  const hasValidatorRejection = rehearsal.events.some((e) => e.source === "validator_rejected");
  checks.push({
    id: "idempotency-conflicts",
    label: "Idempotency & constraint containment",
    status: hasValidatorRejection ? "BLOCK" : rehearsal.counts.duplicate > 0 ? "PASS" : "PASS",
    metric: hasValidatorRejection
      ? "Proposal rejected"
      : `${rehearsal.counts.duplicate} dup skipped`,
    detail: hasValidatorRejection
      ? "At least one proposal failed strict deterministic validation and was blocked before SQL execution."
      : "Prepared SQLite uniqueness/PK checks cleanly isolated duplicates and payload conflicts.",
  });

  // 6. Operator review path readiness
  checks.push({
    id: "review-queue-path",
    label: "Human review queue readiness",
    status: rehearsal.counts.review > 0 ? "WARN" : "PASS",
    metric: `${rehearsal.counts.review} queued`,
    detail:
      rehearsal.counts.review > 0
        ? `${rehearsal.counts.review} event(s) require an acknowledged/escalated sign-off path if rollback occurs.`
        : "No manual intervention events queued in this rehearsal.",
  });

  let verdict: GateVerdict = "PASS";
  if (checks.some((c) => c.status === "BLOCK")) {
    verdict = "BLOCK";
  } else if (checks.some((c) => c.status === "WARN")) {
    verdict = "WARN";
  }

  const verdictSummary =
    verdict === "PASS"
      ? `Release "${releaseName}" has a verified automated recovery path (${recoveryCoveragePct}% replay coverage, 0 critical schema breaks).`
      : verdict === "WARN"
        ? `Release "${releaseName}" has a conditional recovery path (${recoveryCoveragePct}% automated replay, ${rehearsal.counts.review} event(s) held for manual review, ${warningCount} schema warning(s)).`
        : `Release "${releaseName}" is blocked from safe auto-rollback (${criticalCount} critical schema break(s), ${recoveryCoveragePct}% replay coverage). Remediate before deploying.`;

  return {
    gateId: `gate-${crypto.randomBytes(4).toString("hex")}`,
    releaseName,
    scenarioId: input.scenarioId,
    mode: input.mode,
    minRecoveryPct,
    evaluatedAt: new Date().toISOString(),
    verdict,
    verdictSummary,
    recoveryCoveragePct,
    schemaDiff,
    rehearsal,
    checks,
  };
}

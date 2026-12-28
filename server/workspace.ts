import crypto from "node:crypto";
import { INITIAL_SNAPSHOT, SCENARIOS, TIMELINE_STAGES } from "./fixtures.ts";
import { runRecovery, type RunResult } from "./replay.ts";
import { getGeminiConfig } from "./gemini.ts";
import type { SchemaDiffResult } from "./schemaDiff.ts";
import type { SafetyGateReport } from "./safetyGate.ts";

export interface Incident {
  id: string;
  scenarioId: string;
  label: string;
  description: string;
  createdAt: string;
}

export interface ReviewAction {
  id: string;
  runId: string;
  eventIndex: number;
  eventId: string;
  disposition: "acknowledged" | "escalated";
  note: string;
  createdAt: string;
}

const incidents = new Map<string, Incident>();
const runs = new Map<string, RunResult>();
const incidentRuns = new Map<string, string[]>();
const reviewActions = new Map<string, ReviewAction[]>();

export function listScenarios() {
  return Object.entries(SCENARIOS).map(([id, s]) => ({
    id,
    label: s.label,
    description: s.description,
    eventCount: s.events.length,
  }));
}

export function getTimelineStages() {
  return TIMELINE_STAGES;
}

export function createIncident(scenarioId: string): Incident {
  const scenario = SCENARIOS[scenarioId];
  if (!scenario) {
    throw new Error(`Unknown scenario: ${scenarioId}`);
  }
  const incident: Incident = {
    id: `inc-${crypto.randomBytes(4).toString("hex")}`,
    scenarioId,
    label: scenario.label,
    description: scenario.description,
    createdAt: new Date().toISOString(),
  };
  incidents.set(incident.id, incident);
  incidentRuns.set(incident.id, []);
  return incident;
}

export async function executeIncidentRun(
  incidentId: string,
  mode: "offline" | "gemini"
): Promise<RunResult> {
  const incident = incidents.get(incidentId);
  if (!incident) {
    throw new Error("Incident not found.");
  }
  const scenario = SCENARIOS[incident.scenarioId];

  const result = await runRecovery(incident.scenarioId, INITIAL_SNAPSHOT, scenario.events, mode);
  runs.set(result.runId, result);
  reviewActions.set(result.runId, []);
  const list = incidentRuns.get(incidentId) ?? [];
  list.unshift(result.runId);
  incidentRuns.set(incidentId, list);
  return result;
}

export function getIncidentRuns(incidentId: string): RunResult[] {
  const ids = incidentRuns.get(incidentId) ?? [];
  return ids.map((id) => runs.get(id)!).filter(Boolean);
}

export function getRun(runId: string): { run: RunResult; reviews: ReviewAction[] } | null {
  const run = runs.get(runId);
  if (!run) return null;
  return { run, reviews: reviewActions.get(runId) ?? [] };
}

export function addReviewAction(
  runId: string,
  eventIndex: number,
  disposition: "acknowledged" | "escalated",
  note: string
): ReviewAction {
  const run = runs.get(runId);
  if (!run) throw new Error("Run not found.");
  const target = run.events.find((e) => e.index === eventIndex);
  if (!target) throw new Error("Event not found in run.");
  if (target.status !== "review") {
    throw new Error("Only held events in review status can be reviewed.");
  }
  const boundedNote = note.trim().slice(0, 500);
  if (!boundedNote) throw new Error("Review note cannot be empty.");

  const action: ReviewAction = {
    id: `rev-${crypto.randomBytes(4).toString("hex")}`,
    runId,
    eventIndex,
    eventId: target.event.id,
    disposition,
    note: boundedNote,
    createdAt: new Date().toISOString(),
  };
  const existing = reviewActions.get(runId) ?? [];
  existing.push(action);
  reviewActions.set(runId, existing);
  return action;
}

const MAX_STORED_RECORDS = 50;
const schemaDiffs = new Map<string, SchemaDiffResult>();
const schemaDiffOrder: string[] = [];
const safetyGates = new Map<string, SafetyGateReport>();
const safetyGateOrder: string[] = [];

export function saveSchemaDiff(result: SchemaDiffResult): SchemaDiffResult {
  schemaDiffs.set(result.diffId, result);
  schemaDiffOrder.unshift(result.diffId);
  if (schemaDiffOrder.length > MAX_STORED_RECORDS) {
    const oldest = schemaDiffOrder.pop();
    if (oldest) schemaDiffs.delete(oldest);
  }
  return result;
}

export function listSchemaDiffs(): SchemaDiffResult[] {
  return schemaDiffOrder.map((id) => schemaDiffs.get(id)!).filter(Boolean);
}

export function saveSafetyGate(report: SafetyGateReport): SafetyGateReport {
  safetyGates.set(report.gateId, report);
  safetyGateOrder.unshift(report.gateId);
  if (safetyGateOrder.length > MAX_STORED_RECORDS) {
    const oldest = safetyGateOrder.pop();
    if (oldest) safetyGates.delete(oldest);
  }
  return report;
}

export function listSafetyGates(): SafetyGateReport[] {
  return safetyGateOrder.map((id) => safetyGates.get(id)!).filter(Boolean);
}

export function getSafetyGate(gateId: string): SafetyGateReport | null {
  return safetyGates.get(gateId) ?? null;
}

export function buildAuditReport(runId: string) {
  const data = getRun(runId);
  if (!data) return null;
  const { run, reviews } = data;
  return {
    reportVersion: "1.0",
    generatedAt: new Date().toISOString(),
    product: "UndoDeploy",
    tagline: "Roll back the release, not the users.",
    runId: run.runId,
    scenarioId: run.scenarioId,
    providerMode: run.mode,
    providerStatus: run.providerStatus,
    providerError: run.providerError,
    geminiModel: run.mode === "gemini" ? (run.model ?? getGeminiConfig().model) : null,
    snapshotDigestBefore: run.sourceDigestBefore,
    snapshotDigestAfter: run.sourceDigestAfter,
    sourceUnchanged: run.sourceUnchanged,
    baselineNewEventsRecovered: run.baselineNewRecovered,
    counts: run.counts,
    initialSnapshot: INITIAL_SNAPSHOT,
    recoveredRows: run.recoveredRows,
    eventResults: run.events,
    reviewTrail: reviews,
  };
}

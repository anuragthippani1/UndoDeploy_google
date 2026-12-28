export interface HealthInfo {
  status: string;
  geminiConfigured: boolean;
  model: string;
  timestamp: string;
}

export interface Scenario {
  id: string;
  label: string;
  description: string;
  eventCount: number;
}

export interface TimelineStage {
  id: string;
  step: string;
  title: string;
  timestamp: string;
  summary: string;
  detail: string;
}

export interface SnapshotRow {
  event_id: string;
  ticket_id: string;
  customer: string;
  total_cents: number;
}

export interface PostSnapshotEvent {
  id: string;
  type: string;
  deliveredAt: string;
  payload: Record<string, unknown>;
}

export interface EventProposal {
  decision: "replay" | "review";
  reason: string;
  event_id: string | null;
  ticket_id: string | null;
  customer: string | null;
  total_cents: number | null;
}

export type EventStatus = "restored" | "review" | "duplicate";
export type RunMode = "offline" | "gemini";
export type ProposalSource = "deterministic" | "gemini" | "validator_rejected" | "gemini_error";

export interface EventResult {
  index: number;
  event: PostSnapshotEvent;
  status: EventStatus;
  reason: string;
  source: ProposalSource;
  proposal: EventProposal | null;
  mappedRow: SnapshotRow | null;
  validationErrors: string[];
  errorCode: string | null;
}

export interface RunResult {
  runId: string;
  scenarioId: string;
  mode: RunMode;
  model: string | null;
  providerStatus: "ok" | "degraded" | "failed";
  providerError: string | null;
  executedAt: string;
  durationMs: number;
  sourceDigestBefore: string;
  sourceDigestAfter: string;
  sourceUnchanged: boolean;
  baselineNewRecovered: number;
  counts: {
    restored: number;
    review: number;
    duplicate: number;
    total: number;
  };
  snapshotRows: SnapshotRow[];
  recoveredRows: SnapshotRow[];
  events: EventResult[];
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

export interface Incident {
  id: string;
  scenarioId: string;
  label: string;
  description: string;
  createdAt: string;
}

export interface ParsedColumn {
  name: string;
  type: string;
  notNull: boolean;
  primaryKey: boolean;
  unique: boolean;
  hasDefault: boolean;
  defaultValue: string | null;
  checkClause: string | null;
  raw: string;
}

export interface ParsedTable {
  name: string;
  columns: ParsedColumn[];
  tableConstraints: string[];
}

export type ChangeSeverity = "critical" | "warning" | "info";
export type RollbackRisk = "low" | "medium" | "high" | "critical";
export type MappingStrategy = "direct_copy" | "transform_with_default" | "hold_for_review";

export interface BreakingChange {
  id: string;
  severity: ChangeSeverity;
  category:
    | "table_dropped"
    | "table_added"
    | "column_dropped"
    | "column_added"
    | "type_changed"
    | "constraint_changed"
    | "nullability_changed";
  target: string;
  description: string;
  rollbackImpact: string;
  recommendation: string;
}

export interface EventMappingProposal {
  sourceEvent: string;
  targetTable: string;
  strategy: MappingStrategy;
  confidence: "high" | "medium" | "low";
  mappedFields: string[];
  unmappedFields: string[];
  rationale: string;
}

export interface SchemaPreset {
  id: string;
  name: string;
  description: string;
  suggestedScenarioId: string;
  oldSchema: string;
  newSchema: string;
}

export interface SchemaDiffResult {
  diffId: string;
  name: string;
  mode: "offline" | "gemini";
  model: string | null;
  providerStatus: "ok" | "failed";
  providerError: string | null;
  analyzedAt: string;
  durationMs: number;
  oldDigest: string;
  newDigest: string;
  summary: string;
  rollbackRisk: RollbackRisk;
  oldTables: ParsedTable[];
  newTables: ParsedTable[];
  breakingChanges: BreakingChange[];
  eventMappings: EventMappingProposal[];
  preDeployChecks: string[];
  counts: {
    critical: number;
    warning: number;
    info: number;
    total: number;
  };
}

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

export interface RepairChangeItem {
  target: string;
  changeType:
    | "restore_table"
    | "restore_column"
    | "preserve_type"
    | "make_nullable"
    | "keep_constraint"
    | "keep_additive";
  explanation: string;
  safetyBenefit: string;
}

export interface MigrationRepairResult {
  repairId: string;
  releaseName: string;
  mode: RunMode;
  model: string | null;
  providerStatus: "ok" | "failed";
  providerError: string | null;
  createdAt: string;
  durationMs: number;
  oldSchema: string;
  originalNewSchema: string;
  repairedSchema: string;
  summary: string;
  changes: RepairChangeItem[];
  notes: string[];
  beforeGate: SafetyGateReport;
  afterGate: SafetyGateReport | null;
  schemaCheckBefore: GateVerdict;
  schemaCheckAfter: GateVerdict | null;
  criticalDelta: number;
  warningDelta: number;
}

export interface ChaosInvariant {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface ChaosLabResult {
  chaosId: string;
  seed: number;
  scenarioId: string;
  executedAt: string;
  injectedCounts: {
    baseEvents: number;
    duplicates: number;
    missingFields: number;
    negativeAmounts: number;
    idConflicts: number;
    ticketConflicts: number;
    shuffled: boolean;
    badAiProposalInjected: boolean;
    totalEvents: number;
  };
  invariantsPassed: number;
  invariantsTotal: number;
  invariants: ChaosInvariant[];
  run: RunResult;
}

export interface GeneratedCiWorkflow {
  filename: string;
  scriptFilename: string;
  yaml: string;
  cliScript: string;
  checklist: string[];
}

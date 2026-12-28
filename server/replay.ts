import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import type { PostSnapshotEvent, SnapshotRow } from "./fixtures.ts";
import {
  GeminiProposalError,
  getGeminiConfig,
  proposeWithGemini,
  type GeminiCallOptions,
} from "./gemini.ts";

export type EventStatus = "restored" | "review" | "duplicate";
export type RunMode = "offline" | "gemini";
export type ProposalSource = "deterministic" | "gemini" | "validator_rejected" | "gemini_error";

export interface EventProposal {
  decision: "replay" | "review";
  reason: string;
  event_id: string | null;
  ticket_id: string | null;
  customer: string | null;
  total_cents: number | null;
}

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

export interface RunCounts {
  restored: number;
  review: number;
  duplicate: number;
  total: number;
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
  counts: RunCounts;
  snapshotRows: SnapshotRow[];
  recoveredRows: SnapshotRow[];
  events: EventResult[];
}

const REQUIRED_PROPOSAL_KEYS = [
  "customer",
  "decision",
  "event_id",
  "reason",
  "ticket_id",
  "total_cents",
] as const;

const MAX_REASON_LENGTH = 500;

export function computeCanonicalDigest(rows: ReadonlyArray<Readonly<SnapshotRow>>): string {
  const normalized = [...rows]
    .map((row) => ({
      customer: row.customer,
      event_id: row.event_id,
      ticket_id: row.ticket_id,
      total_cents: row.total_cents,
    }))
    .sort((a, b) => a.event_id.localeCompare(b.event_id));
  return crypto.createHash("sha256").update(JSON.stringify(normalized)).digest("hex");
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isPositiveSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

export function extractValidSinglePayload(event: PostSnapshotEvent): {
  ok: true;
  row: SnapshotRow;
} | {
  ok: false;
  reason: string;
} {
  if (event.type !== "booking.single") {
    return {
      ok: false,
      reason: `Event type "${event.type}" is incompatible with the v1 single-ticket bookings schema and requires human review.`,
    };
  }
  const { ticket_id, customer, total_cents } = event.payload;
  if (!isNonEmptyString(event.id)) {
    return { ok: false, reason: "Event is missing a non-empty event_id." };
  }
  if (!isNonEmptyString(ticket_id)) {
    return { ok: false, reason: "Payload ticket_id must be a non-empty string." };
  }
  if (!isNonEmptyString(customer)) {
    return { ok: false, reason: "Payload customer must be a non-empty string." };
  }
  if (!isPositiveSafeInteger(total_cents)) {
    return {
      ok: false,
      reason: `Payload total_cents (${String(total_cents)}) must be a positive safe integer.`,
    };
  }
  return {
    ok: true,
    row: {
      event_id: event.id,
      ticket_id,
      customer,
      total_cents,
    },
  };
}

export function proposeOfflineMapping(event: PostSnapshotEvent): EventProposal {
  const checked = extractValidSinglePayload(event);
  if (!checked.ok) {
    return {
      decision: "review",
      reason: checked.reason,
      event_id: null,
      ticket_id: null,
      customer: null,
      total_cents: null,
    };
  }
  return {
    decision: "replay",
    reason: `Compatible booking.single event mapped verbatim to v1 bookings row (${checked.row.ticket_id}, ${checked.row.total_cents} cents).`,
    event_id: checked.row.event_id,
    ticket_id: checked.row.ticket_id,
    customer: checked.row.customer,
    total_cents: checked.row.total_cents,
  };
}

export function validateProposalStrictly(
  event: PostSnapshotEvent,
  rawProposal: unknown
): { ok: true; proposal: EventProposal } | { ok: false; errors: string[] } {
  const errors: string[] = [];

  if (typeof rawProposal !== "object" || rawProposal === null || Array.isArray(rawProposal)) {
    return { ok: false, errors: ["Proposal must be a plain JSON object."] };
  }

  const record = rawProposal as Record<string, unknown>;
  const actualKeys = Object.keys(record).sort();
  const extraKeys = actualKeys.filter(
    (k) => !(REQUIRED_PROPOSAL_KEYS as ReadonlyArray<string>).includes(k)
  );
  const missingKeys = REQUIRED_PROPOSAL_KEYS.filter((k) => !(k in record));

  if (extraKeys.length > 0) {
    errors.push(`Unexpected extra field(s) rejected before SQL: ${extraKeys.join(", ")}.`);
  }
  if (missingKeys.length > 0) {
    errors.push(`Missing required field(s): ${missingKeys.join(", ")}.`);
  }

  const decision = record.decision;
  if (decision !== "replay" && decision !== "review") {
    errors.push('Field "decision" must be exactly "replay" or "review".');
  }

  const reason = record.reason;
  if (!isNonEmptyString(reason)) {
    errors.push('Field "reason" must be a non-empty string.');
  } else if (reason.length > MAX_REASON_LENGTH) {
    errors.push(`Field "reason" exceeds maximum length of ${MAX_REASON_LENGTH} characters.`);
  }

  if (decision === "review") {
    for (const field of ["event_id", "ticket_id", "customer", "total_cents"] as const) {
      if (record[field] !== null) {
        errors.push(`Field "${field}" must be null when decision is "review".`);
      }
    }
  } else if (decision === "replay") {
    const sourceCheck = extractValidSinglePayload(event);
    if (!sourceCheck.ok) {
      errors.push(`Replay rejected for incompatible source event: ${sourceCheck.reason}`);
    } else {
      const expected = sourceCheck.row;

      if (!isNonEmptyString(record.event_id) || record.event_id !== expected.event_id) {
        errors.push(
          `Field "event_id" (${String(record.event_id)}) does not match source event_id "${expected.event_id}".`
        );
      }
      if (!isNonEmptyString(record.ticket_id) || record.ticket_id !== expected.ticket_id) {
        errors.push(
          `Field "ticket_id" (${String(record.ticket_id)}) does not match source ticket_id "${expected.ticket_id}".`
        );
      }
      if (!isNonEmptyString(record.customer) || record.customer !== expected.customer) {
        errors.push(
          `Field "customer" (${String(record.customer)}) does not match source customer "${expected.customer}".`
        );
      }
      if (!isPositiveSafeInteger(record.total_cents) || record.total_cents !== expected.total_cents) {
        errors.push(
          `Field "total_cents" (${String(record.total_cents)}) does not match source total_cents ${expected.total_cents}.`
        );
      }
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    proposal: {
      decision: record.decision as "replay" | "review",
      reason: (record.reason as string).trim(),
      event_id: record.event_id as string | null,
      ticket_id: record.ticket_id as string | null,
      customer: record.customer as string | null,
      total_cents: record.total_cents as number | null,
    },
  };
}

function initializeSandboxDb(snapshot: ReadonlyArray<Readonly<SnapshotRow>>): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE bookings (
      event_id TEXT PRIMARY KEY,
      ticket_id TEXT UNIQUE NOT NULL,
      customer TEXT NOT NULL,
      total_cents INTEGER NOT NULL CHECK(total_cents > 0)
    );
  `);

  const insertSeed = db.prepare(
    "INSERT INTO bookings (event_id, ticket_id, customer, total_cents) VALUES (?, ?, ?, ?)"
  );
  for (const row of snapshot) {
    insertSeed.run(row.event_id, row.ticket_id, row.customer, row.total_cents);
  }
  return db;
}

export async function runRecovery(
  scenarioId: string,
  sourceSnapshot: ReadonlyArray<Readonly<SnapshotRow>>,
  events: ReadonlyArray<PostSnapshotEvent>,
  mode: RunMode,
  geminiOptions?: GeminiCallOptions
): Promise<RunResult> {
  const startedAt = Date.now();
  const runId = `run-${crypto.randomBytes(4).toString("hex")}`;
  const snapshotCopy: SnapshotRow[] = sourceSnapshot.map((r) => ({ ...r }));
  const sourceDigestBefore = computeCanonicalDigest(sourceSnapshot);
  const geminiConfig = getGeminiConfig();
  const activeModel = mode === "gemini" ? (geminiOptions?.model?.trim() || geminiConfig.model) : null;

  const db = initializeSandboxDb(snapshotCopy);
  const findByEventId = db.prepare(
    "SELECT event_id, ticket_id, customer, total_cents FROM bookings WHERE event_id = ?"
  );
  const findByTicketId = db.prepare(
    "SELECT event_id, ticket_id, customer, total_cents FROM bookings WHERE ticket_id = ?"
  );
  const insertBooking = db.prepare(
    "INSERT INTO bookings (event_id, ticket_id, customer, total_cents) VALUES (?, ?, ?, ?)"
  );
  const listBookings = db.prepare(
    "SELECT event_id, ticket_id, customer, total_cents FROM bookings ORDER BY event_id ASC"
  );

  const results: EventResult[] = [];
  let providerFailures = 0;
  let firstProviderError: string | null = null;
  let abortGeminiDueToMissingKey: string | null = null;

  try {
    for (let index = 0; index < events.length; index++) {
      const event = events[index];
      let rawProposal: unknown;
      let proposalSource: ProposalSource = mode === "gemini" ? "gemini" : "deterministic";

      if (mode === "offline") {
        rawProposal = proposeOfflineMapping(event);
      } else if (abortGeminiDueToMissingKey) {
        providerFailures += 1;
        results.push({
          index,
          event,
          status: "review",
          reason: abortGeminiDueToMissingKey,
          source: "gemini_error",
          proposal: null,
          mappedRow: null,
          validationErrors: [abortGeminiDueToMissingKey],
          errorCode: "MISSING_KEY",
        });
        continue;
      } else {
        try {
          const response = await proposeWithGemini(event, geminiOptions);
          rawProposal = response.rawProposal;
        } catch (err) {
          providerFailures += 1;
          const message = err instanceof Error ? err.message : "Gemini proposal call failed.";
          const errorCode = err instanceof GeminiProposalError ? err.code : "API_ERROR";
          if (!firstProviderError) firstProviderError = message;
          if (errorCode === "MISSING_KEY") {
            abortGeminiDueToMissingKey = message;
          }
          results.push({
            index,
            event,
            status: "review",
            reason: message,
            source: "gemini_error",
            proposal: null,
            mappedRow: null,
            validationErrors: [message],
            errorCode,
          });
          continue;
        }
      }

      const validated = validateProposalStrictly(event, rawProposal);
      if (!validated.ok) {
        if (mode === "gemini") {
          providerFailures += 1;
          if (!firstProviderError) {
            firstProviderError = `Validator rejected Gemini output: ${validated.errors[0]}`;
          }
        }
        results.push({
          index,
          event,
          status: "review",
          reason: `Rejected before SQL by deterministic validator: ${validated.errors.join(" ")}`,
          source: "validator_rejected",
          proposal: null,
          mappedRow: null,
          validationErrors: validated.errors,
          errorCode: "VALIDATION_FAILED",
        });
        continue;
      }

      const proposal = validated.proposal;

      if (proposal.decision === "review") {
        results.push({
          index,
          event,
          status: "review",
          reason: proposal.reason,
          source: proposalSource,
          proposal,
          mappedRow: null,
          validationErrors: [],
          errorCode: null,
        });
        continue;
      }

      // Proposal is strictly verified and matches source event verbatim.
      const row: SnapshotRow = {
        event_id: proposal.event_id!,
        ticket_id: proposal.ticket_id!,
        customer: proposal.customer!,
        total_cents: proposal.total_cents!,
      };

      const existingById = findByEventId.get(row.event_id) as SnapshotRow | undefined;
      if (existingById) {
        const isExactDuplicate =
          existingById.ticket_id === row.ticket_id &&
          existingById.customer === row.customer &&
          existingById.total_cents === row.total_cents;

        if (isExactDuplicate) {
          results.push({
            index,
            event,
            status: "duplicate",
            reason: `Skipped duplicate delivery: ${row.event_id} (${row.ticket_id}) is already present with an identical payload.`,
            source: proposalSource,
            proposal,
            mappedRow: row,
            validationErrors: [],
            errorCode: null,
          });
        } else {
          results.push({
            index,
            event,
            status: "review",
            reason: `Event ID conflict: ${row.event_id} already exists with a different payload (stored ${existingById.ticket_id}, ${existingById.total_cents} cents vs incoming ${row.ticket_id}, ${row.total_cents} cents).`,
            source: proposalSource,
            proposal,
            mappedRow: null,
            validationErrors: ["Primary key event_id conflict with different payload."],
            errorCode: "EVENT_ID_CONFLICT",
          });
        }
        continue;
      }

      const existingByTicket = findByTicketId.get(row.ticket_id) as SnapshotRow | undefined;
      if (existingByTicket) {
        results.push({
          index,
          event,
          status: "review",
          reason: `Ticket ID conflict: ${row.ticket_id} already belongs to ${existingByTicket.event_id}. Held to prevent double-booking.`,
          source: proposalSource,
          proposal,
          mappedRow: null,
          validationErrors: ["UNIQUE constraint ticket_id collision."],
          errorCode: "TICKET_ID_CONFLICT",
        });
        continue;
      }

      try {
        insertBooking.run(row.event_id, row.ticket_id, row.customer, row.total_cents);
        results.push({
          index,
          event,
          status: "restored",
          reason: proposal.reason,
          source: proposalSource,
          proposal,
          mappedRow: row,
          validationErrors: [],
          errorCode: null,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "SQLite constraint error.";
        results.push({
          index,
          event,
          status: "review",
          reason: `SQLite constraint rejected insert before commit: ${msg}`,
          source: proposalSource,
          proposal,
          mappedRow: null,
          validationErrors: [msg],
          errorCode: "SQLITE_CONSTRAINT",
        });
      }
    }

    const recoveredRows = (listBookings.all() as Array<Record<string, unknown>>).map((r) => ({
      event_id: String(r.event_id),
      ticket_id: String(r.ticket_id),
      customer: String(r.customer),
      total_cents: Number(r.total_cents),
    }));

    const sourceDigestAfter = computeCanonicalDigest(sourceSnapshot);
    const counts: RunCounts = {
      restored: results.filter((e) => e.status === "restored").length,
      review: results.filter((e) => e.status === "review").length,
      duplicate: results.filter((e) => e.status === "duplicate").length,
      total: results.length,
    };

    let providerStatus: RunResult["providerStatus"] = "ok";
    if (mode === "gemini" && providerFailures > 0) {
      providerStatus = providerFailures === events.length ? "failed" : "degraded";
    }

    return {
      runId,
      scenarioId,
      mode,
      model: activeModel,
      providerStatus,
      providerError: firstProviderError,
      executedAt: new Date().toISOString(),
      durationMs: Date.now() - startedAt,
      sourceDigestBefore,
      sourceDigestAfter,
      sourceUnchanged: sourceDigestBefore === sourceDigestAfter,
      baselineNewRecovered: 0,
      counts,
      snapshotRows: snapshotCopy,
      recoveredRows,
      events: results,
    };
  } finally {
    db.close();
  }
}

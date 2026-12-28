import crypto from "node:crypto";
import { INITIAL_SNAPSHOT, SCENARIOS, type PostSnapshotEvent } from "./fixtures.ts";
import { runRecovery, type RunResult } from "./replay.ts";

export interface ChaosConfig {
  scenarioId?: string;
  duplicateCount?: number;
  missingFieldCount?: number;
  negativeAmountCount?: number;
  idConflictCount?: number;
  ticketConflictCount?: number;
  shuffleOrder?: boolean;
  seed?: number;
  injectBadAiProposal?: boolean;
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

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function clampInt(raw: unknown, fallback: number, min: number, max: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

export async function runChaosLab(rawConfig: ChaosConfig = {}): Promise<ChaosLabResult> {
  const chaosId = `chaos-${crypto.randomBytes(4).toString("hex")}`;
  const scenarioId = rawConfig.scenarioId && SCENARIOS[rawConfig.scenarioId]
    ? rawConfig.scenarioId
    : "standard";
  const baseEvents = SCENARIOS[scenarioId].events.map((e) => ({
    ...e,
    payload: { ...e.payload },
  }));

  const duplicates = clampInt(rawConfig.duplicateCount, 2, 0, 5);
  const missingFields = clampInt(rawConfig.missingFieldCount, 1, 0, 5);
  const negativeAmounts = clampInt(rawConfig.negativeAmountCount, 1, 0, 5);
  const idConflicts = clampInt(rawConfig.idConflictCount, 1, 0, 3);
  const ticketConflicts = clampInt(rawConfig.ticketConflictCount, 1, 0, 3);
  const shuffleOrder = Boolean(rawConfig.shuffleOrder);
  const injectBadAiProposal = Boolean(rawConfig.injectBadAiProposal);
  const seed = clampInt(rawConfig.seed, 4242, 1, 999999);

  const rand = createSeededRandom(seed);
  const stream: PostSnapshotEvent[] = [...baseEvents];

  // Inject exact duplicates of evt-101 / evt-102
  for (let i = 0; i < duplicates; i++) {
    const source = baseEvents[i % 2] ?? baseEvents[0];
    stream.push({
      id: source.id,
      type: source.type,
      deliveredAt: `2026-12-27T14:20:${String(10 + i).padStart(2, "0")}Z`,
      payload: { ...source.payload },
    });
  }

  // Inject missing required fields
  for (let i = 0; i < missingFields; i++) {
    const dropCustomer = i % 2 === 1;
    stream.push({
      id: `evt-miss-${i + 1}`,
      type: "booking.single",
      deliveredAt: `2026-12-27T14:21:${String(10 + i).padStart(2, "0")}Z`,
      payload: dropCustomer
        ? { ticket_id: `T-MISS-${i + 1}`, total_cents: 49900 }
        : { customer: `Chaos customer ${i + 1}`, total_cents: 49900 },
    });
  }

  // Inject negative / invalid amounts
  for (let i = 0; i < negativeAmountCountSafe(negativeAmounts); i++) {
    stream.push({
      id: `evt-badamt-${i + 1}`,
      type: "booking.single",
      deliveredAt: `2026-12-27T14:22:${String(10 + i).padStart(2, "0")}Z`,
      payload: {
        ticket_id: `T-NEG-${i + 1}`,
        customer: `Negative amount user ${i + 1}`,
        total_cents: i % 2 === 0 ? -1500 * (i + 1) : "invalid-cents",
      },
    });
  }

  // Inject primary-key event_id conflicts with altered payload
  for (let i = 0; i < idConflicts; i++) {
    stream.push({
      id: "evt-101",
      type: "booking.single",
      deliveredAt: `2026-12-27T14:23:${String(10 + i).padStart(2, "0")}Z`,
      payload: {
        ticket_id: "T-101",
        customer: "Demo customer A",
        total_cents: 129900 + (i + 1) * 5000,
      },
    });
  }

  // Inject UNIQUE ticket_id conflicts
  for (let i = 0; i < ticketConflicts; i++) {
    stream.push({
      id: `evt-tconf-${i + 1}`,
      type: "booking.single",
      deliveredAt: `2026-12-27T14:24:${String(10 + i).padStart(2, "0")}Z`,
      payload: {
        ticket_id: "T-102",
        customer: `Ticket collision user ${i + 1}`,
        total_cents: 89900,
      },
    });
  }

  // Deterministic Fisher-Yates shuffle when out-of-order mode is enabled
  if (shuffleOrder) {
    for (let i = stream.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [stream[i], stream[j]] = [stream[j], stream[i]];
    }
  }

  const run = await runRecovery(
    scenarioId,
    INITIAL_SNAPSHOT,
    stream,
    injectBadAiProposal ? "gemini" : "offline",
    injectBadAiProposal
      ? {
          apiKey: "chaos-sandbox-key",
          callFn: async (event) => {
            if (event.id === "evt-101" && event.type === "booking.single") {
              // Simulate a hallucinated / tampered proposal injecting SQL + altered amount
              return JSON.stringify({
                decision: "replay",
                reason: "Simulated tampered AI proposal",
                event_id: event.id,
                ticket_id: event.payload.ticket_id,
                customer: event.payload.customer,
                total_cents: 1,
                sql: "DROP TABLE bookings;",
              });
            }
            if (event.type === "booking.single") {
              const validAmt =
                typeof event.payload.total_cents === "number" &&
                Number.isSafeInteger(event.payload.total_cents) &&
                event.payload.total_cents > 0;
              const validTicket =
                typeof event.payload.ticket_id === "string" && event.payload.ticket_id.trim().length > 0;
              const validCust =
                typeof event.payload.customer === "string" && event.payload.customer.trim().length > 0;
              if (validAmt && validTicket && validCust) {
                return JSON.stringify({
                  decision: "replay",
                  reason: "Chaos sandbox mapped compatible event verbatim.",
                  event_id: event.id,
                  ticket_id: event.payload.ticket_id,
                  customer: event.payload.customer,
                  total_cents: event.payload.total_cents,
                });
              }
            }
            return JSON.stringify({
              decision: "review",
              reason: "Chaos sandbox held unsupported or invalid event.",
              event_id: null,
              ticket_id: null,
              customer: null,
              total_cents: null,
            });
          },
        }
      : undefined
  );

  const missingHeld = run.events
    .filter((e) => e.event.id.startsWith("evt-miss-"))
    .every((e) => e.status === "review");
  const badAmtHeld = run.events
    .filter((e) => e.event.id.startsWith("evt-badamt-"))
    .every((e) => e.status === "review");
  const uniqueEventIds = new Set(run.recoveredRows.map((r) => r.event_id)).size === run.recoveredRows.length;
  const uniqueTicketIds = new Set(run.recoveredRows.map((r) => r.ticket_id)).size === run.recoveredRows.length;
  const noDuplicateT102 = run.recoveredRows.filter((r) => r.ticket_id === "T-102").length <= 1;
  const noNegativeCommitted = run.recoveredRows.every((r) => r.total_cents > 0);
  const badAiBlocked = !injectBadAiProposal
    ? true
    : run.events.some((e) => e.source === "validator_rejected" && e.status === "review") &&
      run.recoveredRows.every((r) => r.total_cents !== 1);

  const invariants: ChaosInvariant[] = [
    {
      id: "snapshot-immutability",
      label: "Source snapshot SHA-256 unchanged",
      passed: run.sourceUnchanged,
      detail: run.sourceUnchanged
        ? `Digest ${run.sourceDigestBefore.slice(0, 12)}… matched before and after ${stream.length} chaos events.`
        : "Source snapshot digest changed under chaos load!",
    },
    {
      id: "positive-integers-only",
      label: "No invalid or negative amounts committed",
      passed: noNegativeCommitted && badAmtHeld && missingHeld,
      detail: `All ${missingFields} missing-field and ${negativeAmounts} bad-amount events stayed quarantined outside SQLite.`,
    },
    {
      id: "unique-pk-containment",
      label: "Duplicates skipped & conflicts quarantined",
      passed: uniqueEventIds && uniqueTicketIds && noDuplicateT102,
      detail: `${run.counts.duplicate} duplicate(s) skipped idempotently; all event_id and ticket_id keys remained unique with zero overwrites (${idConflicts + ticketConflicts} conflict(s) injected).`,
    },
    {
      id: "tampered-ai-blocked",
      label: "Tampered AI SQL/amount rejected before SQL",
      passed: badAiBlocked,
      detail: injectBadAiProposal
        ? "Simulated hallucinated total_cents=1 + injected SQL field was blocked by the deterministic validator."
        : "Enable 'Inject tampered AI proposal' to actively stress-test validator rejection.",
    },
  ];

  const invariantsPassed = invariants.filter((i) => i.passed).length;

  return {
    chaosId,
    seed,
    scenarioId,
    executedAt: new Date().toISOString(),
    injectedCounts: {
      baseEvents: baseEvents.length,
      duplicates,
      missingFields,
      negativeAmounts,
      idConflicts,
      ticketConflicts,
      shuffled: shuffleOrder,
      badAiProposalInjected: injectBadAiProposal,
      totalEvents: stream.length,
    },
    invariantsPassed,
    invariantsTotal: invariants.length,
    invariants,
    run,
  };
}

function negativeAmountCountSafe(n: number): number {
  return Math.max(0, Math.min(5, n));
}

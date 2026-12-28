import type { AddressInfo } from "node:net";
import http from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { INITIAL_SNAPSHOT, SCENARIOS } from "../fixtures.ts";
import { runRecovery, validateProposalStrictly } from "../replay.ts";
import { createApiApp } from "../api.ts";
import { addReviewAction, createIncident, executeIncidentRun, getRun } from "../workspace.ts";

describe("UndoDeploy Replay Engine", () => {
  it("standard fixture: 2 restored, 1 held, 0 duplicate, source unchanged", async () => {
    const run = await runRecovery("standard", INITIAL_SNAPSHOT, SCENARIOS.standard.events, "offline");
    expect(run.baselineNewRecovered).toBe(0);
    expect(run.counts).toEqual({ restored: 2, review: 1, duplicate: 0, total: 3 });
    expect(run.sourceUnchanged).toBe(true);
    expect(run.sourceDigestBefore).toMatch(/^[a-f0-9]{64}$/);
    expect(run.sourceDigestAfter).toBe(run.sourceDigestBefore);
    expect(run.recoveredRows).toHaveLength(3); // evt-100 + evt-101 + evt-102
    expect(run.events[0].status).toBe("restored");
    expect(run.events[1].status).toBe("restored");
    expect(run.events[2].status).toBe("review");
  });

  it("duplicate delivery: evt-101 delivered twice skips duplicate", async () => {
    const run = await runRecovery("duplicate", INITIAL_SNAPSHOT, SCENARIOS.duplicate.events, "offline");
    expect(run.counts).toEqual({ restored: 2, review: 1, duplicate: 1, total: 4 });
    expect(run.recoveredRows).toHaveLength(3);
    expect(run.events[3].status).toBe("duplicate");
  });

  it("invalid negative amount is held", async () => {
    const run = await runRecovery("invalid", INITIAL_SNAPSHOT, SCENARIOS.invalid.events, "offline");
    expect(run.counts).toEqual({ restored: 2, review: 2, duplicate: 0, total: 4 });
    expect(run.events[3].status).toBe("review");
  });

  it("conflicting event_id and ticket_id collisions are held", async () => {
    const run = await runRecovery("conflict", INITIAL_SNAPSHOT, SCENARIOS.conflict.events, "offline");
    expect(run.counts).toEqual({ restored: 2, review: 3, duplicate: 0, total: 5 });
    expect(run.events[3].reason).toContain("different payload");
    expect(run.events[4].reason).toContain("already belongs");
  });

  it("rejects altered Gemini amount, extra fields, missing keys, and non-null review fields before SQL", () => {
    const soloEvt = SCENARIOS.standard.events[0];
    const groupEvt = SCENARIOS.standard.events[2];

    const altered = validateProposalStrictly(soloEvt, {
      decision: "replay",
      reason: "ok",
      event_id: "evt-101",
      ticket_id: "T-101",
      customer: "Demo customer A",
      total_cents: 99999,
    });
    expect(altered.ok).toBe(false);

    const extraField = validateProposalStrictly(soloEvt, {
      decision: "replay",
      reason: "ok",
      event_id: "evt-101",
      ticket_id: "T-101",
      customer: "Demo customer A",
      total_cents: 129900,
      sql: "DROP TABLE bookings;",
    });
    expect(extraField.ok).toBe(false);

    const missingKey = validateProposalStrictly(soloEvt, {
      decision: "replay",
      reason: "ok",
      event_id: "evt-101",
      ticket_id: "T-101",
      customer: "Demo customer A",
    });
    expect(missingKey.ok).toBe(false);

    const nonNullReview = validateProposalStrictly(groupEvt, {
      decision: "review",
      reason: "group booking not supported",
      event_id: "evt-103",
      ticket_id: null,
      customer: null,
      total_cents: null,
    });
    expect(nonNullReview.ok).toBe(false);

    const validReview = validateProposalStrictly(groupEvt, {
      decision: "review",
      reason: "group booking uses tickets array incompatible with v1 schema",
      event_id: null,
      ticket_id: null,
      customer: null,
      total_cents: null,
    });
    expect(validReview.ok).toBe(true);
  });

  it("gemini mode with missing API key fails transparently and holds all events without fallback", async () => {
    const run = await runRecovery("standard", INITIAL_SNAPSHOT, SCENARIOS.standard.events, "gemini", {
      apiKey: "",
    });
    expect(run.providerStatus).toBe("failed");
    expect(run.counts).toEqual({ restored: 0, review: 3, duplicate: 0, total: 3 });
    expect(run.recoveredRows).toHaveLength(1); // Only initial evt-100 snapshot row
    expect(run.sourceUnchanged).toBe(true);
    expect(run.events[0].errorCode).toBe("MISSING_KEY");
    expect(run.events[0].source).toBe("gemini_error");
  });

  it("gemini mode timeout holds affected event and reports real timeout error", async () => {
    const run = await runRecovery("standard", INITIAL_SNAPSHOT, [SCENARIOS.standard.events[0]], "gemini", {
      apiKey: "test-placeholder",
      timeoutMs: 40,
      callFn: async () =>
        new Promise<string>((resolve) => {
          setTimeout(() => resolve("{}"), 250);
        }),
    });
    expect(run.providerStatus).toBe("failed");
    expect(run.counts).toEqual({ restored: 0, review: 1, duplicate: 0, total: 1 });
    expect(run.events[0].errorCode).toBe("TIMEOUT");
    expect(run.events[0].reason).toContain("timed out");
  });

  it("gemini mode malformed JSON and hallucinated values are rejected before SQL", async () => {
    const runMalformed = await runRecovery(
      "standard",
      INITIAL_SNAPSHOT,
      [SCENARIOS.standard.events[0]],
      "gemini",
      {
        apiKey: "test-placeholder",
        callFn: async () => "not-json{{{",
      }
    );
    expect(runMalformed.providerStatus).toBe("failed");
    expect(runMalformed.events[0].errorCode).toBe("INVALID_JSON");
    expect(runMalformed.recoveredRows).toHaveLength(1);

    const runAltered = await runRecovery(
      "standard",
      INITIAL_SNAPSHOT,
      [SCENARIOS.standard.events[0]],
      "gemini",
      {
        apiKey: "test-placeholder",
        callFn: async () =>
          JSON.stringify({
            decision: "replay",
            reason: "mapped booking",
            event_id: "evt-101",
            ticket_id: "T-101",
            customer: "Tampered Customer",
            total_cents: 129900,
          }),
      }
    );
    expect(runAltered.providerStatus).toBe("failed");
    expect(runAltered.events[0].errorCode).toBe("VALIDATION_FAILED");
    expect(runAltered.events[0].source).toBe("validator_rejected");
    expect(runAltered.recoveredRows).toHaveLength(1);
  });

  it("gemini mode accepts valid structured proposals and replays compatible rows only", async () => {
    const run = await runRecovery("standard", INITIAL_SNAPSHOT, SCENARIOS.standard.events, "gemini", {
      apiKey: "test-placeholder",
      callFn: async (event) => {
        if (event.type === "booking.single") {
          return JSON.stringify({
            decision: "replay",
            reason: "Valid solo booking for v1 schema.",
            event_id: event.id,
            ticket_id: event.payload.ticket_id,
            customer: event.payload.customer,
            total_cents: event.payload.total_cents,
          });
        }
        return JSON.stringify({
          decision: "review",
          reason: "Group booking with tickets array is unsupported in v1.",
          event_id: null,
          ticket_id: null,
          customer: null,
          total_cents: null,
        });
      },
    });
    expect(run.providerStatus).toBe("ok");
    expect(run.counts).toEqual({ restored: 2, review: 1, duplicate: 0, total: 3 });
    expect(run.recoveredRows).toHaveLength(3);
  });

  it("review queue records audit note without replaying held event", async () => {
    const inc = createIncident("standard");
    const run = await executeIncidentRun(inc.id, "offline");
    const action = addReviewAction(run.runId, 2, "escalated", "Requires v2 group schema support.");
    expect(action.eventId).toBe("evt-103");
    const detail = getRun(run.runId);
    expect(detail?.reviews).toHaveLength(1);
    expect(detail?.run.events[2].status).toBe("review");
    expect(() => addReviewAction(run.runId, 0, "acknowledged", "Should fail")).toThrow(
      "Only held events in review status can be reviewed."
    );
  });
});

describe("UndoDeploy HTTP API Routes", () => {
  let server: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = createApiApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("exposes health without leaking keys and runs full incident -> run -> review -> report flow", async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as Record<string, unknown>;
    expect(health.status).toBe("ok");
    expect(typeof health.geminiConfigured).toBe("boolean");
    expect(typeof health.model).toBe("string");
    expect("apiKey" in health).toBe(false);

    const scenRes = await fetch(`${baseUrl}/api/scenarios`);
    expect(scenRes.status).toBe(200);
    const scenData = (await scenRes.json()) as { scenarios: Array<{ id: string }> };
    expect(scenData.scenarios.map((s) => s.id)).toEqual([
      "standard",
      "duplicate",
      "invalid",
      "conflict",
    ]);

    const incRes = await fetch(`${baseUrl}/api/incidents`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scenarioId: "standard" }),
    });
    expect(incRes.status).toBe(201);
    const inc = (await incRes.json()) as { id: string };

    const badModeRes = await fetch(`${baseUrl}/api/incidents/${inc.id}/runs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "auto-fallback" }),
    });
    expect(badModeRes.status).toBe(400);

    const runRes = await fetch(`${baseUrl}/api/incidents/${inc.id}/runs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "offline" }),
    });
    expect(runRes.status).toBe(201);
    const run = (await runRes.json()) as { runId: string; counts: { restored: number; review: number } };
    expect(run.counts.restored).toBe(2);
    expect(run.counts.review).toBe(1);

    const incRunsRes = await fetch(`${baseUrl}/api/incidents/${inc.id}/runs`);
    expect(incRunsRes.status).toBe(200);
    const incRuns = (await incRunsRes.json()) as { runs: Array<{ runId: string }> };
    expect(incRuns.runs).toHaveLength(1);

    const revRes = await fetch(`${baseUrl}/api/runs/${run.runId}/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventIndex: 2,
        disposition: "escalated",
        note: "Group tickets need manual v2 backfill.",
      }),
    });
    expect(revRes.status).toBe(201);

    const detailRes = await fetch(`${baseUrl}/api/runs/${run.runId}`);
    expect(detailRes.status).toBe(200);
    const detail = (await detailRes.json()) as { reviews: Array<{ eventId: string }> };
    expect(detail.reviews).toHaveLength(1);
    expect(detail.reviews[0].eventId).toBe("evt-103");

    const reportRes = await fetch(`${baseUrl}/api/runs/${run.runId}/report`);
    expect(reportRes.status).toBe(200);
    expect(reportRes.headers.get("content-disposition")).toContain(`undodeploy-audit-${run.runId}.json`);
    const report = (await reportRes.json()) as { sourceUnchanged: boolean; reviewTrail: unknown[] };
    expect(report.sourceUnchanged).toBe(true);
    expect(report.reviewTrail).toHaveLength(1);

    const badIdRes = await fetch(`${baseUrl}/api/runs/../../etc/passwd`);
    expect([400, 404]).toContain(badIdRes.status);
  });
});

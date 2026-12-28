import type { AddressInfo } from "node:net";
import http from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SCHEMA_PRESETS } from "../schemaDiff.ts";
import { runMigrationRepair, validateRepairOutput } from "../migrationRepair.ts";
import { runChaosLab } from "../chaosLab.ts";
import { generateCiWorkflow } from "../ciWorkflow.ts";
import { createApiApp } from "../api.ts";

describe("AI Migration Repair", () => {
  it("repairs Bookings v1→v2 from schema BLOCK to schema PASS with zero critical breaks", async () => {
    const bookings = SCHEMA_PRESETS.find((p) => p.id === "bookings-v1-v2")!;
    const result = await runMigrationRepair({
      releaseName: bookings.name,
      oldSchema: bookings.oldSchema,
      newSchema: bookings.newSchema,
      scenarioId: "standard",
      mode: "offline",
      minRecoveryPct: 60,
    });
    expect(result.providerStatus).toBe("ok");
    expect(result.beforeGate.verdict).toBe("BLOCK");
    expect(result.schemaCheckBefore).toBe("BLOCK");
    expect(result.schemaCheckAfter).toBe("PASS");
    expect(result.afterGate).not.toBeNull();
    expect(result.afterGate!.schemaDiff.counts.critical).toBe(0);
    expect(result.criticalDelta).toBeLessThan(0);
    expect(result.afterGate!.rehearsal.sourceUnchanged).toBe(true);
  });

  it("repairs Payments v3→v4 by restoring dropped columns and preserving types", async () => {
    const payments = SCHEMA_PRESETS.find((p) => p.id === "payments-v3-v4")!;
    const result = await runMigrationRepair({
      releaseName: payments.name,
      oldSchema: payments.oldSchema,
      newSchema: payments.newSchema,
      scenarioId: "standard",
      mode: "offline",
      minRecoveryPct: 60,
    });
    expect(result.schemaCheckBefore).toBe("BLOCK");
    expect(result.schemaCheckAfter).toBe("PASS");
    expect(result.repairedSchema).toContain("card_last4");
    expect(result.repairedSchema).toContain("amount_cents");
    expect(result.repairedSchema).toContain("amount_minor");
  });

  it("rejects forbidden destructive SQL and handles missing Gemini key transparently", async () => {
    expect(
      validateRepairOutput({
        repairedSchema: "DROP TABLE bookings; CREATE TABLE bookings (id TEXT PRIMARY KEY);",
        summary: "unsafe",
        changes: [],
        notes: [],
      }).ok
    ).toBe(false);

    const bookings = SCHEMA_PRESETS[0];
    const missingKey = await runMigrationRepair({
      releaseName: "No key test",
      oldSchema: bookings.oldSchema,
      newSchema: bookings.newSchema,
      scenarioId: "standard",
      mode: "gemini",
      apiKey: "",
    });
    expect(missingKey.providerStatus).toBe("failed");
    expect(missingKey.afterGate).toBeNull();
    expect(missingKey.providerError).toContain("GEMINI_API_KEY");
  });
});

describe("Chaos Lab", () => {
  it("contains duplicates, missing fields, bad amounts, conflicts, shuffling, and tampered AI output", async () => {
    const chaos = await runChaosLab({
      scenarioId: "standard",
      duplicateCount: 2,
      missingFieldCount: 2,
      negativeAmountCount: 2,
      idConflictCount: 1,
      ticketConflictCount: 1,
      shuffleOrder: true,
      seed: 1337,
      injectBadAiProposal: true,
    });
    expect(chaos.invariantsPassed).toBe(chaos.invariantsTotal);
    expect(chaos.run.sourceUnchanged).toBe(true);
    expect(chaos.run.recoveredRows.every((r) => r.total_cents > 0 && r.total_cents !== 1)).toBe(true);
    expect(chaos.run.events.some((e) => e.source === "validator_rejected")).toBe(true);
  });
});

describe("CI/CD Workflow Generator", () => {
  it("sanitizes unsafe branch/path inputs and outputs valid GitHub Actions YAML", () => {
    const wf = generateCiWorkflow({
      branch: 'main"; rm -rf /',
      oldSchemaPath: "../../etc/passwd",
      newSchemaPath: "db/next.sql",
      minRecoveryPct: 85,
      mode: "offline",
      failOnWarn: true,
    });
    expect(wf.yaml).toContain('branches: ["main"]');
    expect(wf.yaml).toContain('OLD_SCHEMA_PATH: "db/schema.baseline.sql"');
    expect(wf.yaml).toContain('NEW_SCHEMA_PATH: "db/next.sql"');
    expect(wf.yaml).toContain('FAIL_ON_WARN: "true"');
    expect(wf.cliScript).toContain("startsWith(cwdPrefix)");
    expect(wf.cliScript).toContain("process.exit(1)");
  });
});

describe("New HTTP API Routes", () => {
  let server: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = createApiApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => resolve());
    });
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("handles POST /api/migration-repair, /api/chaos-lab, and /api/ci-workflow", async () => {
    const p = SCHEMA_PRESETS[0];

    const repairRes = await fetch(`${baseUrl}/api/migration-repair`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        releaseName: p.name,
        oldSchema: p.oldSchema,
        newSchema: p.newSchema,
        scenarioId: "standard",
        mode: "offline",
      }),
    });
    expect(repairRes.status).toBe(201);
    const repair = (await repairRes.json()) as {
      schemaCheckBefore: string;
      schemaCheckAfter: string;
    };
    expect(repair.schemaCheckBefore).toBe("BLOCK");
    expect(repair.schemaCheckAfter).toBe("PASS");

    const chaosRes = await fetch(`${baseUrl}/api/chaos-lab`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ duplicateCount: 2, shuffleOrder: true, injectBadAiProposal: true }),
    });
    expect(chaosRes.status).toBe(201);
    const chaos = (await chaosRes.json()) as { invariantsPassed: number; invariantsTotal: number };
    expect(chaos.invariantsPassed).toBe(chaos.invariantsTotal);

    const ciRes = await fetch(`${baseUrl}/api/ci-workflow`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ branch: "main", minRecoveryPct: 75 }),
    });
    expect(ciRes.status).toBe(200);
    const ci = (await ciRes.json()) as { filename: string; yaml: string };
    expect(ci.filename).toBe(".github/workflows/undodeploy-safety-gate.yml");
    expect(ci.yaml).toContain("UndoDeploy Safety Gate");
  });
});

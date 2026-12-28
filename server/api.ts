import express, { type Express } from "express";
import { getGeminiConfig } from "./gemini.ts";
import { SCHEMA_PRESETS, analyzeSchemaDiff } from "./schemaDiff.ts";
import { evaluateSafetyGate } from "./safetyGate.ts";
import { runMigrationRepair } from "./migrationRepair.ts";
import { runChaosLab } from "./chaosLab.ts";
import { generateCiWorkflow } from "./ciWorkflow.ts";
import {
  addReviewAction,
  buildAuditReport,
  createIncident,
  executeIncidentRun,
  getIncidentRuns,
  getRun,
  getSafetyGate,
  getTimelineStages,
  listSafetyGates,
  listScenarios,
  listSchemaDiffs,
  saveSafetyGate,
  saveSchemaDiff,
} from "./workspace.ts";

const SAFE_ID_PATTERN = /^[a-z]+-[a-f0-9]{8}$/;

export function createApiApp(): Express {
  const app = express();
  app.use(express.json({ limit: "128kb" }));

  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    next();
  });

  app.get("/api/health", (_req, res) => {
    const gemini = getGeminiConfig();
    res.json({
      status: "ok",
      geminiConfigured: gemini.configured,
      model: gemini.model,
      timestamp: new Date().toISOString(),
    });
  });

  app.get("/api/scenarios", (_req, res) => {
    res.json({
      scenarios: listScenarios(),
      timeline: getTimelineStages(),
    });
  });

  app.post("/api/incidents", (req, res) => {
    try {
      const scenarioId = typeof req.body?.scenarioId === "string" ? req.body.scenarioId : "standard";
      const incident = createIncident(scenarioId);
      res.status(201).json(incident);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Invalid incident request." });
    }
  });

  app.post("/api/incidents/:id/runs", async (req, res) => {
    try {
      const incidentId = req.params.id;
      if (!SAFE_ID_PATTERN.test(incidentId)) {
        res.status(400).json({ error: "Invalid incident ID format." });
        return;
      }
      const mode =
        req.body?.mode === "gemini" ? "gemini" : req.body?.mode === "offline" ? "offline" : null;
      if (!mode) {
        res.status(400).json({ error: 'Mode must be "offline" or "gemini".' });
        return;
      }
      const run = await executeIncidentRun(incidentId, mode);
      res.status(201).json(run);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Run failed.";
      res.status(msg === "Incident not found." ? 404 : 500).json({ error: msg });
    }
  });

  app.get("/api/incidents/:id/runs", (req, res) => {
    if (!SAFE_ID_PATTERN.test(req.params.id)) {
      res.status(400).json({ error: "Invalid incident ID format." });
      return;
    }
    res.json({ runs: getIncidentRuns(req.params.id) });
  });

  app.get("/api/runs/:id", (req, res) => {
    if (!SAFE_ID_PATTERN.test(req.params.id)) {
      res.status(400).json({ error: "Invalid run ID format." });
      return;
    }
    const data = getRun(req.params.id);
    if (!data) {
      res.status(404).json({ error: "Run not found." });
      return;
    }
    res.json(data);
  });

  app.post("/api/runs/:id/reviews", (req, res) => {
    try {
      const runId = req.params.id;
      if (!SAFE_ID_PATTERN.test(runId)) {
        res.status(400).json({ error: "Invalid run ID format." });
        return;
      }
      const eventIndex = Number(req.body?.eventIndex);
      const disposition = req.body?.disposition;
      const note = typeof req.body?.note === "string" ? req.body.note : "";
      if (
        !Number.isInteger(eventIndex) ||
        eventIndex < 0 ||
        (disposition !== "acknowledged" && disposition !== "escalated")
      ) {
        res.status(400).json({ error: "Invalid eventIndex or disposition." });
        return;
      }
      const action = addReviewAction(runId, eventIndex, disposition, note);
      res.status(201).json(action);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not record review.";
      res.status(msg === "Run not found." ? 404 : 400).json({ error: msg });
    }
  });

  app.get("/api/runs/:id/report", (req, res) => {
    const runId = req.params.id;
    if (!SAFE_ID_PATTERN.test(runId)) {
      res.status(400).json({ error: "Invalid run ID format." });
      return;
    }
    const report = buildAuditReport(runId);
    if (!report) {
      res.status(404).json({ error: "Run not found." });
      return;
    }
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Content-Disposition", `attachment; filename="undodeploy-audit-${runId}.json"`);
    res.send(JSON.stringify(report, null, 2));
  });

  // Schema Diff Intelligence routes
  app.get("/api/schema-presets", (_req, res) => {
    res.json({ presets: SCHEMA_PRESETS });
  });

  app.get("/api/schema-diffs", (_req, res) => {
    res.json({ diffs: listSchemaDiffs() });
  });

  app.post("/api/schema-diff", async (req, res) => {
    try {
      const name = typeof req.body?.name === "string" ? req.body.name : "Schema comparison";
      const oldSchema = typeof req.body?.oldSchema === "string" ? req.body.oldSchema : "";
      const newSchema = typeof req.body?.newSchema === "string" ? req.body.newSchema : "";
      const mode =
        req.body?.mode === "gemini" ? "gemini" : req.body?.mode === "offline" ? "offline" : null;

      if (!mode) {
        res.status(400).json({ error: 'Mode must be "offline" or "gemini".' });
        return;
      }
      if (!oldSchema.trim() || !newSchema.trim()) {
        res.status(400).json({ error: "Both oldSchema and newSchema SQL definitions are required." });
        return;
      }

      const result = await analyzeSchemaDiff(name, oldSchema, newSchema, mode);
      saveSchemaDiff(result);
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Schema diff failed." });
    }
  });

  // Deployment Safety Gate routes
  app.get("/api/safety-gates", (_req, res) => {
    res.json({ gates: listSafetyGates() });
  });

  app.post("/api/safety-gate", async (req, res) => {
    try {
      const releaseName =
        typeof req.body?.releaseName === "string" ? req.body.releaseName : "Candidate release";
      const oldSchema = typeof req.body?.oldSchema === "string" ? req.body.oldSchema : "";
      const newSchema = typeof req.body?.newSchema === "string" ? req.body.newSchema : "";
      const scenarioId =
        typeof req.body?.scenarioId === "string" ? req.body.scenarioId : "standard";
      const mode =
        req.body?.mode === "gemini" ? "gemini" : req.body?.mode === "offline" ? "offline" : null;
      const minRecoveryPct =
        req.body?.minRecoveryPct !== undefined ? Number(req.body.minRecoveryPct) : 60;

      if (!mode) {
        res.status(400).json({ error: 'Mode must be "offline" or "gemini".' });
        return;
      }
      if (!oldSchema.trim() || !newSchema.trim()) {
        res.status(400).json({ error: "Both oldSchema and newSchema SQL definitions are required." });
        return;
      }
      if (!Number.isFinite(minRecoveryPct) || minRecoveryPct < 0 || minRecoveryPct > 100) {
        res.status(400).json({ error: "minRecoveryPct must be between 0 and 100." });
        return;
      }

      const report = await evaluateSafetyGate({
        releaseName,
        oldSchema,
        newSchema,
        scenarioId,
        mode,
        minRecoveryPct,
      });
      saveSafetyGate(report);
      res.status(201).json(report);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Deployment safety gate evaluation failed.",
      });
    }
  });

  app.get("/api/safety-gates/:id/report", (req, res) => {
    const gateId = req.params.id;
    if (!SAFE_ID_PATTERN.test(gateId)) {
      res.status(400).json({ error: "Invalid gate ID format." });
      return;
    }
    const report = getSafetyGate(gateId);
    if (!report) {
      res.status(404).json({ error: "Safety gate report not found." });
      return;
    }
    res.setHeader("Content-Type", "application/json");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="undodeploy-safety-gate-${gateId}.json"`
    );
    res.send(JSON.stringify(report, null, 2));
  });

  // AI Migration Repair route
  app.post("/api/migration-repair", async (req, res) => {
    try {
      const releaseName =
        typeof req.body?.releaseName === "string" ? req.body.releaseName : "Candidate release";
      const oldSchema = typeof req.body?.oldSchema === "string" ? req.body.oldSchema : "";
      const newSchema = typeof req.body?.newSchema === "string" ? req.body.newSchema : "";
      const scenarioId =
        typeof req.body?.scenarioId === "string" ? req.body.scenarioId : "standard";
      const mode =
        req.body?.mode === "gemini" ? "gemini" : req.body?.mode === "offline" ? "offline" : null;
      const minRecoveryPct =
        req.body?.minRecoveryPct !== undefined ? Number(req.body.minRecoveryPct) : 60;

      if (!mode) {
        res.status(400).json({ error: 'Mode must be "offline" or "gemini".' });
        return;
      }
      if (!oldSchema.trim() || !newSchema.trim()) {
        res.status(400).json({ error: "Both oldSchema and newSchema SQL definitions are required." });
        return;
      }
      if (!Number.isFinite(minRecoveryPct) || minRecoveryPct < 0 || minRecoveryPct > 100) {
        res.status(400).json({ error: "minRecoveryPct must be between 0 and 100." });
        return;
      }

      const repair = await runMigrationRepair({
        releaseName,
        oldSchema,
        newSchema,
        scenarioId,
        mode,
        minRecoveryPct,
      });
      res.status(201).json(repair);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Migration repair failed.",
      });
    }
  });

  // Chaos Lab stress-test route
  app.post("/api/chaos-lab", async (req, res) => {
    try {
      const result = await runChaosLab({
        scenarioId: typeof req.body?.scenarioId === "string" ? req.body.scenarioId : "standard",
        duplicateCount: req.body?.duplicateCount,
        missingFieldCount: req.body?.missingFieldCount,
        negativeAmountCount: req.body?.negativeAmountCount,
        idConflictCount: req.body?.idConflictCount,
        ticketConflictCount: req.body?.ticketConflictCount,
        shuffleOrder: req.body?.shuffleOrder,
        seed: req.body?.seed,
        injectBadAiProposal: req.body?.injectBadAiProposal,
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Chaos lab simulation failed.",
      });
    }
  });

  // CI/CD GitHub Actions workflow generator route
  app.post("/api/ci-workflow", (req, res) => {
    try {
      const generated = generateCiWorkflow({
        branch: typeof req.body?.branch === "string" ? req.body.branch : undefined,
        oldSchemaPath:
          typeof req.body?.oldSchemaPath === "string" ? req.body.oldSchemaPath : undefined,
        newSchemaPath:
          typeof req.body?.newSchemaPath === "string" ? req.body.newSchemaPath : undefined,
        scenarioId: typeof req.body?.scenarioId === "string" ? req.body.scenarioId : undefined,
        minRecoveryPct: req.body?.minRecoveryPct,
        mode: req.body?.mode === "gemini" ? "gemini" : "offline",
        failOnWarn: Boolean(req.body?.failOnWarn),
      });
      res.status(200).json(generated);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Could not generate CI workflow.",
      });
    }
  });

  return app;
}

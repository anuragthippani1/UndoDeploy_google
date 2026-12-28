export interface CiWorkflowConfig {
  branch?: string;
  oldSchemaPath?: string;
  newSchemaPath?: string;
  scenarioId?: string;
  minRecoveryPct?: number;
  mode?: "offline" | "gemini";
  failOnWarn?: boolean;
}

export interface GeneratedCiWorkflow {
  filename: string;
  scriptFilename: string;
  yaml: string;
  cliScript: string;
  checklist: string[];
}

const SAFE_BRANCH_RE = /^[A-Za-z0-9._/-]{1,80}$/;
const SAFE_PATH_RE = /^[A-Za-z0-9._/-]{1,120}$/;

function sanitizeBranch(input?: string): string {
  const value = (input ?? "main").trim();
  return SAFE_BRANCH_RE.test(value) && !value.includes("..") ? value : "main";
}

function sanitizeSchemaPath(input: string | undefined, fallback: string): string {
  const value = (input ?? fallback).trim();
  return SAFE_PATH_RE.test(value) && !value.includes("..") && !value.startsWith("/")
    ? value
    : fallback;
}

export function generateCiWorkflow(config: CiWorkflowConfig = {}): GeneratedCiWorkflow {
  const branch = sanitizeBranch(config.branch);
  const oldSchemaPath = sanitizeSchemaPath(config.oldSchemaPath, "db/schema.baseline.sql");
  const newSchemaPath = sanitizeSchemaPath(config.newSchemaPath, "db/schema.candidate.sql");
  const scenarioId = ["standard", "duplicate", "invalid", "conflict"].includes(config.scenarioId ?? "")
    ? config.scenarioId!
    : "standard";
  const rawPct = Number(config.minRecoveryPct);
  const minRecoveryPct =
    Number.isFinite(rawPct) && rawPct >= 0 && rawPct <= 100 ? Math.round(rawPct) : 80;
  const mode = config.mode === "gemini" ? "gemini" : "offline";
  const failOnWarn = Boolean(config.failOnWarn);

  const yaml = `name: UndoDeploy Safety Gate

on:
  pull_request:
    branches: ["${branch}"]
    paths:
      - "${oldSchemaPath}"
      - "${newSchemaPath}"
  workflow_dispatch:

permissions:
  contents: read

jobs:
  recovery-safety-gate:
    name: Verify rollback recovery path
    runs-on: ubuntu-latest
    timeout-minutes: 5

    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up Node.js 22
        uses: actions/setup-node@v4
        with:
          node-version: "22"

      - name: Run UndoDeploy Safety Gate
        env:
          UNDODEPLOY_URL: \${{ secrets.UNDODEPLOY_URL }}
          OLD_SCHEMA_PATH: "${oldSchemaPath}"
          NEW_SCHEMA_PATH: "${newSchemaPath}"
          SCENARIO_ID: "${scenarioId}"
          MODE: "${mode}"
          MIN_RECOVERY_PCT: "${minRecoveryPct}"
          FAIL_ON_WARN: "${failOnWarn ? "true" : "false"}"
        run: node scripts/undodeploy-gate.mjs
`;

  const cliScript = `import fs from "node:fs";
import path from "node:path";

const baseUrl = (process.env.UNDODEPLOY_URL ?? "").replace(/\\/$/, "");
if (!baseUrl) {
  console.error("Missing UNDODEPLOY_URL environment variable.");
  process.exit(1);
}

const oldPath = path.resolve(process.cwd(), process.env.OLD_SCHEMA_PATH ?? "${oldSchemaPath}");
const newPath = path.resolve(process.cwd(), process.env.NEW_SCHEMA_PATH ?? "${newSchemaPath}");
const cwdPrefix = process.cwd() + path.sep;
if (!oldPath.startsWith(cwdPrefix) || !newPath.startsWith(cwdPrefix)) {
  console.error("Schema paths must stay inside the repository workspace.");
  process.exit(1);
}

const payload = {
  releaseName: process.env.GITHUB_REF_NAME ?? "pull-request",
  oldSchema: fs.readFileSync(oldPath, "utf8"),
  newSchema: fs.readFileSync(newPath, "utf8"),
  scenarioId: process.env.SCENARIO_ID ?? "${scenarioId}",
  mode: process.env.MODE === "gemini" ? "gemini" : "offline",
  minRecoveryPct: Number(process.env.MIN_RECOVERY_PCT ?? "${minRecoveryPct}"),
};

const res = await fetch(\`\${baseUrl}/api/safety-gate\`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(payload),
});

if (!res.ok) {
  console.error("UndoDeploy API error:", res.status, await res.text());
  process.exit(1);
}

const report = await res.json();
const summaryLines = [
  \`### UndoDeploy Safety Gate: **\${report.verdict}**\`,
  \`- Recovery coverage: **\${report.recoveryCoveragePct}%** (min \${report.minRecoveryPct}%)\`,
  \`- Snapshot integrity: **\${report.rehearsal.sourceUnchanged ? "SHA-256 unchanged" : "MISMATCH"}**\`,
  \`- Summary: \${report.verdictSummary}\`,
  "",
  "| Check | Result | Metric |",
  "| --- | --- | --- |",
  ...report.checks.map((c) => \`| \${c.label} | \${c.status} | \${c.metric} |\`),
];

const summaryFile = process.env.GITHUB_STEP_SUMMARY;
if (summaryFile) {
  fs.appendFileSync(summaryFile, summaryLines.join("\\n") + "\\n");
} else {
  console.log(summaryLines.join("\\n"));
}

const failOnWarn = process.env.FAIL_ON_WARN === "true";
if (report.verdict === "BLOCK" || (failOnWarn && report.verdict === "WARN")) {
  console.error(\`Deployment blocked by UndoDeploy Safety Gate (\${report.verdict}).\`);
  process.exit(1);
}
`;

  const checklist = [
    `Add the repository secret UNDODEPLOY_URL pointing to your deployed UndoDeploy instance.`,
    `Commit .github/workflows/undodeploy-safety-gate.yml and scripts/undodeploy-gate.mjs to ${branch}.`,
    `Mark "Verify rollback recovery path" as a required status check in branch protection rules.`,
  ];

  return {
    filename: ".github/workflows/undodeploy-safety-gate.yml",
    scriptFilename: "scripts/undodeploy-gate.mjs",
    yaml,
    cliScript,
    checklist,
  };
}

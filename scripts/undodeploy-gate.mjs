import fs from "node:fs";
import path from "node:path";

const baseUrl = (process.env.UNDODEPLOY_URL ?? "").replace(/\/$/, "");
if (!baseUrl) {
  console.error("Missing UNDODEPLOY_URL environment variable.");
  process.exit(1);
}

const oldPath = path.resolve(process.cwd(), process.env.OLD_SCHEMA_PATH ?? "db/schema.baseline.sql");
const newPath = path.resolve(process.cwd(), process.env.NEW_SCHEMA_PATH ?? "db/schema.candidate.sql");
const cwdPrefix = process.cwd() + path.sep;
if (!oldPath.startsWith(cwdPrefix) || !newPath.startsWith(cwdPrefix)) {
  console.error("Schema paths must stay inside the repository workspace.");
  process.exit(1);
}

const payload = {
  releaseName: process.env.GITHUB_REF_NAME ?? "pull-request",
  oldSchema: fs.readFileSync(oldPath, "utf8"),
  newSchema: fs.readFileSync(newPath, "utf8"),
  scenarioId: process.env.SCENARIO_ID ?? "standard",
  mode: process.env.MODE === "gemini" ? "gemini" : "offline",
  minRecoveryPct: Number(process.env.MIN_RECOVERY_PCT ?? "60"),
};

const res = await fetch(`${baseUrl}/api/safety-gate`, {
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
  `### UndoDeploy Safety Gate: **${report.verdict}**`,
  `- Recovery coverage: **${report.recoveryCoveragePct}%** (min ${report.minRecoveryPct}%)`,
  `- Snapshot integrity: **${report.rehearsal.sourceUnchanged ? "SHA-256 unchanged" : "MISMATCH"}**`,
  `- Summary: ${report.verdictSummary}`,
  "",
  "| Check | Result | Metric |",
  "| --- | --- | --- |",
  ...report.checks.map((c) => `| ${c.label} | ${c.status} | ${c.metric} |`),
];

const summaryFile = process.env.GITHUB_STEP_SUMMARY;
if (summaryFile) {
  fs.appendFileSync(summaryFile, summaryLines.join("\n") + "\n");
} else {
  console.log(summaryLines.join("\n"));
}

const failOnWarn = process.env.FAIL_ON_WARN === "true";
if (report.verdict === "BLOCK" || (failOnWarn && report.verdict === "WARN")) {
  console.error(`Deployment blocked by UndoDeploy Safety Gate (${report.verdict}).`);
  process.exit(1);
}

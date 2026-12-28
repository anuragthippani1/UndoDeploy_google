# UndoDeploy — Research brief
**Gemini 4 Sprints Hyderabad · Open Innovation / AI for India · 28 December 2026**

## 1. Problem and opportunity
Modern releases change APIs and database schemas. A code-only rollback does not normally erase customer records. The specific failure we address is a schema-changing release where the recovery procedure restores an earlier database snapshot. Bookings committed after that snapshot are missing from the restored copy. If newer events use structures the old schema cannot represent, blindly replaying them can corrupt their meaning or create duplicates.

Target users: software developers, SRE/DevOps engineers, and incident responders at Indian ticketing, commerce, logistics and service platforms. They need a reviewable recovery preview, not another generic AI chatbot. The India relevance is a use case, not a claimed market-size statistic.

**Core proposition:** Roll back the release, not the users. Rehearse safe recovery from an isolated snapshot plus preserved, ordered domain events. Let Gemini propose structured mappings or explain conflicts; code validates every proposal before replay. Preserve unsupported events and original input for review.

## 2. What already exists, and the gap
| Approach | Strength | Gap addressed in this prototype |
|---|---|---|
| Code rollback / backward-compatible migrations | Often the best first-line prevention. | Does not by itself address an incident that requires an earlier data snapshot. |
| Database snapshot restore | Restores a known state. | Post-snapshot events are absent from that copy. |
| Point-in-time recovery (PITR) | Mature log-based database recovery. | Our demo is about explicitly mapping logical events to an older application schema; PITR is not a substitute for application-level semantic validation. |
| Event sourcing / transactional outbox | Preserves ordered domain events for recovery and auditing. | Requires prior event capture, schema versions, idempotency and careful design. UndoDeploy assumes a complete event log already exists. |
| Unvalidated AI SQL generation | Flexible interpretation of schemas. | Unsafe authority boundary: use typed proposals, never executable model-generated SQL. |

These are established techniques. The project's differentiation is the developer-facing **AI-assisted, deterministic, auditable rollback rehearsal** with explicit incompatible-event review. Do not claim the first such system or superiority to production PITR.

## 3. Synthetic scenario and measurable outcome
Old v1 schema: `bookings(event_id TEXT PRIMARY KEY, ticket_id TEXT UNIQUE NOT NULL, customer TEXT NOT NULL, total_cents INTEGER NOT NULL CHECK(total_cents > 0))`.
The demo snapshot has one existing booking (`evt-100`). v2 adds group bookings and logs these three post-snapshot events:

| Event | v2 payload | Correct outcome |
|---|---|---|
| evt-101 | T-101, Demo customer A, 129900 minor units | Restore |
| evt-102 | T-102, Demo customer B, 89900 minor units | Restore |
| evt-103 | T-103/T-104/T-105, Demo customer C, 249900 minor units | Hold, because v1 cannot preserve the group relationship |

A plain restore retains **0/3 post-snapshot events**; a safe replay should retain **2/3 (66.7%)**, hold one untouched group event, and leave the snapshot unchanged. These are synthetic-fixture results, not real-world accuracy, revenue, or latency claims. Use duplicate delivery, invalid values and conflicting event IDs as counterexamples. Compare counts of *post-snapshot* events, not total rows.

## 4. Why Gemini is useful
The model receives a fictional source event and target schema; it returns a structured proposal with `decision`, `reason`, and allowed fields, or a review decision with null mapping fields. A reviewer can understand why an event cannot be represented. This is a small demonstration of semantic mapping; the seeded v1/v2 fixture could be implemented entirely with deterministic rules. Gemini is not a prerequisite for the deterministic engine and is not authoritative. In a future extension it can propose mappings for varied schema descriptions, subject to a strict approved transformation contract and ground-truth tests.

**Safety:** parse and validate structured output; enforce exact keys, types, identity, source values, uniqueness and constraints independently of the model. No SQL from the model, no automatic promotion to production, no arbitrary payload upload, no secret or personal data in prompts. If Gemini fails, hold affected events in AI mode and label the failure; a separately selected offline mode is available. Review dispositions record intent to investigate or escalate, not permission to force a lossy insert.

## 5. Stack choices
- **Google AI Studio Build mode (recommended for a fresh sprint build):** React/TypeScript web frontend, Node.js server/API, SQLite (if the runtime supports a suitable trusted SQLite library), official Google GenAI SDK. Keep fixtures and the replay engine server-side. If SQLite cannot run, clearly label an in-memory simulation rather than falsely claim SQL recovery; prefer Antigravity to reproduce the SQLite proof.
- **Antigravity (if permitted to reuse practice code):** Python 3.11 / sqlite3, HTTP API, existing HTML/CSS/JS, official Google GenAI SDK. The separate local practice repo already implements a synthetic workflow; prior code and results must be disclosed if reused, and organizer rules take priority.
- **Hosting:** Google AI Studio Publish / Cloud Run after validating credentials, organizer-approved access and quotas. Use managed server-side key injection in AI Studio; use Secret Manager on standard Cloud Run if available. Container-local history may disappear; export the audit report. No production deployment or live Gemini verification has yet been established by this research.

## 6. Scope and success criteria
Must-have: one working incident, baseline vs recovery, two restored and one held, deterministic source digest, duplicate/conflict handling, review and audit output, one verified live Gemini proposal or held-event reason, responsive dashboard. Nice-to-have: history, polished animation, additional scenarios. Out of scope: live e-commerce integration, arbitrary migrations, actual rollback/promotion, scaling guarantees, irreversible action, customer data or public unbounded Gemini API.

## 7. Primary references (checked 28 December 2026)
- [Google Gemini 4 Sprints Hyderabad](https://gdg.community.dev/events/details/google-gdg-cloud-hyderabad-presents-gemini-4-sprints-hyderabad-edition/) — live build and theme. Confirm reuse eligibility and exact submission requirements at the event.
- [SQLite backup](https://www.sqlite.org/backup.html), [transactions](https://www.sqlite.org/lang_transaction.html) — consistent copies and transaction boundaries.
- [PostgreSQL PITR](https://www.postgresql.org/docs/current/continuous-archiving.html) — established backup and log replay approach.
- [Microsoft event sourcing](https://learn.microsoft.com/en-us/azure/architecture/patterns/event-sourcing) — ordered append-only domain events and tradeoffs.
- [Gemini structured outputs](https://ai.google.dev/gemini-api/docs/structured-output) — schema-constrained responses, not semantic correctness guarantees.
- [AI Studio Build](https://ai.google.dev/gemini-api/docs/aistudio-build-mode) — React/Node full-stack runtime, managed secrets, export and Cloud Run.
- [Antigravity skills](https://antigravity.google/docs/skills/) — reusable workspace skills; verify availability in the chosen agent.
- [Cloud Run source deploy](https://docs.cloud.google.com/run/docs/deploying-source-code), [secrets](https://docs.cloud.google.com/run/docs/configuring/services/secrets), [access](https://docs.cloud.google.com/run/docs/authenticating/public) — deployment and reviewer access constraints.

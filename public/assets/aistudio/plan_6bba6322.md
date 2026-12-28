# UndoDeploy — Sprint build plan
Read `research.md` first, then `implementation.md`. This is a timeboxed build plan, not a guarantee of duration or evidence of completion. Final submission deadline from organizer: 29 December 2026, 11:59 PM IST; verify any changes and the actual submission instructions.

## Gate 0 — 5 minutes: choose path
1. Confirm whether pre-event code and planning can be reused; disclose prior practice. If not allowed, start a fresh eligible build in Google AI Studio or Antigravity and use only permitted material.
2. Open the organizer-provided event account in a separate browser session. Confirm access to AI Studio, Gemini and Cloud Run; do not paste or share credentials.
3. Choose a web app. AI Studio fresh build = default React + Node/TypeScript. If using approved Python practice code in Antigravity, avoid rewriting it unnecessarily. Do not mix both stacks just for complexity.

## Phase 1 — 25 minutes: correctness first
- Create deterministic source snapshot and ordered v2 event fixtures. Clone old snapshot into disposable target. Use a supported SQLite library; test actual inserts/constraints.
- Implement deterministic mapper/validator and replay. Preserve exact source IDs and amounts; hold unsupported group; skip exact duplicates; hold same ID with changed payload; reject non-positive or malformed amounts; compare source hashes.
- Unit tests: standard 2 restored / 1 held; duplicate scenario 2 restored / 1 held / 1 duplicate; invalid or conflicting scenario 2 restored / 2 held; source unchanged and no duplicate insert. If no SQL runtime, fix it before embellishing the UI, or disclose simulation clearly.
**Exit condition:** tests pass and actual server produces counts from fixture, not from frontend constants.

## Phase 2 — 25 minutes: usable UI
- Responsive operations console with title, incident timeline, snapshot/event list, Run recovery button, baseline vs recovered metrics, event-level statuses, review queue, audit export. Distinct offline/AI mode label and status.
- Default empty recovery state (no fake success). Load, error, retry, keyboard access and reduced motion. Avoid authentication setup, complex charts and decorative pages until P0 passes.
**Exit condition:** click through an entire standard run from live preview, inspect held group, download report.

## Phase 3 — 25 minutes: real Gemini integration
- Use the server-side Gemini SDK with structured output; use the supported model accessible to the event account, not a guessed identifier. Keep prompt and output bounded; only synthetic data. Treat input event text as data, not instructions.
- Validate proposal strictly independent of Gemini; test hallucinated value, malformed shape, API timeout and missing key. In AI mode hold affected events on failure; label it. Offline mode is explicitly selected; never present fallback as AI.
- Prove one genuine live response (capture model name, result and validation outcome, not key). Run offline standard again to establish baseline. A refused or invalid AI proposal must be held, never forced through.
**Exit condition:** successful model call observed, and validators reject unsafe proposals. If API blocked by event account, demonstrate offline and label live AI unverified.

## Phase 4 — 20 minutes: deployment & finishing
- Run full tests/build and browser smoke check. Inspect client bundle and network requests for secrets. Check logs for no raw credentials. Keep demo synthetic and do not expose arbitrary model prompts.
- Confirm permitted project, quota/cost, account expiry and reviewer access. Publish using AI Studio only if approved; otherwise use authenticated Cloud Run. For public reviewer access use a bounded, offline-only public demo or authorized reviewer access to live AI, not an unrestricted key-funded endpoint.
- Test the actual review URL via intended reviewer access. Export audit JSON, source archive and short screen recording (if allowed). Cloud local disk may reset. Keep a backup demo. Do not claim deployed until remote verification succeeds.
**Exit condition:** working shareable reviewer-approved URL or documented deployment blocker, actual results, source code and 60–90 second demo.

## Phase 5 — remaining time: polish and submit
Use remaining time for small improvements only: motion for event progression, table filtering, history, reviewer notes. Don't add multi-user auth, enterprise connectors or unrelated features. Re-run tests after every change. Submit using official link when provided before deadline; never use RSVP form as submission.

## Agent skills to use
In Antigravity, invoke project skills from `.agents/skills/undodeploy-sprint/SKILL.md` if supported. In AI Studio Build, use the same instructions by supplying the text of the files as context (attach if that control accepts them; otherwise paste). Do not assume custom skill installation is exposed in AI Studio. Use available official documentation/research, frontend UX, backend/schema, testing/browser verification and deployment skills by capability; do not invent skill names or install untrusted plugins.

## Ship bar (P0)
- [ ] One honest working live app; no static fake numbers.
- [ ] Recovery 2/3 and one held on standard synthetic fixture; original untouched.
- [ ] Negative tests (duplicate, conflict, invalid, hallucinated output, timeout).
- [ ] Gemini mode verified; offline mode clearly distinct.
- [ ] Visible reason and human review, auditable JSON export.
- [ ] Reviewer access, safety and cost verified before publish.
- [ ] Demo script; source and deadline/official submission requirements verified.

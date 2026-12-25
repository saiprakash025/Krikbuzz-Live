# Project Checklist

Only mark a task complete after it has actually been completed and verified. Later phases remain unchecked until separately implemented and verified. Phase status headings reflect the approved project progress; individual tasks are checked only when verified.

## 1. Project Setup & Planning — COMPLETED

- [x] Inspect the opened workspace and record existing files.
- [x] Confirm Git is initialized; preserve existing Git metadata and do not change remotes.
- [x] Add and verify `.gitignore` rules for dependencies, environment files, logs, build outputs and generated files.
- [x] Configure npm workspaces and JavaScript-only React/Vite and Express packages.
- [x] Build the minimal frontend production bundle.
- [x] Reuse the existing project backend and verify the exact `GET /api/health` response.
- [x] Add safe environment example(s); verify real `.env` files are ignored.
- [x] Document the mandatory API contract and mark unspecified shapes as TBD.
- [x] Document architecture, setup, and all 14 frontend pages.
- [x] Review the security boundaries and JavaScript-only project rules.
- [x] Run Phase 1 dependency, build, health-check, and workspace verification; record actual results in the handoff.
- [x] Keep Phase 2 and later unchecked until implemented and verified.

## 2. Backend & Authentication — COMPLETED

- [x] Create and test signup/login endpoints with the exact required paths and response keys.
- [x] Hash passwords with bcrypt; never return or log hashes.
- [x] Sign JWTs server-side and validate signatures/expiry on protected routes.
- [x] Use `Authorization: Bearer <token>` for protected API requests.
- [x] Enforce fan/admin roles on the server.
- [ ] Confirm unresolved user fields, JWT policy, errors, and auth rules before implementation.

## 3. Match APIs — COMPLETED

- [ ] Confirm match listing and match-detail data shapes with the competition/source.
- [x] Implement `GET /api/matches` without changing the contract.
- [x] Implement `GET /api/matches/:id/balls?since=<seq>` returning all events with greater `seq`.
- [x] Validate path/query inputs and test the required response structure.

## 4. Real-Time WebSockets — COMPLETED

- [x] Implement standard `ws` at `/ws?matchId=<id>&since=<seq>`; do not use Socket.IO.
- [x] Confirm the application-selected message envelope without presenting it as competition-mandated.
- [x] Send JSON ball events with type `"ball"` and top-level `seq` equal to the existing BallEvent DTO sequence.
- [x] Replay missed events on reconnect with a race-safe replay/live handoff and MongoDB gap reconciliation.
- [x] Verify sequence ordering, reconnect behavior and duplicate/loss handling with the focused WebSocket integration suite.
- [x] Verify the complete backend suite and frontend production build.

## 5. Predictions & Leaderboard — COMPLETED

- [x] Implement authenticated prediction POST with the exact request fields; allow fan and admin users.
- [x] Preserve only the exact allowed buckets: `"0-5"`, `"6-10"`, `"11+"`.
- [x] Enforce one immutable prediction per user, match, innings and over; reject duplicates and submissions after the target over starts.
- [x] Protect the prediction cutoff against concurrent ball appends with transactional Match coordination.
- [x] Implement public leaderboard GET with the agreed response structure.
- [x] Score only finalized overs from the sum of `BallEvent.data.runs`; do not assume six deliveries complete an over.
- [x] Keep the unfinished final match over pending because no authoritative completion signal exists.
- [x] Exclude pending predictions and users without finalized predictions; rank by finalized points using competition ranking and deterministic user-ID display ordering.
- [x] Test validation, authentication, cutoff/duplicate behavior, transaction races, scoring/finalization and leaderboard ordering.
- [x] Update the API contract and architecture documentation for verified Phase 5 behavior.

## 6. Chat & AI Integration — IMPLEMENTED; VERIFICATION INCOMPLETE

The focused chat API suite passes. Chat WebSocket delivery/cleanup tests and the full backend regression are not verified because test database connectivity is intermittent.

- [x] Document project chat history and realtime delivery contracts.
- [x] Implement match chat POST with `{ "text": "..." }`.
- [x] Implement and test moderation behavior/feedback.
- [x] Implement AI assistant POST with `{ "question": "..." }` and `{ "answer": "..." }`.
- [x] Keep Gemini credentials server-side; test safe provider failure and rate limits.
- [x] Add cumulative innings context to Q&A without changing the BallEvent schema or public API.
- [ ] Verify chat WebSocket delivery, disconnect/shutdown cleanup, and ball-stream regression.
- [ ] AI commentary remains deferred until its trigger and protocol are approved.

## 7. Admin Match Simulation — IMPLEMENTED; TEST VERIFICATION INCOMPLETE

- [x] Confirm and document the synchronous simulation request and response shapes.
- [x] Enforce administrator authorization server-side using the database-backed user role.
- [x] Validate the full ordered BallEvent.data batch before persistence; cap each request at 30 events.
- [x] Coordinate simulation and ordinary appends through an owner-checked Match lock in the existing transactional append path.
- [x] Rate-limit simulation requests to 5 per IP per minute.
- [x] Report database-verified progress or explicitly unknown progress on failure; do not retry or replay.
- [x] Document manual stale-lock recovery; locks are never automatically expired or cleared.
- [ ] Run the authored auth, validation, concurrency, partial failure, WebSocket exactly-once ordering, prediction cutoff, leaderboard, and rate-limit tests in Phase 10. Earlier attempts were incomplete: one run had 17 passing tests and a rate-limit test timeout; a later attempt could not connect to the guarded test database. No test suite is claimed as verified.

## 8. Complete Frontend Development — IMPLEMENTED; BUILD AND STATIC CHECKS VERIFIED

- [x] Build the shared application shell and routes: `/`, `/matches`, `/login`, `/signup`, `/matches/:id`, `/matches/:id/leaderboard`, `/matches/:id/simulate`, and not-found.
- [x] Implement signup/login/logout, persisted JWT session, Bearer headers for protected API calls, and auth/admin route guards; backend authorization remains authoritative.
- [x] Implement match listing and event-derived match detail, scoreboard, and ball history.
- [x] Implement duplicate-safe ball sequence processing, history recovery for gaps, bounded reconnect backoff, cursor resume, and socket/timer cleanup.
- [x] Implement prediction submission with exact buckets and user-selected innings/over, leaderboard display, paginated chat with live delivery/deduplication, and match Q&A.
- [x] Implement admin-only simulation UI with 1–30 strict events, validation, confirmation, duplicate-submit prevention, and verified/unknown progress display.
- [x] Add reusable responsive layouts/components and loading, empty, error, and feedback states.
- [x] Update `docs/FRONTEND_PLAN.md` and this checklist; update `docs/ARCHITECTURE.md` for the implemented client structure.
- [x] `npm run build --workspace client` completes successfully.
- [x] `node --check` passes for all 6 changed client JavaScript files; `git diff --check` reports no whitespace errors.
- [x] Local Vite development server responds with HTTP 200 at `/`.
- No frontend test runner is configured. No tests were authored or executed for Phase 8; Jest and database-dependent suites were not run.
- No automated browser visual/responsive inspection was performed.
- AI commentary, profile/history features without APIs, and match-management administration remain out of scope. Phase 9 integration and Phase 10 testing/deployment remain incomplete.

## 9. Frontend-Backend Integration — CODE INTEGRATION VERIFIED; RUNTIME VERIFICATION INCOMPLETE

- [x] Compare frontend API paths, request fields, response handling, and auth requirements with the actual Express routes and validators; no contract mismatch was demonstrated.
- [x] Verify by code inspection that tokens are attached only as Bearer headers for protected API calls, client logout clears local state, and backend authentication/admin authorization remain authoritative.
- [x] Verify by code inspection that ball history and `/ws` share the `seq` cursor, deduplicate stale events, recover gaps through history, and reconnect with bounded backoff.
- [x] Verify by code inspection that prediction buckets/innings/over fields, server leaderboard rows, chat pagination and message-ID deduplication, authenticated Q&A, and simulation response/progress handling align with the backend contract.
- [ ] Verify end-to-end API and WebSocket workflows against a running backend; no backend was available on port 3000, so application-level network workflows could not be exercised.
- [x] Run `npm run build --workspace client`; the production build completed successfully.
- [x] Run `node --check` over `client/src/**/*.js` and `server/src/**/*.js`; all checked JavaScript modules passed.
- [x] Start Vite with `npm run dev --workspace client -- --host 127.0.0.1`; `GET http://127.0.0.1:5173/` returned HTTP 200.
- [x] Inspect Vite proxy configuration: `/api` targets `http://localhost:3000`, and `/ws` targets the same host with WebSocket proxying enabled.
- [ ] Verify the proxy against the actual backend: `GET /api/health` through Vite returned HTTP 500 because the upstream connection to port 3000 was refused. The `/ws` proxy was not runtime-tested because no backend was available.
- No backend server was started. `server/src/config/database.js` calls `User.init()`, `Match.init()`, and `BallEvent.init()` during startup, which can create or reconcile indexes on the configured Atlas database.
- No signup, chat, prediction, Q&A, or simulation writes were submitted; no database records or indexes were created, modified, or deleted by this work. Database-backed verification is deferred until a disposable local test database is established and specific writes are explicitly approved.
- MongoDB connectivity was not tested; no database connection failure was observed. The backend was intentionally not started under the Atlas safety restriction.
- No demonstrated integration mismatch required a code change. `git diff --check` passed for the documentation changes. Phase 10 remains not started.

## 10. Testing, Documentation & Deployment — NOT STARTED

- [ ] Add/run backend tests with Jest and Supertest.
- [ ] Add/run standard WebSocket protocol and reconnect tests.
- [ ] Add/run relevant frontend tests and accessibility checks.
- [ ] Update documentation and checklist from verified behavior only.
- [ ] Review dependency/security configuration and secret handling.
- [ ] Configure deployment only after separately approved deployment work.
- [ ] Verify production build and deployment environment without exposing secrets.

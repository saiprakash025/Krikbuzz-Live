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

## 6. Chat & AI Integration — IMPLEMENTED; FEATURE TESTS AND FULL SUITE PASSED

The chat API and WebSocket tests passed in the December 26 complete backend run. Earlier complete runs included a chat-suite Atlas server-selection failure; that historical limitation is preserved in Phase 10 below.

- [x] Document project chat history and realtime delivery contracts.
- [x] Implement match chat POST with `{ "text": "..." }`.
- [x] Implement and test moderation behavior/feedback.
- [x] Implement AI assistant POST with `{ "question": "..." }` and `{ "answer": "..." }`.
- [x] Keep Gemini credentials server-side; test safe provider failure and rate limits.
- [x] Add cumulative innings context to Q&A without changing the BallEvent schema or public API.
- [x] Verify chat WebSocket delivery, disconnect/shutdown cleanup, and ball-stream regression in the complete backend run.
- [ ] AI commentary remains deferred until its trigger and protocol are approved.

## 7. Admin Match Simulation — IMPLEMENTED; FEATURE TESTS AND FULL SUITE PASSED

- [x] Confirm and document the synchronous simulation request and response shapes.
- [x] Enforce administrator authorization server-side using the database-backed user role.
- [x] Validate the full ordered BallEvent.data batch before persistence; cap each request at 30 events.
- [x] Coordinate simulation and ordinary appends through an owner-checked Match lock in the existing transactional append path.
- [x] Rate-limit simulation requests to 5 per IP per minute.
- [x] Report database-verified progress or explicitly unknown progress on failure; do not retry or replay.
- [x] Document manual stale-lock recovery; locks are never automatically expired or cleared.
- [x] Run the authored auth, validation, concurrency, partial failure, WebSocket exactly-once ordering, prediction cutoff, leaderboard, and rate-limit tests in Phase 10. Earlier runs had isolated timeout and Atlas failures; a December 26 complete run passed all 7 suites and 99 tests. See Phase 10.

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
- AI commentary, profile/history features without APIs, and match-management administration remain out of scope. Phase 9 integration remains incomplete; Phase 10 status is recorded below.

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
- During Phase 9, no signup, chat, prediction, Q&A, or simulation writes were submitted, and no database records or indexes were created, modified, or deleted. Phase 10 test-database activity is recorded below.
- MongoDB connectivity was not tested during Phase 9. Phase 10 connection-only probes succeeded, but a later Jest suite encountered a MongoDB server-selection failure; see Phase 10.
- No demonstrated integration mismatch required a code change. `git diff --check` passed for the documentation changes. Backend regression and Gemini verification status are recorded below.

## 10. Testing, Documentation & Deployment — IMPLEMENTATION VERIFIED; DEPLOYMENT NOT STARTED

- [x] Execute the complete backend Jest suite sequentially and record each actual result below.
- [x] Run the WebSocket protocol, reconnect, chat-delivery, cleanup, and shutdown integration tests.
- [x] Establish a fully green complete backend regression suite on December 26, 2026.
- [ ] Add/run frontend tests and accessibility checks; no frontend test runner is configured, and no browser/runtime workflow was exercised.
- [x] Update this checklist with verified results and explicit limitations.
- [ ] Review dependency/security configuration and secret handling.
- [ ] Configure deployment only after separately approved deployment work.
- [ ] Verify production build and deployment environment without exposing secrets.

### Phase 10 execution record

- Database safety: before each complete suite, a connection-only preflight loaded only `MONGODB_TEST_URI`, validated `krickbuzz_live_test`, connected, verified the selected database, and disconnected. All preflights succeeded. No `MONGODB_URI` fallback or normal application startup was used. Jest setup initialized test-database model indexes and cleared registered test collections; the user confirmed this test database was disposable. No production database or indexes were touched.
- Complete backend command: `npm test --workspace server` (the existing watchdog runs Jest with `--runInBand`). Each complete run discovered 7 suites and 99 tests; no tests were skipped.
  - Run 1: 3 suites passed, 4 failed; 95 passed, 4 failed. Failures were a WebSocket unsubscribe assertion race, a prediction API test's 5-second limit, and cleanup-hook timeouts in auth and chat.
  - Focused verification: 4 selected regression tests passed; 60 other tests were intentionally filtered out.
  - Run 2: 6 suites passed, 1 failed; 98 passed, 1 failed. The remaining failure was a prediction-scoring test exceeding the default 5-second limit.
  - Focused verification: the prediction-scoring case passed; 10 other tests were intentionally filtered out.
  - Run 3: 6 suites passed, 1 failed; 82 passed, 17 failed. The chat suite could not complete setup after a sanitized `MongooseServerSelectionError` while connecting to the test database. The preceding connection-only preflight had succeeded. Further database test attempts were stopped as required.
  - December 26, 2026 latest full run: 7 suites passed, 7 total; 99 tests passed, 99 total; 0 failures; 0 skipped; runtime 164.881 seconds. Passing suites were chat, auth, simulation, predictions, matches, websocket, and setup.
- Test-only corrections: cleanup hooks now have a 30-second bound, based on a prior measured cleanup duration of 21.84 seconds; the two slow prediction integration cases have explicit 15-second limits. The chat WebSocket cleanup test now waits for the asynchronous server-side close handler. No production code or API contract changed.
- Gemini migration: the direct REST service model identifier was changed from `gemini-2.5-flash` to `gemini-3.5-flash-lite`. Existing public interfaces, REST endpoint structure, timeout, response parsing, and safe error mapping remain in place. A direct mocked service suite passed 6 tests in 14.685 seconds. Existing chat-route integration tests were not rerun for this migration.
- Live Gemini verification: after migration, one harmless direct Q&A request returned HTTP 200 and a usable parsed text response. One harmless direct moderation request did not provide an observable provider HTTP status and was fail-closed with `AI_UNAVAILABLE`/503; no repeated request or live blocked-message check was performed.
- Frontend: `npm run build --workspace client` passed. `node --check` passed for 58 JavaScript files, and `git diff --check` passed before this checklist update. Source review found the `ProtectedRoute` `user` reference and the requested auth/API/live-event/prediction/leaderboard/chat/Q&A/simulation paths. No automated frontend tests, accessibility suite, or browser runtime test was available or performed.
- Security review: source-level review found no confirmed critical, high, medium, or low-severity vulnerability. This does not replace runtime penetration testing or deployment-provider configuration checks.
- Readiness: the backend suite is green, the frontend production build passes, and the Gemini migration is mocked and partially live-verified. Browser runtime testing, live moderation verification, deployment configuration, and production smoke testing remain uncompleted. The app was not started against production; no deployment, commit, or push occurred.

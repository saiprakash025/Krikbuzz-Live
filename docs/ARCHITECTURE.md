# Architecture — KRiKBUZZ LIVE

## Implemented application scope

This is a JavaScript-only npm monorepo. The Phase 1 foundation has been extended with Phase 2 backend authentication, Phase 3 match listing and ball-history APIs, the verified Phase 4 WebSocket ball stream, Phase 5 predictions and leaderboard, Phase 6 persistent match chat, Gemini moderation and match Q&A, Phase 7 administrator-only synchronous match simulation, and the Phase 8 React frontend. A public demo match with an automatic simulator and asynchronous AI ball commentary were added afterwards.

## System overview

```text
Browser
  └── React + Vite client (client/)
        ├── HTTP API requests to Express
        └── standard WebSocket connections for match events and chat
              └── Express app + Node HTTP server (server/)
                    ├── health, auth, and match APIs
                    ├── MongoDB/Mongoose data access
                    ├── ws upgrade endpoint and process-local event hub
                    └── demo simulator and commentary worker (background)
                    └── server-only Gemini moderation, Q&A and commentary
```

The frontend and backend are separate npm workspaces. This lets one root `npm install` install both while keeping browser code and server-only packages in different folders.

## Client

- React components use JSX and are organized into pages, reusable components, layouts, API modules, auth state, and hooks.
- Vite runs the local development server, proxies `/api` and `/ws` to the backend at port 3000, and builds static production assets.
- React Router routes include match listing (`/` and `/matches`), login/signup, match detail, match leaderboard, admin simulation, and not-found pages.
- Tailwind CSS and shared styles provide the pitch-green palette, responsive layouts, visible focus, reduced-motion behavior, and common loading/empty/error patterns.
- A shared Axios client reads `VITE_API_BASE_URL` (default `/api`), attaches Bearer authentication only to protected requests, and clears local auth state after a protected `401`.
- `AuthContext` stores the JWT in localStorage and public user data separately. Logout clears browser storage only; no refresh or server-side logout/revocation flow exists.
- Match detail uses the match-list DTO plus ball history because the backend does not provide a match-detail endpoint. Score totals and displayed innings/over context are derived only from recorded events.
- The ball hook resumes `/ws` from its last processed sequence, ignores duplicates, recovers sequence gaps through ball history, reconnects with bounded backoff, and cleans up sockets/timers on unmount. It holds a second, independent `/ws/commentary` socket with its own reconnect backoff; its failures do not change the live ball status or ball processing.
- Chat uses the public cursor-paginated history endpoint and receive-only `/ws/chat`; message IDs deduplicate history, live notifications, and REST send responses.
- Prediction, leaderboard, Q&A, and simulation views use the existing API endpoints. Simulation UI is client-guarded for admins, while the backend remains authoritative.
- No frontend test runner is configured. Phase 8 did not add test dependencies or run Jest/database-dependent suites; the project checklist records allowed build/static verification.

## Server

- `server/src/app.js` constructs the Express app and exposes the health, authentication, and Phase 3 match routes.
- `server/src/startup.js` reads the configuration, connects to MongoDB, initializes the demo match, creates the HTTP and WebSocket servers, listens, then starts the commentary worker and simulator. `server/src/server.js` calls it and handles signals.
- **Startup indexes:** `connectDatabase` calls `init()` for `User`, `Match`, `BallEvent`, `Prediction`, `ChatMessage` and `BallCommentary`, which creates missing indexes and drops none. If any fails, it waits for the others to settle, then disconnects and fails startup with a generic message.
- **Startup failure:** A failed step stops whatever had started (simulator, HTTP and WebSocket servers, then the commentary drain, then the database), sets exit code 1, and forces exit after 10 seconds only if something still holds the process open. A demo-match initialization failure is not fatal.
- Keeping app construction separate from startup makes later tests easier without opening a listening port.
- Auth and match features use focused route/controller/service/validator/model modules rather than putting all logic in `server.js`.
- `GET /api/matches` and `GET /api/matches/:id/balls` are public read endpoints. Their response details and ball payload fields are project implementation decisions; see `API_CONTRACT.md`.
- `POST /api/matches/:id/simulate` requires authentication and a database-backed admin role. It accepts a strict ordered list of up to 30 existing BallEvent data objects, runs synchronously, and reports only MongoDB-verified committed progress.
- The public `/ws?matchId=<id>&since=<seq>` endpoint uses standard `ws` and is attached to the same HTTP server. It does not require JWT authentication.
- Match chat writes and AI questions require JWT authentication. Chat history and the receive-only `/ws/chat?matchId=<id>` endpoint are public. The chat WebSocket uses its own handler and event hub; it does not add message types to or alter ball replay on `/ws`.

## Data, identity, live updates and AI

- **MongoDB/Mongoose:** The server connects to the application database and persists users, matches, ball events, ball commentary, predictions, and chat messages. Real database credentials belong only in ignored server environment files. Tests use the guarded `krickbuzz_live_test` database only.
- **Chat persistence:** `ChatMessage` records each accepted message with its Match/User references and creation time. The `{ matchId, createdAt, _id }` index supports bounded, cursor-paginated history. Message content is moderated before insert; only after persistence does the service publish the public message DTO. Authors come from the authenticated request and are not accepted in request bodies.
- **Match events:** `Match` stores match name/status and an internal `lastBallSeq` counter. `BallEvent` stores each event separately with a required match reference, sequence, structured data, and creation time. Its unique `{ matchId: 1, seq: 1 }` index prevents duplicate sequences and supports history queries filtered by match and `seq > since`.
- **Sequence allocation:** The internal append service increments `lastBallSeq` and inserts the corresponding event in one MongoDB transaction. A failed insert rolls back the counter. Same-process appends are queued per match to avoid unnecessary transaction write conflicts; the database transaction/counter remains authoritative across processes. Simulation and ordinary appends coordinate through the same Match document: ordinary appends require no simulation lock, while simulation appends require the active lock owner. Both lock predicates and both append paths are protected by MongoDB transactions, so multi-instance correctness does not depend on the process-local queue.
- **Simulation lifecycle:** An initial run requires a match with no BallEvents and no active simulation lock; Match.status is not interpreted because no status semantics are defined. The server validates the complete request before claiming the match, then appends events sequentially through the existing append service. Every committed event uses the existing sequence allocator and is broadcast by the existing `ballEventHub`; no second writer or publisher is introduced. The request is capped at 30 events and rate-limited to 5 requests per IP per minute using the existing process-local limiter store; deployments with multiple instances do not share a global rate-limit counter. Continuation, async jobs, polling, and automatic retries/replays are not implemented.
- **Simulation failures and lock recovery:** Each event commits independently, so a failed batch can leave a partial run persisted and already visible to WebSocket clients. Success and error progress is verified by reading the persisted event prefix. If MongoDB cannot verify it, the API reports progress as unknown. Running processes release their lock with an owner-checked update; locks never expire or clear automatically. Manual recovery requires stopping/disabling every application instance, proving the prior simulation process cannot still write, inspecting the exact Match lock and BallEvent sequence/counter consistency, then clearing only that lock and recording the recovery. If the writer cannot be proven stopped or state is inconsistent, leave the lock in place and escalate.
- **Predictions:** `Prediction` stores immutable match/user references, innings, over, bucket, and creation time. Its unique `{ matchId: 1, userId: 1, innings: 1, over: 1 }` index enforces one prediction per user for an over. Ball events also have a `{ matchId: 1, data.innings: 1, data.over: 1, seq: 1 }` lookup index for cutoff and scoring queries.
- **Prediction cutoff coordination:** `Match.predictionCutoffVersion` is an internal hidden counter. Prediction submission increments it, checks that no target-over event exists, and inserts the prediction in one transaction. Ball append increments the same counter alongside `lastBallSeq` and its event insert. Both writers therefore contend on the same Match document: the transaction that loses a concurrent write conflict retries against committed state and rechecks the cutoff. The counter does not change ball sequence values or appear in public match DTOs.
- **Prediction scoring and leaderboard:** The service sums each target over's `BallEvent.data.runs`. Exact bucket matches earn 10 points, adjacent buckets (by `0-5`, `6-10`, `11+` order) earn 3, and others 0. Points are derived on each read, not stored, so there is no settlement step that could run twice. An over is finalized by a later-sequenced event with a higher over in the same innings, or by a later-sequenced event in a higher innings for that innings' last observed over. Six deliveries are not treated as an over-completion rule. Only finalized predictions contribute to points/counts; users with no finalized predictions are omitted. Rows sort by points descending and user ID for stable display; ranks use standard competition ranking, so tied ranks skip subsequent positions (for example, `1, 1, 3`).
- **Match completion limitation:** `Match.status` is an unrestricted string and has no documented completion semantics or authoritative completion field. The leaderboard does not infer completion from status. An unfinished final match over remains pending until an authoritative completion signal is added in separately approved scope.
- **Simulation cricket-data limitation:** Simulation accepts only the existing strict `BallEvent.data` fields and preserves their values. BallEvent has no legal-delivery indicator, and neither simulation nor leaderboard infers legal deliveries, official overs, or run rate.
- **Real-time ball delivery:** After the transaction commits, the append service maps the stored event to the same public DTO used by ball history and publishes it through a process-local, match-keyed hub. The WebSocket handler subscribes before loading replay history, buffers concurrent notifications, and sends history before transitioning to live delivery. Per-connection sends are serialized and require the next contiguous sequence. If a notification exposes a gap, the handler queries MongoDB to fill it; it never relies on buffer sorting alone, skips a sequence, sends duplicates, or sends a later sequence before the gap is resolved. The sent cursor advances only after the WebSocket send callback succeeds. An unrecoverable gap or post-upgrade delivery failure closes the connection safely; reconnect replay uses the client’s last received sequence.
- **WebSocket protocol:** Ball messages use the project-selected `{ "type": "ball", "seq": <seq>, "ball": <existing BallEvent DTO> }` envelope, with equal top-level and DTO sequence values. An omitted `since` defaults to `0`; malformed parameters are rejected before upgrade with safe HTTP 400/404 responses. This envelope and the public-auth choice are application decisions, not additional competition-mandated requirements.
- **Chat WebSocket:** `/ws/chat?matchId=<id>` sends `{ "type": "chat", "message": <ChatMessage DTO> }` to public, receive-only subscribers. One upgrade dispatcher routes `/ws` and `/ws/commentary` to a shared match-stream handler (separate subscriptions and frame types) and `/ws/chat` to the independent chat handler, preventing competing upgrade listeners. Chat live fan-out is process-local; the public history API is its persistence/recovery source. Chat messages are not assigned ball sequence numbers.
- **Deployment boundary:** Live fan-out currently reaches connections on the same Node.js process only. MongoDB history supports replay/reconnect recovery, but cross-process or multi-instance notification distribution is future scalability work and is not implemented. No Redis, broker, or external pub/sub is used.
- **Shutdown:** On `SIGINT`/`SIGTERM` the server stops the demo simulator (waiting for any ball in progress), stops accepting HTTP requests/upgrades, and closes WebSocket clients with a going-away close. It then drains the commentary worker and disconnects from MongoDB.
- **JWT auth:** Signup/login return the required `{ "token": "...", "user": {} }`. Protected requests use `Authorization: Bearer <token>`. Tokens are signed and validated server-side; passwords are bcrypt-hashed; responses use a public user shape without password/hash. The frontend persists the JWT in localStorage and stores public user data separately; client-side logout clears local data only. There is no refresh or server-side logout/revocation endpoint.
- **Roles:** The simulation route enforces admin-only access on the server after authentication and checks the current database-backed User role. Client-side route protection improves UX but cannot replace server authorization.
- **WebSocket:** Phase 4 attaches `ws` to the HTTP server at `/ws`; the verified implementation uses match subscriptions, contiguous replay/live delivery, and the selected message envelope described above. Do not use Socket.IO.
- **Gemini:** A reusable backend service handles moderation, match Q&A and ball commentary. It uses the Gemini Developer API model `gemini-3.5-flash-lite` with `GEMINI_API_KEY` in the `x-goog-api-key` HTTP header; the key is never put in a URL or sent to the client. Requests have an 8-second timeout and safe provider errors. Moderation sends only submitted chat text; Q&A sends the question, public match metadata, per-innings persisted run totals and recorded-event counts, and the latest 12 ball events, not user identity, profile data, or chat history. Recorded events may include wides/no-balls, so their count is not a legal-ball count; official overs and run rate are not inferred. Missing configuration/provider failures do not crash the server; moderation fails closed. Commentary inputs and fallback rules are described below.

## Demo match and ball commentary

### Public identifier

`Match.publicId` is optional, immutable and limited to `demo`, with a unique partial index, so other matches are unaffected. `resolveMatch` turns `demo` or an ObjectId into `{ matchId, publicId }` for REST routes (after authentication, validation and rate limiting) and both WebSocket endpoints. Queries, references and in-process channels use the ObjectId. Public DTOs and frames use `demo`, even when the request used the demo's ObjectId.

### Demo initialization and simulator

- The demo match is read, or created if missing; the unique index settles overlapping attempts. A startup failure is logged and, in normal mode, retried by the simulator.
- The simulator schedules the next ball only after the current one finishes, targeting 2.5 seconds between starts. Errors are logged and retried. The 3-second cadence cannot be held while MongoDB is slow or unavailable.
- It uses the existing append service, so sequence allocation, the transaction, broadcast and replay are as described above. Over and ball numbers continue from the last stored ball; innings have 20 six-ball overs and increase indefinitely.
- Data is synthetic: no extras, and an innings does not end at 10 wickets.
- Admin simulation requires a match with no balls, so it returns `409 SIMULATION_NOT_ELIGIBLE` once the demo has any.

### Commentary generation and persistence

- After a ball is committed and broadcast, the worker queues it in memory. Gemini never delays the append or live delivery. This covers all matches, including admin simulation.
- Gemini receives only `innings`, `over`, `ball`, `runs` and `wicket`. The reply is reduced to its first sentence and rejected if empty or over 240 characters. The prompt restricts invented details but cannot guarantee their absence.
- Any failure produces fallback text built from the same ball fields, stored with `source: "fallback"` (otherwise `"ai"`). After 3 consecutive failures, Gemini is skipped for 30 seconds.
- `BallCommentary` is unique on `{ matchId, seq }`. The first stored record wins and only a newly stored record is broadcast.
- Frames are `{ "type": "commentary", "matchId", "seq", "commentary": { "text", "source", "createdAt" } }`, sent independently of ball order. `/ws/commentary?matchId=<id>&since=<seq>` delivers them: it subscribes before querying, then replays those of the latest 50 records with `seq` above `since` (`since` never filters live frames). `/ws` sends ball frames only. Its initial replay and gap recovery load ball history with `includeCommentary: false`, so they never query `BallCommentary`, and each sent DTO is limited to the ball fields. WebSocket identifiers are validated as received; only ObjectIds are then lowercased. Ball history entries include `commentary` when it exists.

### Concurrency, overflow, recovery and shutdown

- At most 3 jobs are processed at once, including Gemini calls and database writes. Up to 100 jobs wait for Gemini.
- Up to 1,000 further jobs go to an overflow list. They take free slots first and store fallback text without calling Gemini.
- When the overflow list is full, its oldest job is discarded and counted (`stats().dropped`), with a count-only log on the first and every 100th discard. The ball itself is unaffected. A discarded ball has no commentary unless startup recovery later repairs it.
- At startup the worker queues any of the latest 50 demo balls that lack commentary. Other gaps are not repaired.
- On shutdown it stops listening for balls, waits for recovery, and drains both lists through the same 3 slots. Waiting jobs get fallback text; Gemini calls already running may finish. WebSockets are already closed, so clients receive those within the latest 50 when they reconnect to `/ws/commentary`, and others through ball history.

### Known limitations

- Rate limits are held in process memory and keyed by the connecting address (IPv6 addresses by the library default subnet). They are not shared between instances, and `trust proxy` is not configured, so clients behind one reverse proxy share a limit.
- Commentary is not guaranteed for every ball: a full backlog, a crash or a failed write can leave one without it.
- Queued jobs are held in memory and are lost in a crash. A failed commentary write is logged, not retried.
- Only one simulator process is supported per database. Multiple processes can repeat over and ball numbers, although sequence numbers stay unique.
- REST ball history returns 100 balls by default and at most 1,000 per request, so callers must follow `hasMore`. `/ws` replay reads pages of 1,000. The client pages through the full history on load to compute totals, so load time grows with match length; it keeps the latest 200 balls in memory. The demo grows by up to about 34,500 balls a day and there is no retention policy.
- The client stops re-requesting commentary still missing 10 minutes behind the newest ball in a history response. A record saved later may not appear until reload.

### Verification status

Server modules passed syntax or import checks and the client build passed. Temporary checks with fake dependencies covered simulator overlap and stop, commentary overflow and shutdown concurrency, and client reconciliation; they are not part of the repository's test suite. Jest, MongoDB, live Gemini and browser verification of these features are outstanding.

The paging, bounded feed, startup cleanup, index and backlog changes made later have only had `node --check` on plain JavaScript files. Database-free tests for them and for the demo, identifier and stream behavior are in `server/test/*.unit.test.js`; they have not been run. The Stage 8 scoring, rate-limit, history and test-setup changes and their tests have not been run either.

## Security boundaries

- The browser receives only public app data and, as explicitly required, the JWT from signup/login. Never render/log the token or put it in a URL.
- Signing secrets, passwords, password hashes, Gemini keys, database credentials and other private data stay out of responses, UI, logs, source control and frontend bundles.
- `.env.example` files contain placeholders only. Real `.env` files are ignored.
- API code validates inputs, rate-limits chat sends and AI questions, and returns safe errors. Commentary sends Gemini only the five ball fields, and provider response bodies are not logged. User-submitted chat/question text is sent to Google Gemini for moderation/answering; no user identifiers or profile data are included.

## Phase 9 integration verification status

This section records the Phase 9 review, which predates the demo match and commentary.

- A source-level comparison of the client API services, auth state, page/hook behavior, and Vite proxy configuration against the Express routes, validators, DTOs, middleware, and WebSocket handlers found no demonstrated contract mismatch. No application code was changed for Phase 9.
- The client uses the existing endpoints and payloads for auth, match listing/history, predictions, leaderboard, chat, Q&A, and simulation. Client-side simulation visibility remains a usability guard; server authentication and database-backed role authorization remain authoritative.
- The ball client resumes from its last contiguous sequence, recovers gaps with the existing history endpoint, and reconnects; chat uses paginated history and message-ID deduplication alongside the receive-only socket. These behaviors were verified by code inspection, not by live application traffic.
- Verification: `npm run build --workspace client` passed; `node --check` passed for JavaScript modules under `client/src` and `server/src`; Vite returned HTTP 200 for `/` at `127.0.0.1:5173`.
- Vite is configured to proxy `/api` and `/ws` to port 3000, with WebSocket forwarding enabled for `/ws`. The actual backend was not running: `GET /api/health` through Vite returned HTTP 500 after the upstream connection was refused, and live `/ws` behavior was not runtime-verified.
- The backend was not started against Atlas because startup invokes Mongoose model initialization that may create or reconcile indexes. No database records or indexes were written, and MongoDB connectivity was not tested. Runtime API and WebSocket flows, including write-based workflows, remain unverified and deferred until a disposable local test database is confirmed and each write operation is approved. Jest and database-dependent suites remain deferred to Phase 10.

## Beginner-friendly setup choices

- npm workspaces avoid requiring separate dependency-install steps for client and server.
- Separate `dev:client` and `dev:server` commands let you see each process in its own terminal.
- The health route confirms that the backend starts and responds independently of business endpoints.
- The plan keeps unprovided competition response shapes marked TBD instead of guessing, protecting compatibility with automated tests.

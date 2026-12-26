# Architecture — KRiKBUZZ LIVE

## Implemented application scope

This is a JavaScript-only npm monorepo. The Phase 1 foundation has been extended with Phase 2 backend authentication, Phase 3 match listing and ball-history APIs, the verified Phase 4 WebSocket ball stream, Phase 5 predictions and leaderboard, Phase 6 persistent match chat, Gemini moderation and match Q&A, Phase 7 administrator-only synchronous match simulation, and the Phase 8 React frontend. AI commentary remains deferred.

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
                    └── server-only Gemini moderation and Q&A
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
- The ball hook resumes `/ws` from its last processed sequence, ignores duplicates, recovers sequence gaps through ball history, reconnects with bounded backoff, and cleans up sockets/timers on unmount.
- Chat uses the public cursor-paginated history endpoint and receive-only `/ws/chat`; message IDs deduplicate history, live notifications, and REST send responses.
- Prediction, leaderboard, Q&A, and simulation views use the existing API endpoints. Simulation UI is client-guarded for admins, while the backend remains authoritative.
- No frontend test runner is configured. Phase 8 did not add test dependencies or run Jest/database-dependent suites; the project checklist records allowed build/static verification.

## Server

- `server/src/app.js` constructs the Express app and exposes the health, authentication, and Phase 3 match routes.
- `server/src/server.js` loads environment variables, connects to MongoDB, creates the Node HTTP server, attaches the WebSocket upgrade handler, and manages shutdown.
- Keeping app construction separate from startup makes later tests easier without opening a listening port.
- Auth and match features use focused route/controller/service/validator/model modules rather than putting all logic in `server.js`.
- `GET /api/matches` and `GET /api/matches/:id/balls` are public read endpoints. Their response details and ball payload fields are project implementation decisions; see `API_CONTRACT.md`.
- `POST /api/matches/:id/simulate` requires authentication and a database-backed admin role. It accepts a strict ordered list of up to 30 existing BallEvent data objects, runs synchronously, and reports only MongoDB-verified committed progress.
- The public `/ws?matchId=<id>&since=<seq>` endpoint uses standard `ws` and is attached to the same HTTP server. It does not require JWT authentication.
- Match chat writes and AI questions require JWT authentication. Chat history and the receive-only `/ws/chat?matchId=<id>` endpoint are public. The chat WebSocket uses its own handler and event hub; it does not add message types to or alter ball replay on `/ws`.

## Data, identity, live updates and future AI

- **MongoDB/Mongoose:** The server connects to the application database and persists users, matches, ball events, predictions, and chat messages. Real database credentials belong only in ignored server environment files. Tests use the guarded `krickbuzz_live_test` database only.
- **Chat persistence:** `ChatMessage` records each accepted message with its Match/User references and creation time. The `{ matchId, createdAt, _id }` index supports bounded, cursor-paginated history. Message content is moderated before insert; only after persistence does the service publish the public message DTO. Authors come from the authenticated request and are not accepted in request bodies.
- **Match events:** `Match` stores match name/status and an internal `lastBallSeq` counter. `BallEvent` stores each event separately with a required match reference, sequence, structured data, and creation time. Its unique `{ matchId: 1, seq: 1 }` index prevents duplicate sequences and supports history queries filtered by match and `seq > since`.
- **Sequence allocation:** The internal append service increments `lastBallSeq` and inserts the corresponding event in one MongoDB transaction. A failed insert rolls back the counter. Same-process appends are queued per match to avoid unnecessary transaction write conflicts; the database transaction/counter remains authoritative across processes. Simulation and ordinary appends coordinate through the same Match document: ordinary appends require no simulation lock, while simulation appends require the active lock owner. Both lock predicates and both append paths are protected by MongoDB transactions, so multi-instance correctness does not depend on the process-local queue.
- **Simulation lifecycle:** An initial run requires a match with no BallEvents and no active simulation lock; Match.status is not interpreted because no status semantics are defined. The server validates the complete request before claiming the match, then appends events sequentially through the existing append service. Every committed event uses the existing sequence allocator and is broadcast by the existing `ballEventHub`; no second writer or publisher is introduced. The request is capped at 30 events and rate-limited to 5 requests per IP per minute using the existing process-local limiter store; deployments with multiple instances do not share a global rate-limit counter. Continuation, async jobs, polling, and automatic retries/replays are not implemented.
- **Simulation failures and lock recovery:** Each event commits independently, so a failed batch can leave a partial run persisted and already visible to WebSocket clients. Success and error progress is verified by reading the persisted event prefix. If MongoDB cannot verify it, the API reports progress as unknown. Running processes release their lock with an owner-checked update; locks never expire or clear automatically. Manual recovery requires stopping/disabling every application instance, proving the prior simulation process cannot still write, inspecting the exact Match lock and BallEvent sequence/counter consistency, then clearing only that lock and recording the recovery. If the writer cannot be proven stopped or state is inconsistent, leave the lock in place and escalate.
- **Predictions:** `Prediction` stores immutable match/user references, innings, over, bucket, and creation time. Its unique `{ matchId: 1, userId: 1, innings: 1, over: 1 }` index enforces one prediction per user for an over. Ball events also have a `{ matchId: 1, data.innings: 1, data.over: 1, seq: 1 }` lookup index for cutoff and scoring queries.
- **Prediction cutoff coordination:** `Match.predictionCutoffVersion` is an internal hidden counter. Prediction submission increments it, checks that no target-over event exists, and inserts the prediction in one transaction. Ball append increments the same counter alongside `lastBallSeq` and its event insert. Both writers therefore contend on the same Match document: the transaction that loses a concurrent write conflict retries against committed state and rechecks the cutoff. The counter does not change ball sequence values or appear in public match DTOs.
- **Prediction scoring and leaderboard:** The service sums each target over's `BallEvent.data.runs`. Exact bucket matches earn one point; other predictions earn zero. An over is finalized by a later-sequenced event with a higher over in the same innings, or by a later-sequenced event in a higher innings for that innings' last observed over. Six deliveries are not treated as an over-completion rule. Only finalized predictions contribute to points/counts; users with no finalized predictions are omitted. Rows sort by points descending and user ID for stable display; ranks use standard competition ranking, so tied ranks skip subsequent positions (for example, `1, 1, 3`).
- **Match completion limitation:** `Match.status` is an unrestricted string and has no documented completion semantics or authoritative completion field. The leaderboard does not infer completion from status. An unfinished final match over remains pending until an authoritative completion signal is added in separately approved scope.
- **Simulation cricket-data limitation:** Simulation accepts only the existing strict `BallEvent.data` fields and preserves their values. BallEvent has no legal-delivery indicator, and neither simulation nor leaderboard infers legal deliveries, official overs, or run rate.
- **Real-time ball delivery:** After the transaction commits, the append service maps the stored event to the same public DTO used by ball history and publishes it through a process-local, match-keyed hub. The WebSocket handler subscribes before loading replay history, buffers concurrent notifications, and sends history before transitioning to live delivery. Per-connection sends are serialized and require the next contiguous sequence. If a notification exposes a gap, the handler queries MongoDB to fill it; it never relies on buffer sorting alone, skips a sequence, sends duplicates, or sends a later sequence before the gap is resolved. The sent cursor advances only after the WebSocket send callback succeeds. An unrecoverable gap or post-upgrade delivery failure closes the connection safely; reconnect replay uses the client’s last received sequence.
- **WebSocket protocol:** Messages use the project-selected `{ "type": "ball", "seq": <seq>, "ball": <existing BallEvent DTO> }` envelope, with equal top-level and DTO sequence values. An omitted `since` defaults to `0`; malformed parameters are rejected before upgrade with safe HTTP 400/404 responses. This envelope and the public-auth choice are application decisions, not additional competition-mandated requirements.
- **Chat WebSocket:** `/ws/chat?matchId=<id>` sends `{ "type": "chat", "message": <ChatMessage DTO> }` to public, receive-only subscribers. One upgrade dispatcher routes `/ws` to the existing ball handler and `/ws/chat` to the independent chat handler, preventing competing upgrade listeners. Chat live fan-out is process-local; the public history API is its persistence/recovery source. Chat messages are not assigned ball sequence numbers.
- **Deployment boundary:** Live fan-out currently reaches connections on the same Node.js process only. MongoDB history supports replay/reconnect recovery, but cross-process or multi-instance notification distribution is future scalability work and is not implemented. No Redis, broker, or external pub/sub is used.
- **Shutdown:** The server stops accepting HTTP requests/upgrades, closes WebSocket clients with a going-away close, removes per-connection subscriptions, and disconnects from MongoDB after server connections are closed.
- **JWT auth:** Signup/login return the required `{ "token": "...", "user": {} }`. Protected requests use `Authorization: Bearer <token>`. Tokens are signed and validated server-side; passwords are bcrypt-hashed; responses use a public user shape without password/hash. The frontend persists the JWT in localStorage and stores public user data separately; client-side logout clears local data only. There is no refresh or server-side logout/revocation endpoint.
- **Roles:** The simulation route enforces admin-only access on the server after authentication and checks the current database-backed User role. Client-side route protection improves UX but cannot replace server authorization.
- **WebSocket:** Phase 4 attaches `ws` to the HTTP server at `/ws`; the verified implementation uses match subscriptions, contiguous replay/live delivery, and the selected message envelope described above. Do not use Socket.IO.
- **Gemini:** A reusable backend service handles moderation and match Q&A only. It uses the Gemini Developer API model `gemini-3.5-flash-lite` with `GEMINI_API_KEY` in the `x-goog-api-key` HTTP header; the key is never put in a URL or sent to the client. Requests have an 8-second timeout and safe provider errors. Moderation sends only submitted chat text; Q&A sends the question, public match metadata, per-innings persisted run totals and recorded-event counts, and the latest 12 ball events, not user identity, profile data, or chat history. Recorded events may include wides/no-balls, so their count is not a legal-ball count; official overs and run rate are not inferred. Missing configuration/provider failures do not crash the server; moderation fails closed. Commentary is deferred.

## Security boundaries

- The browser receives only public app data and, as explicitly required, the JWT from signup/login. Never render/log the token or put it in a URL.
- Signing secrets, passwords, password hashes, Gemini keys, database credentials and other private data stay out of responses, UI, logs, source control and frontend bundles.
- `.env.example` files contain placeholders only. Real `.env` files are ignored.
- API code validates inputs, rate-limits chat sends and AI questions, and returns safe errors. User-submitted chat/question text is sent to Google Gemini for moderation/answering; no user identifiers or profile data are included.

## Phase 9 integration verification status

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

# Architecture — KRiKBUZZ LIVE

## Implemented backend scope

This is a JavaScript-only npm monorepo. The Phase 1 foundation has been extended with Phase 2 backend authentication, Phase 3 match listing and ball-history APIs, the verified Phase 4 WebSocket ball stream, and Phase 5 predictions and leaderboard. The frontend remains a Vite/React application shell. Chat, AI, and administration remain future phases and are not represented as working functionality.

## System overview

```text
Browser
  └── React + Vite client (client/)
        └── future HTTP API requests to Express
              └── Express app + Node HTTP server (server/)
                    ├── health, auth, and match APIs
                    ├── MongoDB/Mongoose data access
                    ├── ws upgrade endpoint and process-local event hub
                    └── future server-only Gemini integration
```

The frontend and backend are separate npm workspaces. This lets one root `npm install` install both while keeping browser code and server-only packages in different folders.

## Client

- React components describe the interface; JSX is JavaScript syntax for writing those components.
- Vite runs the local development server and builds static production assets.
- React Router is set up at the application root. The current route is only a foundation shell, not the full set of product pages.
- Tailwind CSS supplies utility classes; the initial palette and base styles are in `client/tailwind.config.js` and `client/src/styles/index.css`.
- Axios, Lucide React, and React Router are included for planned app use. No real API integration or auth state exists yet.
- Future API requests should be organized in feature service modules and share one configured Axios client.

## Server

- `server/src/app.js` constructs the Express app and exposes the health, authentication, and Phase 3 match routes.
- `server/src/server.js` loads environment variables, connects to MongoDB, creates the Node HTTP server, attaches the WebSocket upgrade handler, and manages shutdown.
- Keeping app construction separate from startup makes later tests easier without opening a listening port.
- Auth and match features use focused route/controller/service/validator/model modules rather than putting all logic in `server.js`.
- `GET /api/matches` and `GET /api/matches/:id/balls` are public read endpoints. Their response details and ball payload fields are project implementation decisions; see `API_CONTRACT.md`.
- The public `/ws?matchId=<id>&since=<seq>` endpoint uses standard `ws` and is attached to the same HTTP server. It does not require JWT authentication.

## Data, identity, live updates and future AI

- **MongoDB/Mongoose:** The server connects to the application database and persists users, matches, ball events, and predictions. Real database credentials belong only in ignored server environment files. Tests use the guarded `krickbuzz_live_test` database only.
- **Match events:** `Match` stores match name/status and an internal `lastBallSeq` counter. `BallEvent` stores each event separately with a required match reference, sequence, structured data, and creation time. Its unique `{ matchId: 1, seq: 1 }` index prevents duplicate sequences and supports history queries filtered by match and `seq > since`.
- **Sequence allocation:** The internal append service increments `lastBallSeq` and inserts the corresponding event in one MongoDB transaction. A failed insert rolls back the counter. Same-process appends are queued per match to avoid unnecessary transaction write conflicts; the database transaction/counter remains authoritative across processes. No public event-writing endpoint is part of Phase 3.
- **Predictions:** `Prediction` stores immutable match/user references, innings, over, bucket, and creation time. Its unique `{ matchId: 1, userId: 1, innings: 1, over: 1 }` index enforces one prediction per user for an over. Ball events also have a `{ matchId: 1, data.innings: 1, data.over: 1, seq: 1 }` lookup index for cutoff and scoring queries.
- **Prediction cutoff coordination:** `Match.predictionCutoffVersion` is an internal hidden counter. Prediction submission increments it, checks that no target-over event exists, and inserts the prediction in one transaction. Ball append increments the same counter alongside `lastBallSeq` and its event insert. Both writers therefore contend on the same Match document: the transaction that loses a concurrent write conflict retries against committed state and rechecks the cutoff. The counter does not change ball sequence values or appear in public match DTOs.
- **Prediction scoring and leaderboard:** The service sums each target over's `BallEvent.data.runs`. Exact bucket matches earn one point; other predictions earn zero. An over is finalized by a later-sequenced event with a higher over in the same innings, or by a later-sequenced event in a higher innings for that innings' last observed over. Six deliveries are not treated as an over-completion rule. Only finalized predictions contribute to points/counts; users with no finalized predictions are omitted. Rows sort by points descending and user ID for stable display; ranks use standard competition ranking, so tied ranks skip subsequent positions (for example, `1, 1, 3`).
- **Match completion limitation:** `Match.status` is an unrestricted string and has no documented completion semantics or authoritative completion field. The leaderboard does not infer completion from status. An unfinished final match over remains pending until an authoritative completion signal is added in separately approved scope.
- **Real-time ball delivery:** After the transaction commits, the append service maps the stored event to the same public DTO used by ball history and publishes it through a process-local, match-keyed hub. The WebSocket handler subscribes before loading replay history, buffers concurrent notifications, and sends history before transitioning to live delivery. Per-connection sends are serialized and require the next contiguous sequence. If a notification exposes a gap, the handler queries MongoDB to fill it; it never relies on buffer sorting alone, skips a sequence, sends duplicates, or sends a later sequence before the gap is resolved. The sent cursor advances only after the WebSocket send callback succeeds. An unrecoverable gap or post-upgrade delivery failure closes the connection safely; reconnect replay uses the client’s last received sequence.
- **WebSocket protocol:** Messages use the project-selected `{ "type": "ball", "seq": <seq>, "ball": <existing BallEvent DTO> }` envelope, with equal top-level and DTO sequence values. An omitted `since` defaults to `0`; malformed parameters are rejected before upgrade with safe HTTP 400/404 responses. This envelope and the public-auth choice are application decisions, not additional competition-mandated requirements.
- **Deployment boundary:** Live fan-out currently reaches connections on the same Node.js process only. MongoDB history supports replay/reconnect recovery, but cross-process or multi-instance notification distribution is future scalability work and is not implemented. No Redis, broker, or external pub/sub is used.
- **Shutdown:** The server stops accepting HTTP requests/upgrades, closes WebSocket clients with a going-away close, removes per-connection subscriptions, and disconnects from MongoDB after server connections are closed.
- **JWT auth:** Signup/login return the required `{ "token": "...", "user": {} }`. Protected requests use `Authorization: Bearer <token>`. Tokens are signed and validated server-side; passwords are bcrypt-hashed; responses use a public user shape without password/hash. Token storage/lifetime/refresh are not yet specified.
- **Roles:** The server must authorize admin-only simulation. Client-side route protection improves UX but cannot replace server authorization.
- **WebSocket:** Phase 4 attaches `ws` to the HTTP server at `/ws`; the verified implementation uses match subscriptions, contiguous replay/live delivery, and the selected message envelope described above. Do not use Socket.IO.
- **Gemini:** A future reusable AI service runs only on the server; never bundle an API key in client assets.

## Security boundaries

- The browser receives only public app data and, as explicitly required, the JWT from signup/login. Never render/log the token or put it in a URL.
- Signing secrets, passwords, password hashes, Gemini keys, database credentials and other private data stay out of responses, UI, logs, source control and frontend bundles.
- `.env.example` files contain placeholders only. Real `.env` files are ignored.
- Future API code should validate inputs, limit abusive requests, use a configured CORS allowlist, apply security headers, and return safe errors.

## Beginner-friendly setup choices

- npm workspaces avoid requiring separate dependency-install steps for client and server.
- Separate `dev:client` and `dev:server` commands let you see each process in its own terminal.
- The health route confirms that the backend starts and responds independently of business endpoints.
- The plan keeps unprovided competition response shapes marked TBD instead of guessing, protecting compatibility with automated tests.

# Architecture — KRiKBUZZ LIVE

## Implemented backend scope

This is a JavaScript-only npm monorepo. The initial Phase 1 foundation has been extended with the Phase 2 backend authentication work and the Phase 3 match listing and ball-history APIs. The frontend remains a Vite/React application shell. WebSockets, predictions, chat, AI, and administration remain future phases and are not represented as working functionality.

## System overview

```text
Browser
  └── React + Vite client (client/)
        └── future HTTP API requests to Express
              └── Express app (server/)
                    ├── future route/controller/service layers
                    ├── future MongoDB/Mongoose data access
                    ├── future ws events attached to HTTP server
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
- `server/src/server.js` loads environment variables and starts the HTTP listener.
- Keeping app construction separate from startup makes later tests easier without opening a listening port.
- Auth and match features use focused route/controller/service/validator/model modules rather than putting all logic in `server.js`.
- `GET /api/matches` and `GET /api/matches/:id/balls` are public read endpoints. Their response details and ball payload fields are project implementation decisions; see `API_CONTRACT.md`.

## Future data, identity, live updates and AI

- **MongoDB/Mongoose:** The server connects to the application database and persists users, matches, and ball events. Real database credentials belong only in ignored server environment files. Tests use the guarded `krickbuzz_live_test` database only.
- **Match events:** `Match` stores match name/status and an internal `lastBallSeq` counter. `BallEvent` stores each event separately with a required match reference, sequence, structured data, and creation time. Its unique `{ matchId: 1, seq: 1 }` index prevents duplicate sequences and supports history queries filtered by match and `seq > since`.
- **Sequence allocation:** The internal append service increments `lastBallSeq` and inserts the corresponding event in one MongoDB transaction. A failed insert rolls back the counter. Same-process appends are queued per match to avoid unnecessary transaction write conflicts; the database transaction/counter remains authoritative across processes. No public event-writing endpoint is part of Phase 3.
- **JWT auth:** Signup/login return the required `{ "token": "...", "user": {} }`. Protected requests use `Authorization: Bearer <token>`. Tokens are signed and validated server-side; passwords are bcrypt-hashed; responses use a public user shape without password/hash. Token storage/lifetime/refresh are not yet specified.
- **Roles:** The server must authorize admin-only simulation. Client-side route protection improves UX but cannot replace server authorization.
- **WebSocket:** Later attach `ws` to the HTTP server at `/ws`. Implement match subscription and sequence-aware replay/live handoff to meet the exact contract. Do not use Socket.IO. The JSON envelope is not yet defined.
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

# KRiKBUZZ LIVE

KRiKBUZZ LIVE (`krickbuzz-live`) is a mobile-first cricket web application project. Its planned product features include live scores, ball-by-ball updates, over predictions, fan chat, AI assistance/commentary, and an administrator match simulator.

> **Current status:** The backend and React client cover the planned phase scope, plus a public `demo` match and AI ball commentary. A December 26, 2026 backend regression (7 suites, 99 tests) passed **before** the demo and commentary changes; it has not been re-run since. The client production build passes. The demo and commentary features have not been verified against MongoDB, the live Gemini API or a browser. Deployment has not been completed.
>
> Later paging, startup and reliability changes, and the new `server/test/*.unit.test.js` tests, have not been run or built. The unit tests need no database or Gemini key (`npm test --workspace server -- unit`).
>
> Stage 8 changed three behaviors: predictions score 10 (exact), 3 (adjacent) or 0; chat sends are limited to 5 per IP per 10 seconds; and ball history returns every retained ball unless `limit` (up to 1000) is given. None of this has been tested or built.

## Deploy (one web service + MongoDB Atlas)

- Build command: `npm install --include=dev && npm run build`
- Start command: `npm start`
- Environment: `MONGODB_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `GEMINI_API_KEY`, `NODE_ENV=production`
- Run one instance only, on a plan that does not sleep. Express serves the built client, the API and the WebSockets.

## Behaviour to know

- The demo keeps the latest 4 innings. Older predictions are scored before their balls are deleted.
- AI commentary lines are generated per outcome and reused, to stay within the Gemini quota. Template text is used until a line exists.
- Without `limit`, `GET /api/matches/:id/balls` returns every retained ball after `since`.
- Players in the demo are fictional.

## Technology

- **Client:** React, Vite, JavaScript/JSX, Tailwind CSS, React Router, Axios, Lucide React
- **Server:** Node.js, Express, Mongoose, JWT authentication, bcrypt, JavaScript
- **Real-time communication:** Standard WebSocket with `ws`
- **Remaining phases:** Verification of the demo and commentary features, and match-management administration

## Requirements

- Node.js 20.13.0 or newer and npm
- Git

## Install

From the repository root, install both workspace packages and create the lockfile:

```bash
npm install
```

The backend now connects to MongoDB. Configure its required environment variables using safe local settings; do not use production credentials for tests.
For chat moderation, match Q&A and ball commentary, set `GEMINI_API_KEY` in the backend's ignored `server/.env` file. The server starts without it: AI questions and chat sends fail safely with a service-unavailable response, and commentary uses fallback text. The key is used only by the backend and is sent to the Gemini Developer API through the request header, never in a URL or frontend bundle.

## Start the frontend

In one terminal at the repository root:

```bash
npm run dev:client
```

Open the local URL printed by Vite (normally `http://localhost:5173`).

## Start the backend

In a second terminal at the repository root:

```bash
npm run dev:server
```

The server listens on port `3000` by default. To change it locally, copy `server/.env.example` to `server/.env` and set `PORT`. Never commit `.env` or put real credentials in chat.

For local browser integration testing against the disposable test database, configure `MONGODB_TEST_URI` in `server/.env` to target `krickbuzz_live_test`. Enable the mode explicitly in a PowerShell terminal at the repository root:

```powershell
$env:LOCAL_INTEGRATION_TEST_MODE = "true"
npm run dev:server
```

Stop the server with `Ctrl+C`. The mode requires `MONGODB_TEST_URI` and never falls back to `MONGODB_URI`; it does not clear or seed data during startup. Close this terminal or run `Remove-Item Env:LOCAL_INTEGRATION_TEST_MODE` before starting the backend normally.

Check the health endpoint:

```bash
curl.exe http://localhost:3000/api/health
```

Expected JSON:

```json
{"status":"ok"}
```

To run the backend without the development file watcher:

```bash
npm run start:server
```

## Demo match and commentary

On startup the server creates a match with the public ID `demo` if none exists. In normal mode a background simulator then adds a synthetic ball about every 2.5 seconds, and each persisted ball gets one line of commentary from Gemini, or deterministic fallback text. Open `/matches/demo` in the client.

The database is chosen only by `LOCAL_INTEGRATION_TEST_MODE`. `NODE_ENV` does not change it; it controls whether the background tasks start.

| `LOCAL_INTEGRATION_TEST_MODE` | `NODE_ENV` | Database and URI variable | Automatic simulator | Commentary worker |
| --- | --- | --- | --- | --- |
| Not `true` (normal mode) | unset, `development` or `production` | `krickbuzz_live`, `MONGODB_URI` | Runs | Runs |
| Not `true` | `test` | `krickbuzz_live`, `MONGODB_URI` | Off | Off |
| `true` | unset, `development` or `production` | `krickbuzz_live_test`, `MONGODB_TEST_URI` | Off | Runs |
| `true` | `test` | `krickbuzz_live_test`, `MONGODB_TEST_URI` | Off | Off |

Every row creates the demo match if it is missing. `NODE_ENV=test` on its own does **not** select the test database, and it also turns off API rate limiting. Other `NODE_ENV` values are rejected. `JWT_SECRET` and `JWT_EXPIRES_IN` are required in every mode, and the integration-mode URI must name `krickbuzz_live_test`.

To run safely:

- **Normal mode writes continuously.** For development, point `MONGODB_URI` at a separate, disposable deployment, never at production. The database name is fixed, so a different name in the URI does not isolate data. The deployment must support transactions.
- **Run one server process per database.** Each process in normal mode starts its own simulator.
- **Startup changes indexes.** It can create the unique demo-match and commentary indexes on the selected database.
- **Gemini quota is shared.** The demo can request roughly 34,500 commentaries a day, with or without viewers. Exhausting the quota also affects chat moderation and match Q&A. Leave `GEMINI_API_KEY` unset to use fallback text only, noting that this disables chat sends and Q&A too.
- **Integration mode still calls Gemini** for balls added by admin simulation when a key is set.

Design details and known limitations are in [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md#demo-match-and-ball-commentary).

## Project map

- `client/` — React application and Vite/Tailwind setup
- `server/` — Express application and server startup
- `docs/API_CONTRACT.md` — mandatory competition contract and unspecified details
- `docs/ARCHITECTURE.md` — system structure and security boundaries
- `docs/FRONTEND_PLAN.md` — plans for all 14 required frontend pages
- `PROJECT_CHECKLIST.md` — ten project phases and verified progress

## API contract and phase scope

The competition API names, methods, explicit request fields, response shapes, WebSocket requirements, and prediction buckets are documented in [docs/API_CONTRACT.md](./docs/API_CONTRACT.md). Unspecified response or protocol details are explicitly marked TBD and must not be guessed as competition requirements.

The backend implements `GET /api/health`, signup/login, match and ball history, predictions, leaderboard, `GET`/`POST /api/matches/:id/chat`, authenticated `POST /api/matches/:id/ask`, admin simulation, the ball stream at `/ws?matchId=<id>&since=<seq>`, the commentary stream at `/ws/commentary?matchId=<id>&since=<seq>`, and public chat delivery at `/ws/chat?matchId=<id>`. `<id>` is a match ObjectId or `demo`. Chat writes are authenticated and Gemini-moderated; history and both receive streams are public. Gemini API access is backend-only. Live fan-out is process-local; chat history, ball events and commentary persist in MongoDB. The React client uses these APIs. See [PROJECT_CHECKLIST.md](./PROJECT_CHECKLIST.md) for phase status and deferred work.

## Secret handling

- Store real local settings in ignored `.env` files; the checked-in `.env.example` contains placeholders only.
- Do not log, display, commit, place in URLs, or share authentication tokens or credentials.
- The signup/login API returns a JWT only in its `token` response field. The signing secret and password hashes must never be exposed.

## Test logins

Fill in after creating the accounts on the live database: one fan and one admin.

## AI usage log

- December 26: Claude reviewed the code and wrote the deployment, commentary pooling, player statistics, history retention, rate limit, practice match, leaderboard refresh and prediction form changes. These were syntax-checked, with small checks of the pure logic only.

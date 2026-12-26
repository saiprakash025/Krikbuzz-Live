# KRiKBUZZ LIVE

KRiKBUZZ LIVE (`krickbuzz-live`) is a mobile-first cricket web application project. Its planned product features include live scores, ball-by-ball updates, over predictions, fan chat, AI assistance/commentary, and an administrator match simulator.

> **Current status:** The backend implementation is complete through the phase scope, and the December 26, 2026 full backend regression passed 7 suites and 99 tests. The React/Vite client has a production build. Gemini uses `gemini-3.5-flash-lite` for direct REST requests. Live Q&A was verified after migration; live moderation verification remains partially unverified. Browser runtime testing and deployment have not been completed.

## Technology

- **Client:** React, Vite, JavaScript/JSX, Tailwind CSS, React Router, Axios, Lucide React
- **Server:** Node.js, Express, Mongoose, JWT authentication, bcrypt, JavaScript
- **Real-time communication:** Standard WebSocket with `ws`
- **Remaining phases:** AI commentary and administration

## Requirements

- Node.js 20.13.0 or newer and npm
- Git

## Install

From the repository root, install both workspace packages and create the lockfile:

```bash
npm install
```

The backend now connects to MongoDB. Configure its required environment variables using safe local settings; do not use production credentials for tests.
For chat moderation and match Q&A, set `GEMINI_API_KEY` in the backend's ignored `server/.env` file. The server starts without it, but AI requests and chat sends fail safely with a service-unavailable response until it is configured. The key is used only by the backend and is sent to the Gemini Developer API through the request header, never in a URL or frontend bundle.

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

## Project map

- `client/` — React application and Vite/Tailwind setup
- `server/` — Express application and server startup
- `docs/API_CONTRACT.md` — mandatory competition contract and unspecified details
- `docs/ARCHITECTURE.md` — system structure and security boundaries
- `docs/FRONTEND_PLAN.md` — plans for all 14 required frontend pages
- `PROJECT_CHECKLIST.md` — ten project phases and verified progress

## API contract and phase scope

The competition API names, methods, explicit request fields, response shapes, WebSocket requirements, and prediction buckets are documented in [docs/API_CONTRACT.md](./docs/API_CONTRACT.md). Unspecified response or protocol details are explicitly marked TBD and must not be guessed as competition requirements.

The backend implements `GET /api/health`, signup/login, match and ball history, predictions, leaderboard, `GET`/`POST /api/matches/:id/chat`, authenticated `POST /api/matches/:id/ask`, the ball stream at `/ws?matchId=<id>&since=<seq>`, and public chat delivery at `/ws/chat?matchId=<id>`. Chat writes are authenticated and Gemini-moderated; history and both receive streams are public. Gemini API access is backend-only and requires `GEMINI_API_KEY`; the key is sent in an HTTP header, never in a URL. The ball WebSocket envelope and replay behavior are unchanged. Both live fan-out channels are process-local; chat history and ball events persist in MongoDB. The client shell is not yet integrated with these APIs. See [PROJECT_CHECKLIST.md](./PROJECT_CHECKLIST.md) for phase status and deferred work.

## Secret handling

- Store real local settings in ignored `.env` files; the checked-in `.env.example` contains placeholders only.
- Do not log, display, commit, place in URLs, or share authentication tokens or credentials.
- The signup/login API returns a JWT only in its `token` response field. The signing secret and password hashes must never be exposed.

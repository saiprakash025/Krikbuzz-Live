# KRiKBUZZ LIVE

KRiKBUZZ LIVE (`krickbuzz-live`) is a mobile-first cricket web application project. Its planned product features include live scores, ball-by-ball updates, over predictions, fan chat, AI assistance/commentary, and an administrator match simulator.

> **Current status:** Phases 1–5 are complete. Phase 6 chat and Gemini Q&A features are implemented; the focused chat API suite passes, but chat WebSocket verification and the full backend regression remain unverified because test database connectivity is intermittent. AI commentary and administration are deferred. The React/Vite client remains a starter shell.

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
For chat moderation and match Q&A, set `GEMINI_API_KEY` in the backend's ignored `server/.env` file. The server starts without it, but AI requests and chat sends fail safely with a service-unavailable response until it is configured. The key is used only by the backend.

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

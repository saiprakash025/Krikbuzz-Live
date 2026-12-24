# KRiKBUZZ LIVE

KRiKBUZZ LIVE (`krickbuzz-live`) is a mobile-first cricket web application project. Its planned product features include live scores, ball-by-ball updates, over predictions, fan chat, AI assistance/commentary, and an administrator match simulator.

> **Current status:** Phases 1–5 are complete. The Express backend implements health, signup/login, match listing, ball history, public per-match WebSocket ball updates with MongoDB persistence, prediction submission, and per-match leaderboards. The React/Vite client remains a starter shell; chat, AI, and administration are not implemented.

## Technology

- **Client:** React, Vite, JavaScript/JSX, Tailwind CSS, React Router, Axios, Lucide React
- **Server:** Node.js, Express, Mongoose, JWT authentication, bcrypt, JavaScript
- **Real-time communication:** Standard WebSocket with `ws`
- **Remaining phases:** Fan chat, administration, and server-side Google Gemini integration

## Requirements

- Node.js 20.13.0 or newer and npm
- Git

## Install

From the repository root, install both workspace packages and create the lockfile:

```bash
npm install
```

The backend now connects to MongoDB. Configure its required environment variables using safe local settings; do not use production credentials for tests.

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

The backend implements `GET /api/health`, signup/login, `GET /api/matches`, `GET /api/matches/:id/balls`, and the Phase 4 `/ws?matchId=<id>&since=<seq>` ball-event stream. Match reads and WebSocket connections are public; signup/login use bearer JWT authentication for protected routes. WebSocket messages use the existing BallEvent DTO in the project-selected `{ "type": "ball", "seq": 1, "ball": {} }` envelope. Live fan-out is limited to the current server process; missed events are recovered from MongoDB history on reconnect. The client shell is not yet integrated with these APIs. See [PROJECT_CHECKLIST.md](./PROJECT_CHECKLIST.md) for phase status and future work.

## Secret handling

- Store real local settings in ignored `.env` files; the checked-in `.env.example` contains placeholders only.
- Do not log, display, commit, place in URLs, or share authentication tokens or credentials.
- The signup/login API returns a JWT only in its `token` response field. The signing secret and password hashes must never be exposed.

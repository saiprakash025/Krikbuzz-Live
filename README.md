# KRiKBUZZ LIVE

KRiKBUZZ LIVE (`krickbuzz-live`) is a planned, mobile-first cricket web application. Its future features include live scores, ball-by-ball updates, over predictions, fan chat, AI assistance/commentary, and an administrator match simulator.

> **Current status:** Phase 1 foundation only. This repository currently contains a small React/Vite shell and the Express health check. Match, authentication, database, WebSocket, AI, chat, prediction, and administration features are not implemented.

## Technology

- **Client:** React, Vite, JavaScript/JSX, Tailwind CSS, React Router, Axios, Lucide React
- **Server:** Node.js, Express, JavaScript
- **Later phases:** MongoDB Atlas/Mongoose, JWT authentication, bcrypt, standard WebSocket with `ws`, and server-side Google Gemini integration

## Requirements

- Node.js 20.13.0 or newer and npm
- Git

## Install

From the repository root, install both workspace packages and create the lockfile:

```bash
npm install
```

No database, AI key, or real credential is needed to run the Phase 1 foundation.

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

Only `GET /api/health` is implemented in Phase 1. Do not treat the visual shell as a working match product. The next phase requires separate approval; see [PROJECT_CHECKLIST.md](./PROJECT_CHECKLIST.md).

## Secret handling

- Store real local settings in ignored `.env` files; the checked-in `.env.example` contains placeholders only.
- Do not log, display, commit, place in URLs, or share authentication tokens or credentials.
- The eventual signup/login API is required to return a JWT only in its `token` response field. The signing secret and password hashes must never be exposed.

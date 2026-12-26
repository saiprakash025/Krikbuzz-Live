# KRiKBUZZ LIVE

A mobile-first, real-time cricket match centre with an always-running demo match, over predictions, fan chat and AI features.

**Live demo:** https://krikbuzz-live-e9h8.onrender.com/matches/demo

See [ARCHITECTURE.md](./docs/ARCHITECTURE.md) for the design, data model and trade-offs.

## Test logins

| Role | Email | Password |
|---|---|---|
| Fan | TODO | TODO |
| Admin | TODO | TODO |

These accounts exist only for review. Their passwords are used nowhere else.

## Tech stack

React, Vite and Tailwind CSS; Node.js, Express, `ws`, Mongoose; MongoDB Atlas; Google Gemini (`gemini-3.5-flash-lite`); JWT and bcrypt. Hosted on Render.

## Setup

Needs Node.js 20.13 or newer and a MongoDB deployment that supports transactions (Atlas works).

```bash
npm install
cp server/.env.example server/.env   # PowerShell: Copy-Item server/.env.example server/.env
```

Fill in `server/.env`, then run these in two terminals:

```bash
npm run dev:server   # API and WebSockets on http://localhost:3000
npm run dev:client   # web app on http://localhost:5173
```

The server creates the `demo` match and starts the ball simulator. Use a separate database for development, because the simulator writes continuously.

### Environment variables

[`server/.env.example`](./server/.env.example) lists them all.

| Name | Purpose |
|---|---|
| `MONGODB_URI` | Application database (`krickbuzz_live`) |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | Token signing and lifetime, for example `7d` |
| `GEMINI_API_KEY` | Commentary, moderation and Q&A. Without it, chat sends and Ask return 503 and commentary uses template text |
| `PORT` | Defaults to 3000 |
| `NODE_ENV` | `development`, `production` or `test` |
| `MONGODB_TEST_URI` | Test database; must target `krickbuzz_live_test` |
| `LOCAL_INTEGRATION_TEST_MODE` | `true` runs the server against the test database without the simulator |

### Create the admin

Signup always creates a fan. To create the first admin, run this in an interactive terminal:

```bash
npm run bootstrap:admin --workspace server
```

### Tests

```bash
npm test --workspace server            # all; needs MONGODB_TEST_URI
npm test --workspace server -- unit    # unit tests only; no database needed
npm run build                          # client production build
```

Last full run (26 December 2026): all 191 tests passed.

## Deployment

One Render web service serves the client, API and WebSockets.

- Build: `npm install --include=dev && npm run build`
- Start: `npm start`
- Health check: `/api/health`
- Run exactly one instance. On a free instance, an external monitor must call `/api/health` every 5 minutes to stop it sleeping.

## API

| Method and path | Access |
|---|---|
| `GET /api/health` | Public |
| `POST /api/auth/signup`, `POST /api/auth/login` | Public |
| `GET /api/matches` | Public |
| `GET /api/matches/:id/balls?since=<seq>` | Public |
| `WS /ws?matchId=<id>&since=<seq>` | Public |
| `WS /ws/commentary?matchId=<id>&since=<seq>`, `WS /ws/chat?matchId=<id>` | Public |
| `POST /api/matches/:id/predictions` | Signed in |
| `GET /api/matches/:id/leaderboard` | Public |
| `GET /api/matches/:id/chat` | Public |
| `POST /api/matches/:id/chat`, `POST /api/matches/:id/ask` | Signed in |
| `POST /api/matches/:id/simulate` | Admin |

Admin simulation needs a match with no balls. Use **Admin Practice Match**, not `demo`. Details are in [API_CONTRACT.md](./docs/API_CONTRACT.md).

## Feature status

| Requirement | Status |
|---|---|
| M1 Auth and roles | Done |
| M2 Sequenced live feed and scorecard | Done, for the latest 4 innings |
| M3 WebSocket fan-out and replay | Done; the 50-client, 1-second target has not been load tested |
| M4 Predictions and leaderboard | Mostly done: any over that has not started is accepted, not only the next one |
| M5 Chat, rate limit, AI moderation | Implemented; verify on the live link |
| M6 AI commentary | Partial: AI lines are reused per outcome, with template text until one exists |
| M6 Ask the match | Implemented: totals are computed in code; answer wording is not verified automatically |
| M7 Responsive UI and states | Basics done; not audited with a screen reader |
| G1 Redis scaling, G2 innings summary | Not built |
| Bonus features | Not built |

## Demo behaviour

- A ball is added about every 2.5 seconds. A real match has 2 innings; the demo keeps counting, so innings 3 and 4 are the second match.
- Only the latest 4 innings are kept. Predictions for older innings are scored before their balls are deleted.
- Players are fictional.
- Limits: 5 chat messages per 10 seconds and 5 questions per minute, per user.

## AI usage log

| Date (2026) | Tool | Used for |
|---|---|---|
| TODO | TODO: other tools, such as GitHub Copilot | TODO |
| 26 December | Claude | Code review against the brief and deployment guidance |
| 26 December | Claude | Wrote static serving, commentary reuse, player statistics, history retention, per-user rate limits, practice match, leaderboard refresh and prediction form changes |
| 26 December | Claude | Fixed reused commentary naming wrong overs and balls |
| 26 December | Claude | Drafted this README and ARCHITECTURE.md |

## Secrets

Real values belong only in the ignored `server/.env` file and the host's environment settings.

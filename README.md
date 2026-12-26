# KRiKBUZZ LIVE

A mobile-first, real-time cricket match centre with an always-running demo match, over predictions, fan chat and AI features.

**Live demo:** https://krikbuzz-live-e9h8.onrender.com/matches/demo

See [ARCHITECTURE.md](./docs/ARCHITECTURE.md) for the design, data model and trade-offs.

## Test logins

| Role | Email | Password |
|---|---|---|
| Fan | rahul.sharma@krickbuzz.com | Rahul@12345 |
| Admin | cricket.admin@example.com | qw12er45 |

These accounts exist only for review. Their passwords are used nowhere else.

To try the admin feature, log in as admin and simulate balls on **Admin Practice Match**. A match can be simulated only once; if it is already used, restarting the server creates a fresh one.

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

Last full run (26 December 2026): all 194 tests passed. The innings summary and voice Ask were added after this run.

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
| `GET /api/matches/:id/innings-summary` | Public |

Admin simulation needs a match with no balls. Use **Admin Practice Match**, not `demo`. Details are in [API_CONTRACT.md](./docs/API_CONTRACT.md).

## Feature status

| Requirement | Status |
|---|---|
| M1 Auth and roles | Done |
| M2 Sequenced live feed and scorecard | Done, for the latest 4 innings |
| M3 WebSocket fan-out and replay | Done; in one 50-client test |
| M4 Predictions and leaderboard | Done: only the next over is accepted |
| M5 Chat, rate limit, AI moderation | Implemented; verify on the live link |
| M6 AI commentary | Done: each ball is queued for a line without delaying the feed; AI lines are reused per outcome, with template text as fallback |
| M6 Ask the match | Implemented: totals are computed in code; answer wording is not verified automatically |
| M7 Responsive UI and states | Done: responsive layout, loading, empty and error states, keyboard and screen-reader basics
| G1 Redis scaling | Not built |
| G2 AI innings summary | Implemented, not yet tested: 3 highlights computed from stored balls, short AI text with a template fallback |
| Bonus: voice Ask | Implemented, not yet tested: speak a question in browsers that support speech recognition, then press Ask |
| Bonus: push notifications, offline PWA | Not built |

## Demo behaviour

- A ball is added about every 2.5 seconds. A real match has 2 innings; the demo keeps counting, so innings 3 and 4 are the second match.
- Only the latest 4 innings are kept. Predictions for older innings are scored before their balls are deleted.
- Players are fictional.
- Limits: 5 chat messages per 10 seconds and 5 questions per minute, per user.

## AI usage log

### Project: krickbuzz-live

**Development period:** 22 December 2026 – 26 December 2026
**Purpose:** AccioJob India AI Open – Full Stack Developer (Build)

### 1. AI Tools Used

| Tool | Role in the project |
|---|---|
| GitHub Copilot | AI-assisted development in VS Code, implementation planning, code suggestions, and coding support through Agent mode. |
| ChatGPT (OpenAI) | Requirement analysis, architecture planning, Copilot prompts, implementation guidance, code review, debugging, patch preparation, and documentation. |
| Claude (Anthropic) | Code review, feature code, bug fixes, README and ARCHITECTURE drafting, deployment and testing help. |
| Google Gemini API | Integration into the application for AI-generated cricket commentary, Ask Match, and chat moderation. |

### 2. Daily AI Usage Record

#### 22 December 2026 – Project Planning and Initial Setup

**GitHub Copilot**
- Used as the planned AI coding assistant for the project.
- Prepared an Agent-mode implementation workflow for project initialization.
- Planned the JavaScript-based React, Vite, Node.js, and Express architecture.

**ChatGPT**
- Analysed the project requirements and mandatory API contract.
- Helped define the frontend/backend structure and implementation phases.
- Prepared detailed instructions for Copilot, including project setup, documentation, security considerations, and Git workflow.
- Discussed the intended Gemini API integration.

**Outcome:** Established the development approach and phased implementation plan.

#### 23 December 2026 – Backend Development and Match APIs

**GitHub Copilot**
- Assisted with implementation through the phased coding workflow.
- Worked on the backend development stages.
- Phase 2 was committed to Git.
- Prepared for Phase 3 implementation covering match APIs and ball-history retrieval.

**ChatGPT**
- Prepared the Phase 3 implementation instructions for Copilot.
- Helped define the match listing endpoint and ball-history endpoint with sequence-based retrieval.
- Reviewed implementation requirements and discussed security and verification.

**Outcome:** Phase 2 was committed, and work progressed towards the match API functionality.

#### 24 December 2026 – Predictions and Leaderboard

**GitHub Copilot**
- Used for the Phase 5 Predictions and Leaderboard implementation workflow.
- Assisted with implementation planning for prediction submission, over locking, prediction scoring, and leaderboard functionality.

**ChatGPT**
- Prepared detailed Copilot instructions for Phase 5.
- Reviewed an implementation-plan issue and identified concurrency concerns.
- Recommended transaction-based coordination for prediction cutoff handling.
- Emphasised race-condition prevention, preservation of ball sequence information, and concurrency testing.

**Outcome:** Improved the implementation approach for reliable prediction locking and scoring.

#### 25 December 2026 – Continued Project Development

Development continued as part of the project's phased implementation process.

The available development record does not contain sufficiently detailed, date-specific information to attribute particular coding tasks, AI prompts, or test results to this date. No specific completion claims are made for this entry.

#### 26 December 2026 – Integration Review, Scoring Improvements and Deployment Preparation

**GitHub Copilot**
- Continued to be used as the AI-assisted development tool within the project workflow.

**ChatGPT**
- Reviewed the consolidated project source archive.
- Examined the implementation against the competition requirements.
- Identified issues involving live ball history, frontend reconciliation, commentary processing, simulator behaviour, and testing coverage.
- Helped prepare implementation and regression-testing instructions.
- Prepared the M2 scoring improvements covering wides, no-balls, byes, leg-byes, legal deliveries, overs, and run-rate calculations.
- Reviewed deployment requirements and the suitability of a single Render web service for the frontend, backend, and WebSocket functionality.

**Claude**
- Reviewed the code against the brief and gave deployment guidance.
- Wrote static serving, commentary reuse, player statistics, history retention, per-user rate limits, the practice match, leaderboard refresh and prediction form changes.
- Fixed reused commentary naming wrong overs and balls.
- Drafted the README and ARCHITECTURE.md, and helped with live-link testing.

**Outcome:** Completed a consolidated review, applied the M2 scoring patch locally, and identified remaining verification and deployment work.

#### 26 December 2026 – Next-over rule, innings summary and voice Ask

**Claude**
- Restricted predictions to the next over, with tests.
- Wrote the innings summary and voice input for Ask. These two have not been tested yet.

### 3. AI Integration Within the Application

#### Google Gemini API

Gemini is used as an application-level AI service for:

1. **AI Match Commentary:** Generates short commentary based on cricket match events.
2. **Ask Match:** Allows users to ask questions about match information.
3. **Chat Moderation:** Assists in evaluating chat messages before they are accepted.
4. **Innings Summary:** Words a short recap from facts computed in code.

The application uses asynchronous processing and fallback handling for AI-dependent operations where implemented.

### 4. Human Oversight and Validation

AI-generated code, suggestions, and responses were treated as assistance rather than automatically trusted results.

The developer was responsible for:

- Reviewing generated code and proposed changes.
- Making implementation and architecture decisions.
- Integrating the changes into the project.
- Maintaining Git history and project documentation.
- Verifying application behaviour and test results.
- Protecting credentials, API keys, and database information.

### 5. Limitations and Responsible AI Usage

- AI-generated code can contain bugs and requires review.
- Gemini responses may be delayed, unavailable, or inaccurate.
- Match-related answers should be grounded in stored match information.
- AI moderation may produce incorrect classifications.
- API quotas and availability can affect AI-powered features.
- Credentials and sensitive configuration must never be exposed in source code or public logs.

### 6. Summary

The project used GitHub Copilot, ChatGPT and Claude as development assistants, while Google Gemini API provides selected AI-powered features within the application.

These tools supported planning, coding, debugging, reviewing, and AI feature integration. Final implementation decisions, responsibility for correctness, and project verification remained with the developer.

## Secrets

Real values belong only in the ignored `server/.env` file and the host's environment settings.

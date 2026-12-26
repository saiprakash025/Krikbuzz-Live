# Frontend — KRiKBUZZ LIVE

## Phase 8 implementation

The Phase 8 client is a mobile-first React application built with Vite, JSX, Tailwind CSS, React Router, Axios, and Lucide React. It uses the existing backend endpoints and WebSocket protocols; it does not add frontend dependencies or invent match APIs.

### Visual and accessibility approach

- Deep pitch-green surfaces, lime actions, high-contrast text, restrained live/urgent colors, and match-first layouts.
- Responsive single-column mobile content with wider scoreboard, event, chat, and leaderboard layouts on larger screens.
- Semantic headings, forms, labels, fieldsets, accessible status/error announcements, keyboard-visible focus, disabled/loading states, and reduced-motion support.
- Shared loading, empty, error, form-field, page-heading, and authentication-prompt components.

### Routes and page components

| Route | Page / components | Purpose |
| --- | --- | --- |
| `/` and `/matches` | `MatchListPage`, `MatchCard` | Load and browse the API's match list; show match status, loading, empty, error, and retry states. |
| `/login` and `/signup` | `AuthPage` | Validate credentials and call the existing authentication endpoints. |
| `/matches/:id` | `MatchDetailPage`, `PredictionPanel`, `LeaderboardPreview`, `ChatPanel`, `AskPanel` | Assemble match status from the match-list DTO, derive scoreboard and latest innings/over context from ball events, and show match features. |
| `/matches/:id/leaderboard` | `LeaderboardPage` | Display the backend's full leaderboard without recalculating scores. |
| `/matches/:id/simulate` | `AdminSimulationPage` | Provide the event simulation UI only to a locally identified admin; backend authorization remains authoritative. |
| `*` | `NotFoundPage` | Provide recovery navigation for unknown routes. |

`AppLayout` provides shared navigation and logout. Route guards redirect unauthenticated users to sign-in and hide the simulation interface from users whose returned account role is not `admin`.

### API and realtime integrations

- Authentication: `POST /api/auth/signup` with `{ name, email, password }` and `POST /api/auth/login` with `{ email, password }`.
- Match list and ball history: `GET /api/matches` and `GET /api/matches/:id/balls?since=<seq>`.
- Predictions and standings: `POST /api/matches/:id/predictions` and `GET /api/matches/:id/leaderboard`.
- Chat: `GET /api/matches/:id/chat`, `POST /api/matches/:id/chat`, and receive-only `/ws/chat?matchId=<id>`.
- Match Q&A: `POST /api/matches/:id/ask`, displaying the returned `{ answer }`.
- Admin simulation: `POST /api/matches/:id/simulate`, displaying the returned event count and sequence range or the backend's verified/unknown failure progress.
- `client/src/api/client.js` centralizes Axios configuration, optional `VITE_API_BASE_URL` (defaults to `/api`), protected-request Bearer headers, API error helpers, and WebSocket URL construction. Vite proxies `/api` and `/ws` to the local backend at port 3000 during development.

There is no match-detail endpoint. Match detail is assembled from the actual match-list DTO and persisted ball events. The match list currently provides only `id`, `name`, `status`, `createdAt`, and `updatedAt`.

### Session handling

- The JWT is stored in `localStorage` only after successful signup/login. Public user data is stored separately from the token.
- The Axios request interceptor adds `Authorization: Bearer <token>` only to protected API calls.
- A locally expired token is cleared at startup; a `401` from a protected request clears the local session. Logout clears only browser storage.
- No refresh-token flow or server-side logout/revocation is implemented because no such endpoint exists. Client-side role checks are only a UX measure.
- Passwords and JWTs are never rendered or logged by the client.

### Live scoreboard and chat behavior

- The ball feed loads history first, then opens `/ws?matchId=<id>&since=<last-processed-seq>`.
- Events are processed in sequence order. Duplicate or stale sequences are ignored; a sequence gap is recovered with ball history before the stream advances.
- Disconnections reconnect with bounded exponential delay from one to thirty seconds. Reconnect resumes from the last processed sequence; sockets and timers are cleaned up when the match page unmounts.
- Runs and wicket totals are derived from recorded events. The UI labels event counts and event-reported innings/over/ball context; it does not calculate official overs or run rate because `BallEvent` has no legal-delivery indicator.
- Chat loads the latest history page, supports older-page cursors, reconnects to its receive-only WebSocket, refreshes history after connection, and deduplicates POST/WS/history copies by message ID. Authors and timestamps come from server DTOs.

### Prediction and simulation behavior

- Prediction choices are exactly `0-5`, `6-10`, and `11+`. The latest recorded event is shown as context, while the user explicitly enters the target innings and over; the UI never guesses the next over. Backend duplicate and already-started-over errors are surfaced.
- Simulation accepts 1–30 ordered events and sends exactly `innings`, `over`, `ball`, `runs`, and `wicket` per event. The client validates values, requires confirmation, blocks duplicate submission, never retries, and explains that partial commits may already be visible.

## Phase 9 integration review

The frontend services, auth handling, page/hook behavior, and WebSocket URLs were compared with the existing Express routes, validators, DTOs, and handlers. No demonstrable API or WebSocket contract mismatch was found, so no application code change was necessary. This was a source-level compatibility review; it does not establish that live API workflows succeeded.

The Phase 9 client build passed, `node --check` passed for client and server JavaScript modules, and the Vite root returned HTTP 200 at `127.0.0.1:5173`. The configured `/api` and `/ws` proxies both target port 3000, with WebSocket forwarding enabled. No backend was available there: the proxied `GET /api/health` returned HTTP 500 because the upstream connection was refused, and the `/ws` proxy could not be runtime-verified.

The backend was not started because its normal startup initializes Mongoose models and may create or reconcile indexes on the configured Atlas database. No persistent records were written. Runtime API/WebSocket workflows and write-based manual checks remain deferred until a disposable local test database is confirmed and the specific operations are approved. Jest and database-dependent tests remain Phase 10 work.

## Known limitations and deferred work

- No backend match-detail endpoint or team DTO exists; no unsupported teams, fixtures, or score fields are fabricated.
- Official overs and run rate are not calculated because legal deliveries cannot be distinguished from wides/no-balls in the current event schema.
- Chat live fan-out is process-local on the backend; chat history is used for recovery after reconnect.
- Profile/history features and AI commentary are not implemented; the project currently has no corresponding API contracts, and commentary remains deferred.
- Phase 9 end-to-end integration and Phase 10 test/deployment work remain separate phases.
- No frontend test runner is configured. Phase 8 adds no test dependencies and does not run Jest or database-dependent test suites. Verification results are recorded in `PROJECT_CHECKLIST.md`.
- The current frontend production build passed. Browser-based runtime workflows, including signup/login, live WebSockets, chat, Q&A, predictions, leaderboard, and admin simulation, remain not verified through an actual browser session.

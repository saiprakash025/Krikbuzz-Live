# Frontend Plan — KRiKBUZZ LIVE

## Experience and shared foundations

Build a mobile-first cricket product, not a generic admin template. Use clear score hierarchy, strong cricket-green identity, match-centered cards, responsive navigation and accessible controls. The Phase 1 client is only a starter shell; the page plans below are not claims of implemented functionality.

### Proposed visual system

- **Colors:** Deep pitch green (`#0c251d`) for primary surfaces, a brighter green for secondary surfaces, lime (`#c5f36b`) for primary actions, off-white/light neutral for content backgrounds, and high-contrast ink text. Use restrained red for live/urgent and amber for upcoming states. Confirm text contrast when applying tokens.
- **Typography:** System sans-serif stack for dependable rendering; bold, tabular-looking numerals for scores.
- **Spacing/radius:** Consistent 4/8-based spacing scale; medium card corners and clear separation between sections.
- **Buttons and inputs:** Primary/secondary/destructive distinction, readable labels, visible keyboard focus, disabled/loading states, and touch-friendly targets.
- **Cards and navigation:** Match information leads each card. Mobile navigation stays compact; desktop has room for a wider match overview without obscuring scores.
- **Scoreboard/status:** Make runs, wickets, overs, teams and status easy to scan. Never communicate live/upcoming/completed using color alone.
- **Icons and accessibility:** Use Lucide React consistently; pair meaningful icons with text, use semantic headings/forms, and provide keyboard support, visible focus, useful errors and accessible update announcements.
- **States:** Shared loading, empty and error patterns; errors should be clear and actionable, not disguised as successful data.

### Shared components, layouts and state

- Reusable components: match card, score summary, scoreboard, status badge, ball event row, prediction choice, leaderboard row, labeled form field, loading indicator, empty/error state and page heading.
- Layouts: public app shell, compact authentication shell, protected application layout, and admin layout.
- Routes: React Router; add authentication/admin guards only as the relevant API and identity behavior are implemented. Enforce all permissions on the server as well.
- State: Keep temporary form/filter state local. A small context may later hold current user/session and selected match; avoid large state libraries until complexity warrants them.
- API organization: Axios client plus focused feature service modules. Do not invent responses or substitute success-looking mock data for failed requests.
- Responsive behavior: Start with a single-column mobile layout, then use wider tablet/desktop grids and panels at suitable breakpoints.

## Page-by-page requirements

For each page, this plan covers purpose, components, information, interaction, future APIs, loading, empty, error, mobile and desktop presentation.

### 1. Landing / Home

- **Purpose:** Introduce the product and lead fans to match coverage.
- **Components:** Global navigation, introduction/hero, featured match cards, upcoming-match section, login/signup links.
- **Information:** Product introduction; featured live and upcoming matches.
- **Interactions:** Navigate to match/listing; choose login or signup.
- **Future API:** `GET /api/matches`; fields and featured-selection rules TBD.
- **Loading:** Match sections show a meaningful loading treatment.
- **Empty:** Explain when there are no live/upcoming matches.
- **Error:** Show listing failure with retry; do not display fabricated match data.
- **Mobile:** Stacked content and compact navigation/cards.
- **Desktop:** Wider hero and multi-column match cards.

### 2. Signup

- **Purpose:** Create a fan account.
- **Components:** Name, email, password and confirm-password fields; validation and feedback.
- **Information:** Field guidance and submission status.
- **Interactions:** Validate confirmation, submit `email`, `password`, `name` to `POST /api/auth/signup`.
- **Future API:** `POST /api/auth/signup`; return has `token` and `user`. Never display/log JWT.
- **Loading:** Disable duplicate submission and indicate progress.
- **Empty:** Initially empty form.
- **Error:** Accessible field-level and server/network feedback.
- **Mobile:** Full-width, single-column, touch-sized fields.
- **Desktop:** Centered form with readable bounded width.

### 3. Login

- **Purpose:** Authenticate an existing user.
- **Components:** Email/password form and status feedback.
- **Information:** Field labels and sign-in state.
- **Interactions:** Submit `email`, `password` to `POST /api/auth/login`.
- **Future API:** `POST /api/auth/login`; handle the JWT securely and never render/log it.
- **Loading:** Prevent duplicate submission and communicate progress.
- **Empty:** Initially empty form.
- **Error:** Validation, authentication and network failure messages.
- **Mobile:** Single-column form.
- **Desktop:** Centered, bounded-width form.

### 4. Match Listing

- **Purpose:** Browse live, upcoming and completed fixtures.
- **Components:** Category headings/tabs, match cards and match status.
- **Information:** Match status and available match data from the service.
- **Interactions:** Select category and open a match; server filtering is not assumed.
- **Future API:** `GET /api/matches`; response/filter schema TBD.
- **Loading:** Loading state for match data.
- **Empty:** Clear empty state per category.
- **Error:** Visible retry/error state.
- **Mobile:** Stacked cards and compact category controls.
- **Desktop:** Categorized grid/list with wider cards.

### 5. Match Centre

- **Purpose:** Show the selected match’s central scoreboard.
- **Components:** Scoreboard, team information, status, match navigation.
- **Information:** Current score, wickets, overs and match status.
- **Interactions:** Navigate between match-related views and follow the match.
- **Future API:** No match-detail endpoint is supplied; confirm source/shape. Match list and ball feed may not be assumed to provide every field.
- **Loading:** Wait for confirmed score source.
- **Empty:** Explain unavailable match/score data.
- **Error:** Clearly report missing/failing match data.
- **Mobile:** Stacked teams and compact score panel.
- **Desktop:** Balanced side-by-side team/score layout.

### 6. Ball-by-Ball Timeline

- **Purpose:** Follow the over and individual deliveries.
- **Components:** Chronological ball events, over grouping and sequence.
- **Information:** Runs, wickets, extras, over and `seq` as available.
- **Interactions:** Load history, receive live updates and resume after reconnect.
- **Future API:** `GET /api/matches/:id/balls?since=<seq>` and `/ws?matchId=<id>&since=<seq>`.
- **Loading:** Distinguish initial history load from live connection/reconnect.
- **Empty:** Explain when no ball events are available yet.
- **Error:** Show history/connection failure and reconnect status.
- **Mobile:** Compact, readable event rows.
- **Desktop:** Expanded timeline/over grouping.

### 7. Prediction Centre

- **Purpose:** Submit the over-run bucket prediction.
- **Components:** Current innings/over context, three selectable options, status and feedback.
- **Information:** Exact choices: `0-5`, `6-10`, `11+`.
- **Interactions:** Submit `innings`, `over`, `bucket` to `POST /api/matches/:id/predictions`.
- **Future API:** Prediction endpoint; context source, eligibility and response TBD.
- **Loading:** Load confirmed match context.
- **Empty:** Explain if no prediction can currently be made.
- **Error:** Report validation/network/submission feedback without implying success.
- **Mobile:** Large stacked selectable choices.
- **Desktop:** Compact horizontal cards/choices.

### 8. Leaderboard

- **Purpose:** Show match-based prediction rankings.
- **Components:** Ranking list/table and current-user position highlight if supplied.
- **Information:** Rank, user names, points and correct predictions.
- **Interactions:** Browse standings.
- **Future API:** `GET /api/matches/:id/leaderboard`; field/pagination schema TBD.
- **Loading:** Loading rows.
- **Empty:** Helpful no-rankings state.
- **Error:** Visible load failure/retry.
- **Mobile:** Rank-first compact rows.
- **Desktop:** Expanded columns/table.

### 9. Fan Chat

- **Purpose:** Participate in persistent match-based conversation.
- **Components:** Message history, composer, moderation feedback.
- **Information:** Messages and delivery/moderation status only when the API supplies them.
- **Interactions:** Submit `{ "text": "..." }` to `POST /api/matches/:id/chat`.
- **Future API:** Chat POST is specified; history retrieval and realtime chat transport are absent and need confirmation.
- **Loading:** History loading depends on a future history API; show pending state for a send.
- **Empty:** Conversation empty state after a history API is defined.
- **Error:** Send/history/moderation failure states based on the agreed response.
- **Mobile:** Scrollable conversation with composer kept accessible.
- **Desktop:** Bounded conversation panel.

### 10. AI Match Assistant

- **Purpose:** Answer a fan's questions about the selected match.
- **Components:** Conversation, question composer and response/loading indicators.
- **Information:** User question and API-provided answer.
- **Interactions:** Submit `{ "question": "..." }` to `POST /api/matches/:id/ask`.
- **Future API:** Assistant POST; error/rate-limit contract TBD.
- **Loading:** Indicate answer generation.
- **Empty:** Prompt the user to ask a match question.
- **Error:** Explain failure and permit retry without exposing provider details/secrets.
- **Mobile:** Conversation-first full-width view.
- **Desktop:** Bounded chat panel with comfortable reading width.

### 11. AI Commentary

- **Purpose:** Present AI-generated commentary in match context.
- **Components:** Commentary timeline and event context.
- **Information:** Commentary text and relevant match event, if provided.
- **Interactions:** Read the timeline; generation/refresh controls need a decision.
- **Future API:** No commentary endpoint/protocol is defined. Confirm data source before wiring.
- **Loading:** Show loading only after a source is approved.
- **Empty:** Explain when commentary is not available.
- **Error:** Safe, actionable loading failure.
- **Mobile:** Compact chronological stream.
- **Desktop:** Timeline with optional context panel.

### 12. User Profile

- **Purpose:** Show the account and prediction progress.
- **Components:** User summary, points and prediction history.
- **Information:** User information, history, points and account information.
- **Interactions:** View account/history; edit/logout behavior is not specified.
- **Future API:** Signup/login return `user`, but profile/history endpoints are not supplied.
- **Loading:** Profile and history loading once an API exists.
- **Empty:** Signed-out or no-history state as applicable.
- **Error:** Authorization/data retrieval failure.
- **Mobile:** Stacked profile and history.
- **Desktop:** Summary beside history.

### 13. Admin Dashboard

- **Purpose:** Provide administrator-only match management and simulation controls.
- **Components:** Match management information, simulation controls/status.
- **Information:** Only fields supported by an agreed API.
- **Interactions:** Admin-authorized call to `POST /api/matches/:id/simulate`; body/response TBD.
- **Future API:** `GET /api/matches` and simulation POST. Server enforces admin role.
- **Loading:** Authorization and match-list loading.
- **Empty:** No manageable matches.
- **Error:** Forbidden/access, load and simulation errors.
- **Mobile:** Stacked essential controls.
- **Desktop:** Management overview and control panels.

### 14. 404 Not Found

- **Purpose:** Help users recover from an unknown URL.
- **Components:** Not-found message and navigation actions.
- **Information:** Clear route-not-found status.
- **Interactions:** Navigate home or to match listing.
- **Future API:** None.
- **Loading:** None.
- **Empty:** Not applicable.
- **Error:** Not applicable; this page is the fallback.
- **Mobile:** Centered compact message and action.
- **Desktop:** Centered content with generous whitespace.

## Contract dependencies and open questions

Do not build page assumptions into API code. See [API_CONTRACT.md](./API_CONTRACT.md) for all TBD details. In particular, match details, chat history/realtime delivery, AI commentary, user profile/history and many response shapes need an approved data contract before implementation.

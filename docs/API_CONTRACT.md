# Mandatory Competition API Contract

This document records the supplied competition contract for `krickbuzz-live`. Preserve every explicit method, path, request field, response shape, WebSocket path/rule, and prediction bucket. A blank marked **TBD** means the specification does not define it; it must not be invented and presented as competition-mandated.

## Classification

- **Mandatory:** Explicitly present in the supplied competition specification.
- **Project implementation decision:** Needed to implement safely, but not specified by the competition.
- **TBD:** Needs confirmation before implementation; no requirement is inferred.

## Match identifiers (project implementation)

Wherever this document shows `:id` or `matchId` for a match, including `/ws`, `/ws/commentary` and `/ws/chat`, the server accepts either a 24-character hexadecimal MongoDB ObjectId or the exact, case-sensitive string `demo`. Other values, including `DEMO`, return HTTP 400. ObjectId hex digits are accepted in either case. A well-formed identifier with no matching match returns HTTP 404.

`demo` is the public ID of one server-created match; MongoDB relationships still use its ObjectId. Match listing, ball, chat, prediction and simulation payloads report it as `demo`, even if the request used its ObjectId. Other matches are reported by their ObjectId.

## Demo match and commentary requirements

The project requirements for these features are a public match `demo` that stays live with at least one ball every three seconds, and AI commentary for each ball. Frame formats, response fields, replay rules and fallback behavior below are project implementation decisions.

- **Implemented:** in normal mode a simulator targets one synthetic ball every 2.5 seconds, and each ball is queued for Gemini commentary with a deterministic fallback.
- **Limits:** the cadence is not guaranteed while MongoDB is slow or unavailable. A ball can receive fallback text instead of AI commentary, and a crash or failed write can leave it with none. Startup repairs only the latest 50 demo balls.
- **Not verified:** these features have not been run against MongoDB, the live Gemini API or a browser.

## Endpoint inventory

### 1. Health check — mandatory

- **Method/path:** `GET /api/health`
- **Request:** None specified.
- **Response (exact):**

  ```json
  {
    "status": "ok"
  }
  ```

- **Authentication:** Not specified. The Phase 1 health endpoint is public as an implementation choice.
- **Validation/errors:** No error contract specified.
- **Phase 1:** Implemented as the only API route.

### 2. Signup — mandatory

- **Method/path:** `POST /api/auth/signup`
- **Request body fields (exact names):** `email`, `password`, `name`.
- **Expected response structure:**

  ```json
  {
    "token": "...",
    "user": {}
  }
  ```

- **Authentication:** Signup is an authentication entry point. User confirmation: return a JWT in `token`.
- **Security requirements:** Hash passwords with bcrypt. Do not include password or password hash in `user`, logs, or other output.
- **TBD:** User object fields, validation limits, duplicate-account behavior, status codes, and error response body.

### 3. Login — mandatory

- **Method/path:** `POST /api/auth/login`
- **Request body fields (exact names):** `email`, `password`.
- **Expected response structure:**

  ```json
  {
    "token": "...",
    "user": {}
  }
  ```

- **Authentication:** Login returns a JWT in `token`. The user confirmed the Authorization header convention for protected requests:

  ```http
  Authorization: Bearer <token>
  ```

- **Security requirements:** Validate JWT signature and expiry on protected routes. Never log or display the token; never place it in a URL or share it with third parties. The JWT signing secret is server-only.
- **TBD:** Token expiry duration, claims, algorithm/key policy, storage, logout/revocation and refresh strategy. No refresh endpoint is specified.

### 4. Match listing — mandatory

- **Method/path:** `GET /api/matches`
- **Request:** No query parameters specified.
- **Response:** Shape unspecified by the competition. The current project implementation returns:

  ```json
  {
    "matches": [
      {
        "id": "...",
        "name": "...",
        "status": "...",
        "createdAt": "...",
        "updatedAt": "..."
      }
    ]
  }
  ```

- **Authentication:** TBD by the competition. Project implementation decision: public read access.
- **Demo match:** It is listed with `"id": "demo"`.
- **Project implementation decisions:** Empty results use `{ "matches": [] }`. Matches are returned in stable ID order without pagination or filtering.
- **TBD:** Competition-defined match fields, status values, filters, pagination, and error shape.

### 5. Ball history — mandatory

- **Method/path:** `GET /api/matches/:id/balls?since=<seq>`
- **Request:** Match `id` path parameter and `since` query value.
- **Expected response:**

  ```json
  {
    "balls": [
      {
        "id": "...",
        "matchId": "...",
        "seq": 1,
        "data": {
          "innings": 1,
          "over": 1,
          "ball": 1,
          "runs": 0,
          "extraType": "none",
          "extraRuns": 0,
          "wicket": false
        },
        "createdAt": "..."
      }
    ],
    "hasMore": false,
    "nextSince": 1
  }
  ```

- **Optional `commentary` field (project addition):** A ball with a stored commentary record also has:

  ```json
  "commentary": {
    "text": "...",
    "source": "ai",
    "createdAt": "..."
  }
  ```

  `source` is `"ai"` or `"fallback"`. Without a record the field is omitted; it is never `null`. `createdAt` is the commentary record's creation time.
- **Paging (project addition):** `GET /api/matches/:id/balls?since=<seq>&limit=<n>`, where `limit` is an integer from 1 to 1000. An omitted `limit` means 100. The response holds at most `limit` balls with `seq` greater than `since`, ascending, plus `hasMore` and `nextSince`. While `hasMore` is `true`, request again with `since=nextSince`. `nextSince` is the last returned `seq`, or the requested `since` when no ball is returned. An invalid or repeated `limit` returns HTTP 400.
- **Required behavior:** Return every ball whose sequence number is greater than the supplied `since` value.
- **Compatibility change (Stage 8):** This implementation meets that requirement across pages, not in one response. Earlier versions returned every ball when `limit` was omitted; they now return the first 100. A caller that ignores `hasMore` misses the newer balls. This departs from a literal single-response reading of the requirement.
- **Authentication:** TBD by the competition. Project implementation decision: public read access.
- **Project implementation decisions:** An omitted `since` defaults to `0`. A supplied cursor must be a non-negative safe integer; malformed, negative, decimal, repeated, or unsafe values return HTTP 400. Invalid match IDs return HTTP 400, and a valid but missing match returns HTTP 404. Empty history uses `{ "balls": [], "hasMore": false, "nextSince": <since> }`.
- **Project implementation ball data schema:** `data` is a required object with positive integer `innings`, `over` (numbered from 1), and `ball`; non-negative integer `runs` (total team runs for the delivery, including extras); `extraType` (`none`, `wide`, `no-ball`, `bye`, or `leg-bye`); `extraRuns` (the subset of `runs` not credited to the batter); and boolean `wicket`. `extraType` and `extraRuns` default to `none` and `0` for older clients. `extraRuns` cannot exceed `runs`; non-`none` extra types require at least one extra run. Wides and no-balls are illegal deliveries and do not increment legal-ball count; byes and leg-byes are legal deliveries. Overs use completed legal balls (`legalBalls / 6`); run rate is `totalRuns * 6 / legalBalls` (zero before a legal ball). Sequences are allocated per match starting at `1`, and returned records are sorted by `seq`.
- **TBD:** Competition-defined ball fields beyond `seq`, sequence origin, missing/invalid `since` behavior, and error responses. The response fields, omitted-cursor behavior, and `data` schema above are project decisions, not competition requirements.

### 6. Ball WebSocket — mandatory

- **Connection path:** `/ws?matchId=<id>&since=<seq>`
- **Protocol:** Standard WebSocket (`ws`); do not use Socket.IO.
- **Required behavior:**
  - Every ball event is a JSON message.
  - Ball messages have type `"ball"`.
  - Every ball has an increasing integer `"seq"`.
  - Support reconnecting clients and replay missed events.
  - Prevent events from being lost during replay-to-live subscription.
  - Preserve sequence ordering.
- **Project protocol choice (not an additional competition requirement):** Each event uses this envelope. `ball` is the existing Phase 3 BallEvent DTO, and the top-level `seq` must equal `ball.seq`.

  ```json
  {
    "type": "ball",
    "seq": 1,
    "ball": {
      "id": "...",
      "matchId": "...",
      "seq": 1,
      "data": {
        "innings": 1,
        "over": 1,
        "ball": 1,
        "runs": 0,
        "wicket": false
      },
      "createdAt": "..."
    }
  }
  ```

- **Project implementation choices (not competition requirements):**
  - Connections are public and do not require a JWT, consistent with public match listing and ball-history reads.
  - An omitted `since` defaults to `0`. Only non-negative safe integers are accepted. Negative, decimal, malformed, repeated, and unsafe values, invalid match IDs, and malformed query parameters are rejected with HTTP 400 before upgrade. Valid but nonexistent matches are rejected with HTTP 404. Errors use the server's safe `{ "error": { "code": "...", "message": "..." } }` response shape.
  - Replay returns events strictly greater than `since`, in contiguous ascending sequence order. The server subscribes before loading history, buffers concurrent notifications, deduplicates overlapping records, and reconciles a sequence gap from MongoDB before sending later events. If a gap cannot be resolved or safe delivery fails after upgrade, the connection closes with a generic failure; reconnecting from the last received sequence recovers from stored history.
  - Live notification fan-out is process-local. Cross-process and multi-instance distribution require a future shared fan-out mechanism and are not implemented.
- **Ball DTO on `/ws`:** Live, replayed and gap-recovery frames all have the `ball` fields shown above (`id`, `matchId`, `seq`, `data`, `createdAt`) and never `commentary`. Ball-history REST responses still include the optional `commentary` field described in section 5.
- **Replay paging:** `/ws` reads stored history in pages of up to 1000 balls and sends every one in order. Live balls waiting behind a slow replay are buffered up to the same number; any beyond it are read from history afterwards.
- `/ws` sends only `"ball"` messages. Commentary uses `/ws/commentary` and chat uses `/ws/chat`, both described below.

#### Project commentary WebSocket (not competition-mandated)

- **Connection path:** `/ws/commentary?matchId=<id>&since=<seq>`
- Public and receive-only. Parameter rules and handshake errors (HTTP 400, 404, 500, 503) are the same as for `/ws`; `since` is optional and defaults to `0`.
- Sends only `"commentary"` messages:

```json
{
  "type": "commentary",
  "matchId": "demo",
  "seq": 1,
  "commentary": {
    "text": "...",
    "source": "ai",
    "createdAt": "..."
  }
}
```

- `seq` identifies the ball within the match. `matchId` is the public ID.
- A live frame is sent after a new record is stored, to connections open at that moment.
- **Ordering:** Commentary frames have no ordering guarantee. They can arrive out of `seq` order, before or after the matching ball frame on `/ws`, and live frames can arrive before the replay.
- **Replay:** On connection the server takes the latest 50 commentary records for the match (highest `seq`) and sends those with `seq` greater than `since`, in ascending order. There is no gap recovery. If the replay query or send preparation fails, the connection closes with code 1011 so the client can reconnect.
- **`since` is a replay filter only:** it does not filter live frames. Commentary for an older ball can be saved after commentary for a newer one, so a client that must not miss records should omit `since` and deduplicate.
- **Duplicates:** The same record can arrive in a live commentary frame, the commentary replay and ball history. Clients should match by `seq` and keep the first.
- **Older records:** Commentary outside the latest 50 is available only through ball history, using a `since` below the wanted `seq`.

#### Project chat WebSocket (not competition-mandated)

- **Connection path:** `/ws/chat?matchId=<id>`
- **Access:** Public, receive-only. Client frames are rejected; messages are sent only after authentication and server-side moderation through the chat API.
- **Frame shape:**

  ```json
  {
    "type": "chat",
    "message": {
      "id": "...",
      "matchId": "...",
      "user": { "id": "...", "name": "..." },
      "text": "Great shot!",
      "createdAt": "..."
    }
  }
  ```

- This endpoint uses a separate match-keyed, process-local fan-out. It does not carry ball events or commentary, alter the `/ws` message envelopes, or provide durable replay. Public cursor-paginated chat history is the recovery source.

### 7. Predictions — mandatory

- **Method/path:** `POST /api/matches/:id/predictions`
- **Request body:**

  ```json
  {
    "innings": 1,
    "over": 5,
    "bucket": "6-10"
  }
  ```

- **Allowed `bucket` values (exact):** `"0-5"`, `"6-10"`, `"11+"`.
- **Project implementation decisions:**
  - Require a valid JWT using `Authorization: Bearer <token>`; both fan and admin users may submit.
  - Require positive safe-integer `innings` and `over`; do not impose cricket-format-specific upper bounds. Reject unknown body fields and buckets outside the exact allowlist.
  - Permit one immutable prediction per user, match, innings, and over. Reject a duplicate with HTTP 409.
  - Reject a prediction if any ball event already exists for that match, innings, and over (HTTP 409).
  - Return HTTP 201 with this shape:

    ```json
    {
      "prediction": {
        "id": "...",
        "matchId": "...",
        "innings": 1,
        "over": 5,
        "bucket": "6-10",
        "createdAt": "..."
      }
    }
    ```

  - Validation errors use HTTP 400; invalid/missing authentication uses HTTP 401; a valid but missing match uses HTTP 404. Errors use the application's safe `{ "error": { "code": "...", "message": "..." } }` envelope. These are project decisions, not competition requirements.
  - The cutoff check, prediction insert, and a hidden Match coordination counter update occur in a MongoDB transaction. Ball appends update that same counter in their existing transaction, serializing a simultaneous submission and append without changing ball sequence values.
- **TBD:** The competition does not specify numeric ranges, eligibility, duplicate policy, success response, authentication, or error behavior; the choices above are project decisions.

### 8. Leaderboard — mandatory

- **Method/path:** `GET /api/matches/:id/leaderboard`
- **Request:** Match `id` path parameter.
- **Project implementation decisions:** Public read. HTTP 200 returns the full match leaderboard without pagination:

  ```json
  {
    "leaderboard": [
      {
        "rank": 1,
        "user": { "id": "...", "name": "..." },
        "points": 10,
        "correctPredictions": 1,
        "totalPredictions": 1
      }
    ]
  }
  ```

  `points` and both prediction counts include finalized predictions only. A user appears only after at least one prediction is finalized; users with only pending predictions are excluded. Sort by points descending; equal points share rank using standard competition ranking (`1, 1, 3`). User ID orders tied rows deterministically but does not break rank ties.
- **Scoring/finalization project decisions:** Sum `BallEvent.data.runs` for the target innings and over. An exact bucket match scores 10 points, an adjacent bucket 3, and anything else 0. Bucket order is `0-5`, `6-10`, `11+`, so `0-5` and `11+` are not adjacent. `correctPredictions` counts exact matches only. Points are calculated from stored events on each leaderboard read and are not saved, so repeated reads cannot award them twice. A later-sequenced event in a higher over of the same innings finalizes the target over. A later-sequenced event in a higher innings finalizes the previous innings' last observed over. Do not assume six deliveries complete an over. The Match model has no authoritative match-completion field or documented status values, so an unfinished final match over remains pending and is excluded from the leaderboard.
- **Errors:** Invalid match IDs use HTTP 400; a valid but missing match uses HTTP 404. Errors use the application's safe error envelope. These details are project decisions, not competition requirements.
- **TBD:** The competition does not specify response fields, ordering, tie-breaking, pagination, or access rules; the choices above are project decisions.

### 9. Match chat — mandatory

- **Method/path:** `POST /api/matches/:id/chat`
- **Request body:**

  ```json
  {
    "text": "Great shot!"
  }
  ```

- **Competition TBD:** Success response/authentication, message ID/time/author response fields, message history endpoint, real-time chat protocol, persistence guarantees, moderation feedback/error response, rate limits, and access rules.
- **Project implementation decisions:** Require a JWT for sending. Trim and accept only 1–500 characters; reject unknown fields. Run Gemini moderation before persistence or publication and fail closed if moderation is unavailable. Rejected content returns HTTP 422 with a generic error and is not echoed. Rate-limit sends to 5 per IP per 10-second window; a further send returns HTTP 429 with code `RATE_LIMITED`. The window starts at the first counted send. Only authenticated requests with a valid ID and body are counted, including ones moderation later rejects. Accepted messages are stored in MongoDB and return HTTP 201:

  ```json
  {
    "message": {
      "id": "...",
      "matchId": "...",
      "user": { "id": "...", "name": "..." },
      "text": "Great shot!",
      "createdAt": "..."
    }
  }
  ```

- **Additional project history endpoint (not competition-mandated):** Public `GET /api/matches/:id/chat?before=<messageId>&limit=50` returns `{ "messages": [...], "nextCursor": null }`. Limits are 1–50; pages are chronologically ordered and use the oldest returned message ID as the next cursor when older history exists.
- The history and WebSocket DTOs expose only public user ID/name; user ID and display name are derived from the authenticated account, never accepted from the request.

### 10. AI match assistant — mandatory

- **Method/path:** `POST /api/matches/:id/ask`
- **Request body:**

  ```json
  {
    "question": "What is the current run rate?"
  }
  ```

- **Expected response:**

  ```json
  {
    "answer": "..."
  }
  ```

- **Competition TBD:** Authentication, validation limits, error body/status, rate limits, and model constraints.
- **Project implementation decisions:** Require a JWT, accept a non-empty question of at most 1,000 characters, and rate-limit to 5 requests per IP per minute. Gemini context includes the match name/status, per-innings `totalRuns`, `recordedDeliveries`, `legalBalls`, `overs`, and `runRate`, the latest 12 public ball events, and the submitted question. Legal balls exclude wides and no-balls; byes and leg-byes count as legal balls. The assistant must use the supplied computed statistics and say when requested data is unavailable. Return the required `{ "answer": "..." }` shape exactly.
- Gemini is called only on the backend using the `GEMINI_API_KEY` environment variable in the `x-goog-api-key` header. Provider outage/rate limit returns a generic HTTP 503 error; timeout returns a generic HTTP 504 error. Credentials, provider diagnostics, user profile data, and chat history are not sent to Gemini or returned.

### 11. Match simulation — mandatory

- **Method/path:** `POST /api/matches/:id/simulate`
- **Request:** Match `id` path parameter and this project-selected body:

  ```json
  {
    "events": [
      {
        "innings": 1,
        "over": 1,
        "ball": 1,
        "runs": 4,
        "extraType": "none",
        "extraRuns": 0,
        "wicket": false
      }
    ]
  }
  ```

- **Validation:** `events` is a non-empty ordered array of at most 30 strict `BallEvent.data` objects. Each object contains `innings`, `over`, `ball`, `runs`, `extraType`, `extraRuns`, and `wicket`; `extraType` and `extraRuns` default to `none` and `0`. `runs` is total team runs including extras, and `extraRuns` is the portion not credited to the batter. The event limit is centralized in the server validator so it can be tuned.
- **Authorization:** Must be restricted to administrators.
- **Project response:** A successful synchronous request returns HTTP 201:

  ```json
  {
    "simulation": {
      "matchId": "...",
      "eventCount": 1,
      "firstSeq": 1,
      "lastSeq": 1
    }
  }
  ```

  The count and sequence range are verified from persisted BallEvents before returning success. The existing transactional ball append service assigns sequences and publishes events through the existing `/ws` hub.
- **Eligibility and concurrency (project decisions):** An initial simulation is allowed only when the match has no recorded BallEvents and no active simulation lock. It runs synchronously and appends in request order. A database-backed lock on the Match document coordinates simulation appends and ordinary ball appends through their existing Match-document transactions, including across server instances. A match's status string is not used as a lifecycle gate because its values have no defined semantics. Continuation is not supported.
- **Errors and partial progress (project decisions):** Invalid input returns HTTP 400; unauthenticated and non-admin requests return 401 and 403; a missing match returns 404; existing ball history or an active/ineligible match returns 409; a rate-limited request returns 429. If an append or progress verification fails, the server stops without retrying or replaying events and returns a safe 503 error. Its `error.progress` is either `{ "status": "verified", "eventCount": 1, "firstSeq": 1, "lastSeq": 1 }` based only on MongoDB records, or `{ "status": "unknown" }` if persistence cannot be verified. Previously committed events remain persisted and delivered.
- **Resource limits (project decisions):** At most 30 events per request and 5 requests per IP per minute. The existing 100 KB JSON body limit also applies.
- **Stale lock recovery:** Locks are never automatically expired or cleared. An operator must stop or disable all application instances, verify no prior simulation process can still write, inspect the exact Match lock and BallEvent sequence/counter consistency, then clear only that lock with the recovery action recorded. If the prior writer cannot be proven stopped or persisted state is inconsistent, leave the lock in place and escalate.
- **Demo match:** Once `demo` has any ball, simulating it returns HTTP 409 (`SIMULATION_NOT_ELIGIBLE`).
- **Cricket data limitation:** Simulation does not add fields or infer legal deliveries. BallEvent has no legal-delivery indicator, so official overs and run rate remain unreliable and are not calculated.
- **Security:** Enforce role authorization on the server, not only by hiding the client route.

## Cross-cutting authentication and validation

### Explicit requirements and confirmed interpretation

- Signup and login return a JWT in the required `token` field alongside `user`.
- User-confirmed protected request transport: `Authorization: Bearer <token>`.
- Validate JWT signature and expiry on protected routes.
- Hash passwords with bcrypt; never return password hashes.
- Implement role-based access for fan and admin users; simulation is admin-only.
- Preserve request field names and allowed prediction buckets exactly.

### Implementation decisions (not additional competition contract)

- Use request validation on server-side body, path, query, and WebSocket input.
- Reject malformed values rather than silently coercing them.
- Use conservative request-size limits, rate limits where needed, allowlisted CORS, security headers, and safe error handling.
- Never log Authorization headers, passwords, JWTs, signing keys, API keys, DB connection strings, or private information.

### Unspecified error behavior

The competition text does not define error status codes or a JSON error envelope for endpoints. Do not claim a particular error schema is mandatory. Phase 5 prediction and leaderboard errors use the documented application envelope as an implementation decision. Confirm any additional competition error contract before implementing other business endpoints.

## Undocumented frontend data needs

The 14-page frontend plan includes match detail/scoreboard, chat history and realtime delivery, AI commentary, and profile/prediction history. The project has added chat history and realtime APIs as implementation decisions; they are not competition requirements. AI commentary is implemented as described above. Match detail and profile/history still need a confirmed source/API; do not invent mandatory endpoints.

## Phase 1 history and current implementation

Phase 1 documented this contract and implemented only `GET /api/health`. Phases 2 and 3 added authentication, match listing, and ball-history behavior. Phase 4 adds the standard WebSocket ball stream and has been implemented and verified. Phase 5 predictions and the leaderboard are implemented. Phase 6 implements persistent chat, Gemini moderation and match Q&A, and a separate chat WebSocket. Phase 7 implements admin-only synchronous match simulation while preserving the existing ball append and WebSocket contracts. The demo match and AI commentary were added afterwards and are not yet verified.

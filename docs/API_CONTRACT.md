# Mandatory Competition API Contract

This document records the supplied competition contract for `krickbuzz-live`. Preserve every explicit method, path, request field, response shape, WebSocket path/rule, and prediction bucket. A blank marked **TBD** means the specification does not define it; it must not be invented and presented as competition-mandated.

## Classification

- **Mandatory:** Explicitly present in the supplied competition specification.
- **Project implementation decision:** Needed to implement safely, but not specified by the competition.
- **TBD:** Needs confirmation before implementation; no requirement is inferred.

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
          "wicket": false
        },
        "createdAt": "..."
      }
    ]
  }
  ```

- **Required behavior:** Return every ball whose sequence number is greater than the supplied `since` value.
- **Authentication:** TBD by the competition. Project implementation decision: public read access.
- **Project implementation decisions:** An omitted `since` defaults to `0`. A supplied cursor must be a non-negative safe integer; malformed, negative, decimal, repeated, or unsafe values return HTTP 400. Invalid match IDs return HTTP 400, and a valid but missing match returns HTTP 404. Empty history uses `{ "balls": [] }`.
- **Project implementation ball data schema:** `data` is a required object with positive integer `innings`, `over` (numbered from 1), and `ball`; non-negative integer `runs` (total runs for the delivery, including extras); and boolean `wicket`. Sequences are allocated per match starting at `1`, and returned records are sorted by `seq`.
- **TBD:** Competition-defined ball fields beyond `seq`, sequence origin, missing/invalid `since` behavior, and error responses. The response fields, omitted-cursor behavior, and `data` schema above are project decisions, not competition requirements.

### 6. Ball WebSocket — mandatory

- **Connection path:** `/ws?matchId=<id>&since=<seq>`
- **Protocol:** Standard WebSocket (`ws`); do not use Socket.IO.
- **Required behavior:**
  - Every ball event is a JSON message.
  - Message type is `"ball"`.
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
- Do not add application-level JSON message types beyond `"ball"` without an approved contract change.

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
- **Success response/authentication:** TBD.
- **TBD:** Numeric ranges for `innings` and `over`, eligibility window, duplicate/late submissions, errors.

### 8. Leaderboard — mandatory

- **Method/path:** `GET /api/matches/:id/leaderboard`
- **Request:** Match `id` path parameter.
- **Response/authentication:** TBD.
- **TBD:** Fields, ordering, tie-breaking, pagination, user-specific position, access rules.

### 9. Match chat — mandatory

- **Method/path:** `POST /api/matches/:id/chat`
- **Request body:**

  ```json
  {
    "text": "Great shot!"
  }
  ```

- **Success response/authentication:** TBD.
- **TBD:** Message ID/time/author response fields, message history endpoint, real-time chat protocol, persistence guarantees, moderation feedback/error response, rate limits, access rules.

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

- **Authentication:** TBD.
- **TBD:** Validation limits, error body/status, rate limits, model constraints.
- **Security:** Any Gemini key is server-only; never return it or log it.

### 11. Match simulation — mandatory

- **Method/path:** `POST /api/matches/:id/simulate`
- **Request:** Match `id` path parameter; request body is unspecified.
- **Authorization:** Must be restricted to administrators.
- **Response/errors:** TBD.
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

The competition text does not define error status codes or a JSON error envelope for endpoints. Do not claim a particular error schema is mandatory. Before business API implementation, confirm whether the competition has an additional error contract; otherwise document the application's chosen error format as an implementation decision.

## Undocumented frontend data needs

The 14-page frontend plan includes match detail/scoreboard, chat history and realtime delivery, AI commentary, and profile/prediction history. The supplied contract does not define specific APIs for match detail, chat history/stream, AI commentary, or profile/history. These features need a confirmed source/API before implementation; do not invent mandatory endpoints.

## Phase 1 history and current implementation

Phase 1 documented this contract and implemented only `GET /api/health`. Phases 2 and 3 added authentication, match listing, and ball-history behavior. Phase 4 adds the standard WebSocket ball stream and has been implemented and verified. Predictions, leaderboard, chat, AI, and simulation remain unimplemented future-phase functionality.

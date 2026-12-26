# Architecture: KRiKBUZZ LIVE

## Diagram

```mermaid
flowchart LR
  B[Browser: React app] -->|HTTP| A[Express API]
  B <-->|WebSocket: balls, commentary, chat| W[WebSocket hub]
  subgraph N[One Node.js process on Render]
    A
    W
    S[Ball simulator] --> M[Match service]
    M --> H[In-memory event hub]
    H --> W
    H --> C[Commentary worker]
    C --> W
  end
  A --> M
  A --> D[(MongoDB Atlas)]
  M --> D
  C --> D
  A --> G[Gemini API]
  C --> G
```

## Life of a ball

1. The simulator (or an admin simulation) builds a delivery.
2. One MongoDB transaction increments `Match.lastBallSeq` and inserts the `BallEvent`, so a sequence number is never used without its ball.
3. After the commit, the ball is published to the in-memory hub and sent to every subscriber of that match.
4. The commentary worker picks it up separately, so AI calls never delay the ball.

## Data model

```mermaid
erDiagram
  USER ||--o{ PREDICTION : makes
  USER ||--o{ CHATMESSAGE : writes
  MATCH ||--o{ BALLEVENT : has
  MATCH ||--o{ BALLCOMMENTARY : has
  MATCH ||--o{ PREDICTION : has
  MATCH ||--o{ CHATMESSAGE : has
```

| Collection | Main fields | Key index |
|---|---|---|
| `User` | name, email, passwordHash, role (`fan`, `admin`) | unique email |
| `Match` | publicId (`demo`), name, status, lastBallSeq | unique publicId |
| `BallEvent` | matchId, seq, data: innings, over, ball, runs, extraType, extraRuns, wicket, batter, nonStriker, bowler | unique (matchId, seq) |
| `BallCommentary` | matchId, seq, text, source (`ai`, `fallback`) | unique (matchId, seq) |
| `Prediction` | matchId, userId, innings, over, bucket, settledPoints, settledExact | unique (matchId, userId, innings, over) |
| `ChatMessage` | matchId, userId, text, createdAt | (matchId, createdAt, _id) |

The scorecard is derived from balls. `runs` includes extras; wides and no-balls do not count as legal balls.

## How a reconnecting fan gets missed balls

The client remembers the last `seq` it processed and reconnects to `/ws?matchId=<id>&since=<seq>`, with backoff. The server subscribes to live balls first, then reads stored balls after `since` in pages, and sends strictly in sequence. Live balls arriving meanwhile are buffered and duplicates dropped. If the requested range was already deleted, delivery resumes at the oldest retained ball.

## Predictions

Submitting and appending a ball both update the same `Match` document inside transactions. This makes them conflict, so a prediction cannot slip in after the over's first ball. A unique index allows one prediction per fan per over. An over is scored once a later over or innings has a ball: 10 points for the right bucket, 3 for an adjacent one. Points are computed on read, and stored only before old balls are deleted.

## AI

- **Grounding:** runs, overs, run rate and player totals are computed in code and passed to Gemini. The prompt tells it to use only that context and to say when it lacks information. There is no automatic check of the numbers in its answer.
- **Commentary:** generated from the outcome only (runs, extras, wicket). Up to 3 lines per outcome are cached and reused, with at least 10 seconds between calls. Lines naming an over, ball or score are rejected. Template text is used when no line is available. The worker runs at most 3 jobs, with a bounded queue.
- **Moderation:** every chat message is checked before it is saved. If Gemini is unavailable, the message is refused (503). Abuse returns 422.

## Security

Passwords are bcrypt-hashed. JWTs are signed on the server, and the user and role are read from the database on each protected request. Inputs are validated with Zod. The Gemini key stays on the server. Question and chat text is sent to Google; user identities are not.

## Trade-offs

The innings summary computes its highlights in code. Gemini only words a short recap, which is discarded if it contains a number that is not in those facts. Summaries are cached in memory, so fans share one AI call.


| Choice | Gain | Cost |
|---|---|---|
| One process with an in-memory hub | Simple, fast fan-out | Cannot run 2 instances; a restart drops connections |
| Reused commentary lines | Stays within a small Gemini quota | Lines repeat and are not unique to each ball |
| Keep 4 innings | Bounded storage and page load | Older history is deleted |
| Scorecard computed in the browser | No second source of truth | Every new visitor downloads the retained balls |
| Leaderboard computed on read | No settlement job | Cost grows with predictions and viewers |
| Rate limits in memory | No extra service | Reset on restart; not shared between instances |
| Public read endpoints and sockets | Fans watch without an account | Anyone can open connections |

## What breaks first at 100,000 fans

1. **Leaderboard polling.** Each open match page asks every 5 seconds, about 20,000 requests a second, and each reads all predictions. Fix: compute standings once when an over ends, cache them and push them over the socket.
2. **The single process.** It holds every socket and serialises each ball once per connection. Fix: several instances with Redis pub/sub, and serialise each ball once.
3. **Reconnect storms.** Every client reads history from the database at once. Fix: cache recent balls in memory or Redis, and add random delay to reconnects.
4. **Ask and moderation quota.** Fix: a paid tier, queues and caching.

These are estimates from the design; no load test has been run.

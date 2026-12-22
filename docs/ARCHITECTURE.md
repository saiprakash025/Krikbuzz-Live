# Architecture — KRiKBUZZ LIVE

## Phase 1 boundary

This is a JavaScript-only npm monorepo. The current implementation is intentionally small: a Vite/React application shell and an Express server with the required health endpoint. Match features, authentication, MongoDB, WebSockets, AI, and administration are later phases and are not represented as working functionality.

## System overview

```text
Browser
  └── React + Vite client (client/)
        └── future HTTP API requests to Express
              └── Express app (server/)
                    ├── future route/controller/service layers
                    ├── future MongoDB/Mongoose data access
                    ├── future ws events attached to HTTP server
                    └── future server-only Gemini integration
```

The frontend and backend are separate npm workspaces. This lets one root `npm install` install both while keeping browser code and server-only packages in different folders.

## Client

- React components describe the interface; JSX is JavaScript syntax for writing those components.
- Vite runs the local development server and builds static production assets.
- React Router is set up at the application root. The current route is only a foundation shell, not the full set of product pages.
- Tailwind CSS supplies utility classes; the initial palette and base styles are in `client/tailwind.config.js` and `client/src/styles/index.css`.
- Axios, Lucide React, and React Router are included for planned app use. No real API integration or auth state exists yet.
- Future API requests should be organized in feature service modules and share one configured Axios client.

## Server

- `server/src/app.js` constructs the Express app. It currently exposes only `GET /api/health`.
- `server/src/server.js` loads environment variables and starts the HTTP listener.
- Keeping app construction separate from startup makes later tests easier without opening a listening port.
- As features are approved, use focused route/controller/service/validator/model modules rather than putting all logic in `server.js`.

## Future data, identity, live updates and AI

- **MongoDB/Mongoose:** Later-phase server configuration and models will own persistence. Real database credentials belong only in ignored server environment files; no database connection exists now.
- **JWT auth:** Later signup/login routes return the required `{ "token": "...", "user": {} }`. Protected requests use `Authorization: Bearer <token>`. Validate signature and expiry; bcrypt-hash passwords; return a public user shape without password/hash. Token storage/lifetime/refresh are not yet specified.
- **Roles:** The server must authorize admin-only simulation. Client-side route protection improves UX but cannot replace server authorization.
- **WebSocket:** Later attach `ws` to the HTTP server at `/ws`. Implement match subscription and sequence-aware replay/live handoff to meet the exact contract. Do not use Socket.IO. The JSON envelope is not yet defined.
- **Gemini:** A future reusable AI service runs only on the server; never bundle an API key in client assets.

## Security boundaries

- The browser receives only public app data and, as explicitly required, the JWT from signup/login. Never render/log the token or put it in a URL.
- Signing secrets, passwords, password hashes, Gemini keys, database credentials and other private data stay out of responses, UI, logs, source control and frontend bundles.
- `.env.example` files contain placeholders only. Real `.env` files are ignored.
- Future API code should validate inputs, limit abusive requests, use a configured CORS allowlist, apply security headers, and return safe errors.

## Beginner-friendly setup choices

- npm workspaces avoid requiring separate dependency-install steps for client and server.
- Separate `dev:client` and `dev:server` commands let you see each process in its own terminal.
- The health route is a simple way to confirm that the backend starts and responds before business features exist.
- The plan keeps unprovided competition response shapes marked TBD instead of guessing, protecting compatibility with automated tests.

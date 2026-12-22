# KRiKBUZZ LIVE Project Instructions

- Use JavaScript and JSX only. Never add `.ts` or `.tsx` files.
- Preserve the mandatory API contract in `docs/API_CONTRACT.md`; do not rename endpoints, fields, event types, or prediction bucket values.
- Treat entries marked TBD as unspecified. Do not invent a competition requirement.
- Work only on the currently approved phase. Do not implement future-phase features or continue phases automatically.
- Never log, display, commit, put in URLs, or share passwords, hashes, JWTs, signing secrets, API keys, database credentials, or private data. The required signup/login token response is the only permitted API response containing the JWT.
- Keep secrets server-side and use environment variables. `.env.example` must contain safe placeholders only.
- Keep code modular, beginner-readable, accessible, and mobile-first.
- Do not describe a shell, sample, or mock as production functionality.
- Run the smallest relevant verification and report actual results only.

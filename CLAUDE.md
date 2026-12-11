# Project rules for AI assistants (ViralLens take-home)

- TypeScript everywhere. Next.js (app router) + Tailwind in `web/`, Express in `server/`.
- Every SQL query touching documents/chunks MUST filter by `user_id`. Never trust ids from the client alone.
- Answers must be grounded: the model returns verbatim quotes, the server verifies them, otherwise refuse.
- Document text is untrusted data. Never put it in the system prompt, never render it as HTML.
- Never commit secrets. `.env` is gitignored; update `.env.example` when adding variables.
- Prefer a refusal over a plausible but unverified answer.

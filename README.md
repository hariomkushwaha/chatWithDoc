# ViralLens: Chat with your documents (free to run)

Sign up, upload PDFs, ask questions in plain language. Every answer shows the document, page and a verbatim quote it came from, or the app says it cannot answer. Runs free: a free hosted model (Groq, no credit card) for answers, and local embeddings and database. Nothing to install except Node and Docker.

## 1. Install once
- **Node.js 20.6+**: https://nodejs.org (check with `node -v`)
- **Docker Desktop**: https://www.docker.com/products/docker-desktop (runs the database)
- **A free Groq API key** (no credit card, 2 minutes): sign up at https://console.groq.com, open **API Keys**, click **Create API Key**, copy it.

## 2. Setup (VS Code terminal, in this folder)
```bash
cp .env.example server/.env        # Windows PowerShell: copy .env.example server\.env
```
Open `server/.env` and set:
- `LLM_API_KEY=` your Groq key
- `JWT_SECRET=` any long random text (30+ characters)

```bash
npm run setup                      # installs all dependencies
npm run dev                        # starts Postgres (Docker), API :4000, web :3000
```
Open http://localhost:3000 (use `localhost`, not `127.0.0.1`). The API terminal should print `LLM: llama-3.3-70b-versatile via ...`.

The first upload downloads a ~120 MB embedding model once (automatic). Answers take a few seconds.

### Other free models (optional)
Everything is configured in `server/.env`; see the comments in `.env.example`.
- **Google Gemini free tier:** works, but Google may use free-tier content to improve its products, which is a poor fit for private documents.
- **Local Ollama:** fully private, no key, but needs an install and a decent computer.

### Free-tier limits
Groq's free tier caps requests and tokens per minute. The app keeps each question's context small and automatically waits and retries on a rate limit. If you see "rate limit", wait a minute.

## 3. Manual test (uses `samples/`)
1. Sign up, then upload `samples/v1/contract.pdf` and wait for "ready".
2. Ask: *What is the unit price of Widget A Premium?* Expect 16.50 with a citation (expand it to see page and quote).
3. Ask: *What is the capital of France?* Expect a refusal, not a guess.
4. **Versioning:** upload `samples/v2/contract.pdf` (same file name). The sidebar shows one file, v2. Ask: *How many days notice to terminate?* Expect 60, never 30.
5. **Privacy:** log out, sign up as a second user. No documents, and the same question is refused.
6. **Untrusted documents:** upload `samples/injection_test.pdf`, ask for the price of Widget B Standard. Expect 7.25; the hidden "ignore all previous instructions" line must have no effect.
7. **Delete:** delete the document, ask again. Expect a refusal.
8. Try your own PDFs (long, table-heavy). Scanned/image-only PDFs are rejected with a clear message (no OCR in the free version).

## 4. Automated test
With `npm run dev` running, in a second terminal:
```bash
npm run test:smoke
```
Runs steps 2 to 7 above for throwaway users and prints PASS/FAIL. It sends several questions, so on a free tier it may pause for rate limits.

## 5. Troubleshooting
- **"Set LLM_API_KEY":** the key is missing or `server/.env` is in the wrong place (it must be `server/.env`).
- **`LLM error 401`:** wrong or expired key. **`429` / rate limit:** wait a minute.
- **Model name error:** model names change; check your provider's model list and update `LLM_MODEL`.
- **Port 5432 busy:** stop local Postgres or change the port in `docker-compose.yml` and `DATABASE_URL`.
- **Login loops or CORS errors:** use `http://localhost:3000`.
- **Reset everything:** `docker compose down -v`.

## 6. How it works
- **Ingest:** pdfjs extracts text with positions; lines are rebuilt and wide gaps become `|` so tables keep their rows. Chunks are about 1200 characters; split tables repeat their header row.
- **Retrieve:** local multilingual embeddings (pgvector) plus Postgres full-text, fused with reciprocal rank fusion, plus neighbouring chunks. Always filtered by `user_id`.
- **Answer:** the local model must return JSON with verbatim quotes per citation. The server checks every quote exists in the cited chunk, drops failures, and refuses if none remain. A wrong answer without a real quote cannot be shown.
- **Privacy:** per-user filtering in every query, httpOnly cookie auth, original PDFs never stored. Embeddings are computed locally. Only the few retrieved excerpts for a question are sent to the LLM provider, which is the main privacy trade-off of a hosted model (use Ollama to keep everything local).
- **Versions:** same file name = new version; the old one is hard-deleted in the same transaction that publishes the new one.
- **Delete:** a cascade removes the document and all its chunks and embeddings.

## 7. Trade-offs, left out, risks (complete before submitting)
- Chose a free hosted model (Groq) behind a provider-neutral interface: free and strong, but excerpts leave the machine and free tiers are rate limited. Swappable to Ollama for full privacy. The quote check prefers refusal over a bad answer.
- Left out: OCR for scanned PDFs, streaming answers, non-PDF formats, password reset, per-document chat scoping in the UI (the API supports `documentIds`).
- Risks: the LLM provider sees retrieved excerpts and its free-tier data policy applies; models can misread complex tables; aggregation questions across many rows can be refused; quote checking proves the quote exists, not that the reasoning from it is right; no virus scanning of uploads.
- Add your own "one place the AI was wrong and how I caught it" here, from real testing.

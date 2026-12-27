# Twiggy Genie demo access

- Production frontend: https://twiggy-genie-lyart-xi.vercel.app
- Production backend: https://twiggy-genie-r2w5.onrender.com
- MCP Streamable HTTP endpoint: https://twiggy-genie-r2w5.onrender.com/mcp

## Browser demo

Open the frontend, sign up with a test account, save a city and dietary profile, then ask Genie for a restaurant or dish. Structured cards support guarded cart actions. A checkout preview requires a separate explicit approval; totals above ₹2,000 require a second server-issued challenge and approval. Order status is simulated and shown in tracking and history. Use a disposable account and do not enter a real address or payment details. The Render Free service can wake slowly; the production database has shown variable latency.

## Evaluation token and MCP client

Request a fresh token from `POST https://twiggy-genie-r2w5.onrender.com/api/eval/token` with JSON such as:

```json
{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}
```

The response contract is exactly `{ "token": "<JWT>" }`. Keep the token out of logs, screenshots and source control. Set an MCP Streamable HTTP client to the `/mcp` URL above and supply the HTTP header `Authorization: Bearer <JWT>`. The client can list 13 tools. Each POST authenticates independently; stateless GET and DELETE are not transport sessions. The evaluation token creates a temporary evaluation user; dispose of its records using the authorized evaluation cleanup process after testing. Normal browser signup and login use a separate HttpOnly cookie flow.

## Reproducing evaluation evidence

The preserved original baseline is [`evaluation/REPORT.md`](../evaluation/REPORT.md); subsequent independent runs and the deduplicated outcome are in [`evaluation/CONSOLIDATED_REPORT.md`](../evaluation/CONSOLIDATED_REPORT.md). `pnpm eval:test` runs local evaluation tests without Gemini. `pnpm eval --limit 25` intentionally starts a new production run with fresh users and Gemini charges; use the runner's `--resume` option for a checkpointed interrupted run. Never commit a local `.env` or bearer token. The scored reports contain status and sanitized evidence, not credentials.

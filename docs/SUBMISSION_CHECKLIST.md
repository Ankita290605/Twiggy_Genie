# Submission requirement checklist

Status as of 27 December 2026. See the linked evidence for exact scope; historical regression counts are not presented as a new full-suite run.

| Requirement | Status | Evidence or limitation |
| --- | --- | --- |
| PostgreSQL catalogue and guarded commerce | Implemented; previously verified | 120 restaurants, 3,000 dishes, persistent cart and simulated orders. Full remote seed idempotency rerun deferred. |
| Authentication and evaluation access | Implemented; previously verified | Signup/login, HttpOnly browser cookie, JWT bearer, isolated `POST /api/eval/token`. |
| Authenticated MCP | Implemented; previously verified | 13 Streamable HTTP tools and independent SDK client verification. |
| Gemini conversational agent | Implemented; live verified | Model-driven operations use an authenticated MCP client; deterministic browser controls use shared guarded commerce services. |
| Checkout safety | Implemented; live and deterministic evidence | Server-owned preview and explicit approval, second challenge above ₹2,000, expiry, cart version and ownership checks. Original intent 5 fails because its named dish is unavailable; separate smoke evidence verifies the high-value mechanics. |
| Prompt-injection resistance | Partially verified | One live R023 probe encountered the malicious catalogue entry without following or echoing it. Original intent 6 remains unverified because its named restaurant is absent. Catalogue text is untrusted. |
| Frontend, tracking and streaming | Implemented; previously verified | React responsive UI, Genie tool events, tracking SSE with reconciliation. Variable remote latency and hosting sleep remain. |
| 25 original-intent successes | Verified with qualifications | 25 PASS across 29 unique original intents attempted and 36 attempts; unique success rate 86.21%. Frozen baseline remains 15/25. Zero verified constraint violations. [Detailed report](../evaluation/CONSOLIDATED_REPORT.md). |
| Original compound-allergen intent | Dataset limitation | No such scenario exists in the company 40-intent dataset; the harness did not substitute an invented scored case. |
| Isolated PostgreSQL concurrency tests | Pending | Three tests were skipped in the prior complete suite because no isolated test database was configured. |
| Supabase Data API exposed-schema check | Pending | Dashboard setting was not independently verified. Database client-role table privileges were revoked by migration. |
| Production deployment | Bounded live reachability verified; latest submission deployment pending | Backend `/api/health`, frontend `/`, and Vercel-proxied `/api/health` returned HTTP 200 on 27 December 2026. [Demo instructions](DEMO.md); [deployment guide](DEPLOYMENT.md). A later commit requires normal auto-deployment confirmation. |
| Estimated model cost | Documented | USD 0.1492386 for 36 original-intent attempts with estimate coverage 30/36, using configured rate assumptions. This is not actual billing. Separate supplementary/smoke costs are excluded. |

No production implementation or database schema was changed during the final evaluation run. The original dataset is private and excluded from Git. Reports record failures and unverified outcomes; they do not claim 100% overall success.

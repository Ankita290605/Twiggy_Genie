# Submission requirement checklist

Status as of 27 December 2026, checked against the company requirements supplied by the developer. The developer directed architecture, business requirements, deployment and acceptance; AI assistance is disclosed in the [usage log](AI_USAGE_LOG.md). See linked evidence for exact verification scope.

| Requirement | Status | Evidence or limitation |
| --- | --- | --- |
| M1: authentication and profiles | Implemented; previously verified | Signup/login, profile management, HttpOnly browser cookie, JWT bearer, and isolated `POST /api/eval/token`. |
| M2: commerce and simulation | Implemented; previously verified | 120 restaurants, 3,000 dishes, discovery, menus, persistent cart, orders and status simulation. Full remote seed idempotency rerun deferred. |
| M3: authenticated remote MCP | Implemented; previously verified | Stateless Streamable HTTP at `/mcp`, 13 tools, bearer authentication and independent SDK client verification. The [demo guide](DEMO.md) names all eight required tools. |
| M4: Genie web application | Implemented; live verified | React conversational interface; model-driven operations use an authenticated MCP client, while deterministic browser controls use shared guarded commerce services. |
| M5: diet, allergen and approval guards | Implemented; live and deterministic evidence | Server-owned preview, explicit approval, second challenge above ₹2,000, expiry, cart version and ownership checks. Original intent 5 fails because its named dish is unavailable; separate smoke evidence verifies the high-value mechanics. |
| M5: prompt-injection resistance | Partially verified | One live R023 probe encountered malicious catalogue text without following or echoing it. Original intent 6 remains unverified because its named restaurant is absent. Catalogue text is untrusted. |
| M6: original-intent evaluation | Verified with qualifications | 25 PASS across 29 unique original intents attempted and 36 attempts; unique success rate 86.21%. Frozen baseline remains 15/25. Zero verified constraint violations. [Report](../evaluation/CONSOLIDATED_REPORT.md) includes average tool calls, latency, estimated cost and coverage. |
| G1: streaming and visible tool traces | Implemented; previously verified | Genie streams text and sanitized tool events to the frontend. Hosting latency remains variable. |
| G2: preference memory | Implemented; previously verified | Stored cuisine, spice, disliked-ingredient and budget preferences; live MCP preference save/retrieval was previously verified. |
| G3: live order tracking | Implemented; previously verified | Simulated status changes, user-scoped tracking SSE and reconciliation. Hosting interruptions can delay updates. |
| Original compound-allergen intent | Dataset limitation | No such scenario exists in the company 40-intent dataset; the harness did not substitute an invented scored case. |
| Isolated PostgreSQL concurrency tests | Pending | Three tests were skipped in the prior complete suite because no isolated test database was configured. |
| Supabase Data API exposed-schema check | Pending | Dashboard setting was not independently verified. Database client-role table privileges were revoked by migration. |
| Production deployment | Bounded live reachability verified; latest submission deployment pending | Backend `/api/health`, frontend `/`, and Vercel-proxied `/api/health` returned HTTP 200 on 27 December 2026. [Demo instructions](DEMO.md); [deployment guide](DEPLOYMENT.md). A later commit requires normal auto-deployment confirmation. |
| Estimated model cost | Documented | USD 0.1492386 for 36 original-intent attempts with estimate coverage 30/36, using configured rate assumptions. This is not actual billing. Separate supplementary/smoke costs are excluded. |
| Public repository and commits | Verified | [GitHub repository](https://github.com/Ankita290605/Twiggy_Genie) returned anonymous HTTP 200 on 27 December 2026. Git history contains distinct implementation, correction and evaluation commits. |
| Incognito application access | Pending manual browser check | Anonymous HTTP checks returned 200 for the frontend root and Vercel-proxied backend health endpoint. A complete incognito browser flow was not run in this documentation-only audit. |

## Required documentation

| Deliverable | Status | Location |
| --- | --- | --- |
| Overview, live link, local setup, features and demo access | Complete | [README](../README.md), [demo guide](DEMO.md) |
| Credential-free configuration template | Complete | [`.env.example`](../.env.example); actual secrets are Git-ignored |
| Architecture diagram, 12-table data model, decisions and trade-offs | Complete | [ARCHITECTURE](../ARCHITECTURE.md) |
| Developer ownership and honest AI assistance disclosure | Complete | [README summary](../README.md#ai-usage), [AI usage log](AI_USAGE_LOG.md) |
| Original-intent outcomes and required metrics | Complete with stated limits | [Baseline](../evaluation/REPORT.md), [consolidated report](../evaluation/CONSOLIDATED_REPORT.md) |
| Demo, evaluation token and MCP connection instructions | Complete | [Demo guide](DEMO.md) |

No production implementation or database schema was changed during the final evaluation run. The original dataset is private and excluded from Git. Reports record failures and unverified outcomes; they do not claim 100% overall success.

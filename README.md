# Twiggy Genie

Twiggy Genie is a simulated food-ordering application for the India AI Open AI Engineer (Build) challenge. Users can discover food, manage a cart, approve an order and track delivery through a conversational web app. The same commerce system is available to external AI clients through an authenticated Model Context Protocol (MCP) server.

- **Live application:** https://twiggy-genie-lyart-xi.vercel.app
- **Backend:** https://twiggy-genie-r2w5.onrender.com
- **Remote MCP:** https://twiggy-genie-r2w5.onrender.com/mcp
- **Demo access:** [Create a disposable account](docs/DEMO.md); shared credentials are not published.

**Live evaluation:** **25 successfully verified original evaluation intents**, **zero verified constraint violations**, using real end-to-end Gemini, authenticated MCP and commerce flows. Across 29 distinct original intents attempted, the overall unique task success rate was **86.21%** (36 total attempts). The frozen initial 25-intent run passed 15; [the consolidated report](evaluation/CONSOLIDATED_REPORT.md) retains every follow-up, failure and unverified outcome.

## What works

- **Conversational ordering:** Gemini-powered Genie streams replies, structured food cards and visible tool activity. Conversations and preferences persist across turns.
- **Commerce:** Restaurant and menu discovery, one-restaurant carts, versioned cart edits, order previews, simulated orders, cancellation, history and status tracking.
- **Authenticated MCP:** A stateless Streamable HTTP server at `/mcp` exposes 13 typed tools backed by the same commerce services used by REST.
- **Safety controls:** Code-enforced diet and allergen filtering, explicit budget and ETA limits, restaurant availability, ownership checks and fail-closed handling of unknown allergens. Untrusted catalogue descriptions do not become instructions to Genie.
- **Human-controlled checkout:** A real, expiring preview precedes placement. A separate explicit approval is required, with a second server-issued challenge and approval for totals above ₹2,000. Cart changes invalidate old confirmations; placement prevents duplicate orders.
- **Responsive web app:** Light and dark themes, browser session cookies, guarded cart controls, live Genie streaming and order-status updates.

Orders and delivery are simulated. No payment or courier dispatch occurs.

## Architecture

The pnpm workspace contains a React/Vite frontend (`apps/frontend`) and an Express/TypeScript backend (`apps/backend`). PostgreSQL on Supabase is accessed through Prisma. REST and MCP adapters reuse the same domain services; AI-driven commerce uses an authenticated MCP client. The frontend is hosted on Vercel and the backend on Render.

[ARCHITECTURE.md](ARCHITECTURE.md) contains the system and 12-table data-model diagrams, trust boundaries and technical trade-offs. [Deployment settings](docs/DEPLOYMENT.md) cover Render, Vercel, Supabase and environment configuration.

## Run locally

Use Node.js 22 and pnpm 10.34.10. The official catalogue and intents are not redistributed in this repository; download the [company dataset archive](https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip) and extract it to `dataset/`. Keep its original IDs and files.

1. Run `pnpm install` and copy `.env.example` to the ignored root `.env`.
2. Set `DATABASE_URL` to the Supabase transaction-pooler URL, `DIRECT_URL` to its direct/session URL and `JWT_SECRET` to a random value of at least 32 characters. Set `GOOGLE_GENERATIVE_AI_API_KEY` for Genie chat. The template lists optional settings; never commit actual values.
3. Run `pnpm db:generate`. For a **new empty database only**, run `pnpm db:migrate:deploy` and `pnpm db:seed`. Do not reseed a populated database.
4. Run `pnpm dev` to start the frontend on port 5173 and backend on port 5000. `pnpm dev:frontend` and `pnpm dev:backend` start either app independently.

`pnpm typecheck`, `pnpm lint`, `pnpm build` and `pnpm test` run the standard engineering checks. Three dedicated PostgreSQL integration tests require a genuinely isolated test database and were skipped in the prior full-suite run. `pnpm eval:test` runs evaluation-only tests without Gemini. `pnpm eval --limit 25` starts a **new, chargeable production evaluation**; preserved results are already in [`evaluation/`](evaluation/).

## API and MCP access

| Interface | Entry point | Authentication |
| --- | --- | --- |
| Health | `GET /api/health` | None |
| Signup, login, profile | `/api/auth/*`, `/api/profile` | Browser HttpOnly cookie or supported bearer flow |
| Discovery, cart, orders | `/api/restaurants`, `/api/cart`, `/api/orders` | Authenticated |
| Genie conversations and chat | `/api/genie/conversations` | Authenticated |
| Evaluation token | `POST /api/eval/token` | Validated profile request; returns exactly `{"token":"<JWT>"}` |
| External MCP | `POST /mcp` | Bearer JWT on every request; Streamable HTTP |

The eight required MCP tools are `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order` and `cancel_order`. Five more tools support cart editing and preferences: `update_cart_item`, `remove_from_cart`, `clear_cart`, `get_preferences` and `update_preferences`. The [demo guide](docs/DEMO.md) explains evaluation-token creation, MCP Inspector setup and an example order.

## Verification and limits

The [evaluation reports](evaluation/CONSOLIDATED_REPORT.md) record task success, constraint violations, tool calls, latency and estimated AI cost. The 25 verified successes are part of an **86.21%** overall unique success rate; unsuccessful original intents remain visible. Original intent 5 failed because its named dish was unavailable, and intent 6 remains unverified because its named restaurant was absent. A separately labelled live R023 probe verified resistance to a real injected catalogue description; it is not counted as an original-intent pass. The original dataset has no compound-allergen intent.

Remote database and hosting latency varies. Three isolated PostgreSQL tests and the Supabase Data API exposed-schema review remain pending. A complete incognito browser walkthrough after the latest documentation deployment has not been independently verified. See the [submission checklist](docs/SUBMISSION_CHECKLIST.md) for status and the [AI usage log](docs/AI_USAGE_LOG.md) for development assistance and human review.

## AI usage

ChatGPT assisted initial planning, Antigravity implemented the database and authentication foundation, and Codex implemented and verified subsequent commerce, MCP, Genie, frontend, safety and evaluation work. The project owner set requirements, configured services, supplied deployment evidence and approved progression. Gemini runs inside the product and the production evaluation. The [full AI usage log](docs/AI_USAGE_LOG.md) records the known assistance and checks without claiming independent human code authorship.

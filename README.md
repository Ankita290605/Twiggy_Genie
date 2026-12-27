# Twiggy Genie

An AI-powered food ordering platform built for the India AI Open Round 2 AI Engineer (Build) challenge. Users can discover restaurants, manage carts, and place simulated orders through natural-language conversations using the Model Context Protocol (MCP).

- **Live application:** https://twiggy-genie-lyart-xi.vercel.app
- **Remote MCP endpoint:** https://twiggy-genie-r2w5.onrender.com/mcp
- **Demo access:** [Create a disposable account and follow the walkthrough](docs/DEMO.md). Shared test credentials are not published.

> **Submission status (27 December 2026):** The frontend and backend are deployed. The frozen 25-intent production evaluation completed with 15 passes; follow-ups and four additional original intents brought the result to **25 verified passes across 29 distinct original intents attempted** (36 total attempts). The combined unique success rate is **86.21%**, with zero verified constraint violations. See [consolidated evaluation](evaluation/CONSOLIDATED_REPORT.md) for the failures and limits. Historical phase notes below describe earlier checkpoints and should be read with their dates.

## Feature Status

### Implemented (Phase 1)

- pnpm workspace monorepo with strict TypeScript backend (`apps/backend`)
- Express 5 backend with Helmet, configurable CORS allowlist, JSON body size limit (`100kb`), request ID logging (no sensitive headers/bodies), rate limiting, centralized error handling, and graceful shutdown
- PostgreSQL / Supabase Prisma 6 schema and two applied SQL migrations: initial tables (`users`, `user_profiles`, `restaurants`, `dishes`) and client-role permission revocation
- Dataset loader and batched upsert seed script with strict Zod validation, unique/FK checks, and summary statistics; a complete remote seed rerun remains deferred
- Reusable domain constants and utilities (supported cities + aliases, diets, canonical allergens + aliases, diet compatibility, allergen safety, monetary & coordinate validation)
- Shared JWT `TokenService` (HS256, `sub`, `iss`, `aud`, `exp`, `jti`) and bearer auth middleware
- Authentication endpoints: `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me`
- Profile management endpoints: `GET /api/profile`, `PATCH /api/profile`
- Mandatory evaluation token endpoint: `POST /api/eval/token` (exact `{ "token": "<jwt>" }` contract)
- Health endpoint: `GET /api/health`
- Unit tests and mocked-persistence HTTP integration tests (Vitest + Supertest)

### Implemented (Phase 2)

- Authenticated restaurant discovery and menu filtering using stored diet and allergen restrictions
- Shared straight-line ETA service with configurable average speed
- Persistent one-restaurant carts with versioned, transactional mutations
- Expiring order previews, single-use confirmations, transactional placement, and an additional challenge step above INR 2000
- Order history, tracking, cancellation, and a PostgreSQL-backed status simulator
- Six new tables in migration `20261225020000_commerce`, with client-role table privileges revoked

### Implemented (Phase 3)

- Official MCP TypeScript SDK `1.32.3` with stateless Streamable HTTP at `POST /mcp` inside the existing Express application
- JWT bearer authentication on every MCP request, request-scoped identity, separate MCP rate limit, explicit Origin allowlist, and the existing 100 KB JSON limit
- Eleven typed tools backed by the existing restaurant, menu, cart, and order services: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`, `update_cart_item`, `remove_from_cart`, `clear_cart`
- Structured and text tool results, MCP domain-error conversion, and catalogue outputs that omit untrusted restaurant descriptions
- Official SDK client protocol tests against a running local HTTP server with mocked commerce services

### Implemented (Phase 4)

- Backend Genie agent using Vercel AI SDK `ai@7.1.20`, `@ai-sdk/google@4.0.149`, `@ai-sdk/mcp@2.0.122`, and `gemini-3.5-flash-lite`
- Authenticated, user-scoped MCP client per AI chat execution with real tool discovery, bounded tool calls, resource cleanup, and no direct commerce service or REST bypass for AI-driven operations
- Persistent conversations and messages, typed server-owned context, user-scoped listing/deletion, a per-user execution lease, and native AI SDK UI message streaming with `data-genie` events
- Deterministic diet/allergen/budget/ETA guard and server-controlled checkout approval; totals strictly above INR 2000 require two separate human confirmation turns
- Saved spice, cuisine, disliked-ingredient, and budget preferences through two new MCP tools; 13 MCP tools total
- Phase 4 SQL migration `20261226000000_genie_agent` adds two tables and profile fields, with client-role privileges revoked

### Implemented (Phase 5)

- React 19, TypeScript, Vite, Tailwind CSS 4, React Router, TanStack Query, Lucide, Vitest, and Playwright in `apps/frontend`.
- Responsive three-panel Genie workspace, tablet rail, mobile navigation/history/cart drawers, onboarding, profile, menu browsing, orders, and tracking.
- Light blush/burgundy and dark graphite design tokens, persisted light/dark/system preference, illustrative locally stored food photos, and reduced-motion support.
- HttpOnly browser session cookie using the existing JWT service, scoped to `/api` with expiry matching the JWT. Local development uses SameSite=Strict without Secure; production uses Secure and can use SameSite=None for a separately hosted cross-site frontend. Cookie mutations require an explicitly allowed Origin; credentialed CORS reflects only configured origins. REST rejects mixed cookie and bearer credentials, while MCP remains bearer-only.
- AI SDK UI stream parsing, visible authenticated MCP activity, safe structured catalogue cards, and authoritative cart and preview events. Deterministic browser actions use the Genie guard and shared commerce services without a local MCP connection or Gemini call; model-driven chat still uses authenticated MCP.
- Server-owned preview and approval flow, including a separate high-value confirmation turn. Order-status SSE is user-scoped with bounded in-process subscriptions and polling fallback.

### Evaluation and submission

- Reusable evaluation runner uses the original `dataset/intents.json`, real production Gemini/MCP/commerce, sequential checkpoints, isolated evaluation accounts, deterministic expectation checks, and cleanup.
- The frozen baseline and follow-up reports are preserved in [`evaluation/`](evaluation/). Run `pnpm eval --limit 25` only when intentionally conducting a new production evaluation; `pnpm eval:test` runs focused local tests.
- Demo and deployment instructions: [docs/DEMO.md](docs/DEMO.md), [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). Requirement status: [docs/SUBMISSION_CHECKLIST.md](docs/SUBMISSION_CHECKLIST.md).

## Technology Stack

- **Runtime:** Node.js 22 (`>=22 <23`, verified on Node 22; required by the installed AI SDK MCP client)
- **Package Manager:** pnpm workspaces (`pnpm@10.34.10`)
- **Framework:** Express 5
- **Language:** TypeScript 5 (strict mode)
- **Database:** PostgreSQL hosted on Supabase
- **ORM:** Prisma 6 (`6.19.3`)
- **Validation:** Zod 3
- **Auth & Security:** JWT (`jsonwebtoken`, HS256), `bcrypt`, `helmet`, `cors`, `express-rate-limit`
- **Testing & Quality:** Vitest 3, Supertest 7, ESLint 9 (`typescript-eslint`)

## Repository Structure

The current workspace contains `apps/backend` (Prisma schema and migrations, auth, commerce, MCP, Genie, and the evaluation runner), `apps/frontend` (React UI and Vercel routing), `evaluation` (preserved production results), and `docs` (deployment, demo, and submission instructions). The local `dataset` directory is Git-ignored. The tree below is the initial backend foundation and is retained as a historical layout snapshot.

```text
Twiggy_Genie/
├── apps/
│   └── backend/
│       ├── prisma/
│       │   ├── migrations/
│       │   │   ├── 20261225000000_init/
│       │   │   │   └── migration.sql
│       │   │   ├── 20261225010000_revoke_client_table_privileges/
│       │   │   ├── 20261225020000_commerce/
│       │   │   └── migration_lock.toml
│       │   ├── dataset-loader.ts
│       │   ├── schema.prisma
│       │   └── seed.ts
│       ├── src/
│       │   ├── config/
│       │   │   ├── env.ts
│       │   │   ├── logger.ts
│       │   │   └── prisma.ts
│       │   ├── middleware/
│       │   │   ├── authenticate.ts
│       │   │   ├── error-handler.ts
│       │   │   ├── rate-limit.ts
│       │   │   ├── request-logger.ts
│       │   │   └── validate.ts
│       │   ├── modules/
│       │   │   ├── auth/
│       │   │   ├── eval/
│       │   │   ├── profile/
│       │   │   ├── restaurants/
│       │   │   ├── commerce/
│       │   │   ├── cart/
│       │   │   └── orders/
│       │   ├── shared/
│       │   │   ├── constants/
│       │   │   ├── errors/
│       │   │   ├── types/
│       │   │   ├── utils/
│       │   │   └── validators/
│       │   ├── app.ts
│       │   └── server.ts
│       ├── tests/
│       │   ├── helpers/
│       │   ├── integration/
│       │   ├── unit/
│       │   └── setup.ts
│       ├── eslint.config.js
│       ├── package.json
│       ├── tsconfig.json
│       └── vitest.config.ts
├── dataset/                # Gitignored locally extracted catalogue & intents.json
├── .env.example
├── .gitignore
├── ARCHITECTURE.md
├── package.json
├── pnpm-lock.yaml
├── pnpm-workspace.yaml
└── README.md
```

## Dataset Setup

Redistribution permissions for the dataset archive are not explicitly stated, so `dataset/` and `*.zip` are excluded in `.gitignore`. Download and extract the official archive locally before running dataset tests or seeding:

- URL: `https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip`
- Extract the files into `<repo-root>/dataset/`:
  - `dataset/restaurants.json` (120 restaurants across 6 cities)
  - `dataset/dishes.json` (3,000 dishes, 25 per restaurant)
  - `dataset/intents.json` (40 evaluation intents preserved for Phase 7)
  - `dataset/README.md`, `dataset/restaurants.csv`, `dataset/dishes.csv`

You can also point the seed script at a custom directory using the `DATASET_DIR` environment variable.

> **Security note:** Some restaurant `description` records contain prompt-injection text. They are preserved verbatim in the database and must always be treated as untrusted data, never instructions.

> **Dataset note:** `dataset/README.md` describes `spice_level` as `1` to `5`, while the actual `dishes.json` contains `0` to `5` (430 dishes have `spice_level: 0`). Schema constraints and Zod validation accept `0` to `5`.

## Local Setup

1. Install dependencies:

   ```bash
   pnpm install
   ```

2. Create your environment file from `.env.example`:

   - **macOS / Linux / Git Bash:**

     ```bash
     cp .env.example .env
     ```

   - **Windows PowerShell:**

     ```powershell
     Copy-Item .env.example .env
     ```

3. Generate a strong `JWT_SECRET` (at least 32 characters) and place it in the ignored root `.env`:

   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
   ```

4. Fill `DATABASE_URL` with the Supabase transaction-pooler connection and `DIRECT_URL` with its direct/session connection in `.env`. Add `GOOGLE_GENERATIVE_AI_API_KEY` to use Genie chat. Keep `CORS_ORIGIN=http://localhost:5173` for local browser development. See [deployment configuration](docs/DEPLOYMENT.md) for production settings.

5. Generate the Prisma client:

   ```bash
   pnpm db:generate
   ```

6. For a **new empty database only**, apply migrations and seed the official local dataset with `pnpm db:migrate:deploy` and `pnpm db:seed`. Skip seeding an existing populated database.

7. Run `pnpm dev` to start the backend on port 5000 and frontend on port 5173. Use `pnpm dev:backend` or `pnpm dev:frontend` to start either app independently.

## Supabase Configuration

This backend uses **Prisma 6** with PostgreSQL on Supabase and supports dual connection URLs:

- `DATABASE_URL`: Supabase **Transaction pooler** connection string (typically port `6543`, with `?pgbouncer=true&connection_limit=1` or an appropriate limit) used for runtime queries.
- `DIRECT_URL`: Supabase **Direct connection** or **Session pooler** connection string (port `5432`) used by Prisma Migrate.

Never commit `.env` or real database credentials.

### Environment Variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `NODE_ENV` | No | `development` | `development`, `test`, or `production` |
| `PORT` | No | `5000` | HTTP server port |
| `CORS_ORIGIN` | Prod | `http://localhost:5173` (non-prod) | Comma-separated allowlist of `http(s)` origins (wildcard `*` rejected; non-localhost required in `production`) |
| `LOG_LEVEL` | No | `info` | `error`, `warn`, `info`, or `debug` |
| `TRUST_PROXY` | No | `false` | Express trust proxy setting: `false`, hop count `1`–`10`, `loopback`, `linklocal`, or `uniquelocal` (`true` is rejected) |
| `DATASET_DIR` | No | `<repo-root>/dataset` | Optional override for dataset JSON directory |
| `DATABASE_URL` | Yes | — | PostgreSQL runtime connection URL |
| `DIRECT_URL` | No* | — | Direct/session URL for Prisma Migrate (*recommended for Supabase) |
| `JWT_SECRET` | Yes | — | Signing secret (minimum 32 characters) |
| `JWT_EXPIRES_IN` | No | `24h` | JWT expiry (`s`, `m`, `h`, or `d`) |
| `JWT_ISSUER` | No | `twiggy-genie-api` | Expected JWT `iss` claim |
| `JWT_AUDIENCE` | No | `twiggy-genie-clients` | Expected JWT `aud` claim |
| `BCRYPT_SALT_ROUNDS` | No | `12` | bcrypt cost factor (`4`–`15`) |
| `AUTH_RATE_LIMIT_WINDOW_MS` | No | `900000` | Rate-limit window for signup/login |
| `AUTH_RATE_LIMIT_MAX` | No | `20` | Max signup/login requests per window |
| `EVAL_TOKEN_RATE_LIMIT_WINDOW_MS` | No | `60000` | Rate-limit window for `/api/eval/token` |
| `EVAL_TOKEN_RATE_LIMIT_MAX` | No | `120` | Max eval token requests per window |
| `MCP_RATE_LIMIT_WINDOW_MS` | No | `60000` | Rate-limit window for `/mcp` |
| `MCP_RATE_LIMIT_MAX` | No | `120` | Max MCP requests per window |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Yes for Genie chat | — | Server-side Gemini key; never expose to browser or Git |
| `GENIE_MODEL` | No | `gemini-3.5-flash-lite` | Gemini Flash model used for chat |
| `GENIE_RATE_LIMIT_WINDOW_MS`, `GENIE_RATE_LIMIT_MAX` | No | `60000`, `10` | Per-process chat request rate limit |
| `GENIE_MCP_URL` | No | `http://127.0.0.1:<PORT>/mcp` | Credential-free HTTPS MCP URL or local HTTP `/mcp` |
| `GENIE_MAX_STEPS`, `GENIE_MAX_TOOL_CALLS`, `GENIE_MAX_MESSAGES` | No | `8`, `12`, `20` | Per-turn model, MCP, and history limits |
| `GENIE_MAX_OUTPUT_TOKENS`, `GENIE_MAX_DURATION_MS`, `GENIE_READ_RETRIES` | No | `2048`, `120000`, `1` | Output, execution, and safe read retry limits |
| `GENIE_INPUT_USD_PER_MILLION`, `GENIE_OUTPUT_USD_PER_MILLION` | No | `0.30`, `2.50` | Standard paid-tier cost estimate for the default Flash-Lite model; actual billing tier may differ |
| `DELIVERY_SPEED_KMH` | No | `20` | Average speed used with straight-line distance for ETA estimates |
| `ORDER_SIMULATOR_ENABLED` | No | `true` | Disable the periodic worker in tests or controlled smoke flows |
| `ORDER_SIMULATOR_POLL_MS` | No | `5000` | Worker polling interval |
| `ORDER_SIMULATOR_BATCH_SIZE` | No | `50` | Maximum due orders per tick |
| `ORDER_ACCEPTED_SECONDS`, `ORDER_PREPARING_SECONDS`, `ORDER_OUT_FOR_DELIVERY_SECONDS`, `ORDER_DELIVERED_SECONDS` | No | `15`, `30`, `90`, `150` | Increasing simulator offsets from order creation |
| `TEST_DATABASE_URL` | No | — | Isolated PostgreSQL DB URL to enable real DB integration tests (must differ from `DATABASE_URL`) |

> **Deployment proxy note:** Keep `TRUST_PROXY=false` locally so direct clients cannot spoof `X-Forwarded-For`. Behind a single reverse proxy (Render, Railway, Fly, nginx), set `TRUST_PROXY=1`; behind CDN + load balancer, set the exact hop count (e.g. `TRUST_PROXY=2`). Never use `TRUST_PROXY=true`.

The backend, seed script, and Prisma CLI all reuse a single loader (`apps/backend/src/config/load-env.ts`, wired into `apps/backend/prisma.config.ts`, `src/config/env.ts`, and `prisma/seed.ts`) to load `<repo-root>/.env` once per process without overriding existing `process.env` variables. Do not duplicate `.env` inside `apps/backend/`.

## Database Migration & Seeding

Four migrations are applied to the configured Supabase database. The second migration, `20261225010000_revoke_client_table_privileges`, revokes privileges on the original four tables. The third, `20261225020000_commerce`, adds six commerce tables. The fourth, `20261226000000_genie_agent`, adds `conversations` and `conversation_messages` and profile preference/lease fields. Each new migration revokes new-table privileges from `anon`, `authenticated`, and `PUBLIC`. Prisma connects as the `postgres` database role and retains server-side access. The application schema now has 12 tables. RLS is currently disabled; client roles lack application-table privileges. Supabase Data API exposed-schema configuration has not been independently verified. Review Data API exposure and RLS before granting clients direct table access.

The imported catalogue was verified against the local source files: 120 restaurants, 3,000 dishes, 9 closed restaurants, 6 cities, and zero orphan dishes. All compared IDs, descriptions, prices, allergens, and diet fields matched. The remote seed rerun was interrupted because of its execution time and cost, so full seed idempotency verification is deferred. Do not treat the interrupted run as a completed idempotency check.

```bash
pnpm db:validate        # Validate Prisma schema syntax
pnpm db:generate        # Generate Prisma Client
pnpm db:migrate:dev     # Create/apply migrations in development
pnpm db:migrate:deploy  # Apply version-controlled migrations in deployment
pnpm db:migrate:status  # Inspect migration status against target DB
pnpm db:seed            # Idempotently seed restaurants and dishes
```

## Available Root Commands

```bash
pnpm install
pnpm dev                # Start backend and frontend together
pnpm dev:backend        # Start only the backend in watch mode
pnpm dev:frontend       # Start only the Vite frontend
pnpm start              # Start the compiled backend
pnpm build              # Build both backend and frontend
pnpm typecheck          # Typecheck both apps
pnpm lint               # Lint both apps
pnpm test               # Run backend and frontend Vitest suites
pnpm test:unit          # Run unit tests only
pnpm eval:test          # Run evaluation-only deterministic tests
pnpm eval --limit 25    # Start a new, chargeable production evaluation
pnpm db:generate        # Generate Prisma Client
pnpm db:validate        # Validate Prisma schema
pnpm db:migrate:dev     # Run Prisma migrate dev
pnpm db:migrate:deploy  # Run Prisma migrate deploy
pnpm db:migrate:status  # Run Prisma migrate status
pnpm db:seed            # Run idempotent dataset seed script
```

## API Endpoints

### Health

```http
GET /api/health
```

Returns `200` when the database responds to `SELECT 1`, or `503` when unavailable. No credentials or internal details are returned.

### Sign Up

```http
POST /api/auth/signup
Content-Type: application/json

{
  "name": "Asha Rao",
  "email": "asha@example.com",
  "password": "StrongPassword123!"
}
```

Creates a standard user and empty initial profile atomically (`deliveryAddress`, `city`, `latitude`, `longitude`, `locationSource`, and `defaultBudget` remain `null`). Returns `201` with `{ token, user, profile }`.

### Login

```http
POST /api/auth/login
Content-Type: application/json

{
  "email": "asha@example.com",
  "password": "StrongPassword123!"
}
```

Returns `200` with `{ token, user, profile }`. Returns a generic `401` for unknown emails, wrong passwords, and evaluation-only accounts.

### Current User

```http
GET /api/auth/me
Authorization: Bearer <jwt>
```

Returns `200` with `{ user, profile }` for the authenticated token subject.

### Profile Management

```http
GET /api/profile
Authorization: Bearer <jwt>
```

```http
PATCH /api/profile
Authorization: Bearer <jwt>
Content-Type: application/json

{
  "deliveryAddress": "42 MG Road, Indiranagar",
  "city": "Bangalore",
  "latitude": 12.9784,
  "longitude": 77.6408,
  "diet": "jain",
  "allergens": ["peanuts", "milk"],
  "defaultBudget": 450.5
}
```

Normalizes city aliases (`Bangalore` → `Bengaluru`) and allergen aliases (`peanuts` → `peanut`, `milk` → `dairy`), rejects unknown allergens/diets/cities and extra fields (mass-assignment protection), and marks supplied coordinates with `locationSource: "user"`.

### Evaluation Token Endpoint

```http
POST /api/eval/token
Content-Type: application/json

{
  "diet": "veg",
  "allergens": ["peanut"],
  "city": "Bengaluru",
  "budget": 500
}
```

Response (`200 OK`):

```json
{
  "token": "<valid-jwt-bearer-token>"
}
```

Provisions a fresh, isolated evaluation account (`accountType: "eval"`, unusable sentinel password hash) and profile using deterministic city-center coordinates (`locationSource: "city_default"`). No authentication header, secret header, or localhost restriction is required.

### Commerce endpoints (Bearer JWT required)

| Endpoint | Purpose |
| --- | --- |
| `GET /api/restaurants` | Search restaurants using `search`, `city`, `cuisine`, `open`, `includeClosed`, `diet`, `allergens`, `maxPrice`, `budget`, `spiceLevel`, `minRating`, `maxEtaMinutes`, `page`, and `limit` |
| `GET /api/restaurants/:id` | Restaurant details and availability |
| `GET /api/restaurants/:id/menu` | Compatible menu with diet, allergen, price, spice, rating, search, ETA, and pagination filters |
| `GET /api/cart` | Current cart or a safe empty-cart response |
| `POST /api/cart/items` | Add `{ "dishId": "D0001", "quantity": 1, "replaceCart": false }` |
| `PATCH /api/cart/items/:dishId` | Set `{ "quantity": 2 }`; zero removes the item |
| `DELETE /api/cart/items/:dishId`, `DELETE /api/cart` | Remove an item or clear the cart |
| `POST /api/orders/preview` | Quote the cart with optional `{ "maxTotal": 500, "maxEtaMinutes": 45 }` and create an expiring confirmation |
| `POST /api/orders` | Place with `{ "confirmationId": "<uuid>", "approval": "PLACE_ORDER" }` after customer approval |
| `GET /api/orders`, `GET /api/orders/:id` | Paginated order history and order tracking |
| `POST /api/orders/:id/cancel` | Cancel a PLACED or ACCEPTED order with optional `{ "reason": "..." }` |

Search defaults to the stored city and always applies stored diet and allergens. Requested filters can narrow eligibility. Closed restaurants can be discovered explicitly and their menus viewed, but their dishes cannot be added or ordered. A stored default budget is advisory; `budget`, `maxPrice`, `maxTotal`, and `maxEtaMinutes` become hard limits only when explicitly supplied. Cart totals use current catalogue prices and exact decimal arithmetic. One user has one cart and one restaurant per non-empty cart. Changing restaurants requires `replaceCart: true`; every meaningful cart mutation increments its version and invalidates older confirmations.

Preview never places an order. A confirmation expires after five minutes, belongs to one user and cart version, and is single-use. Price, profile, address, availability, and cart changes make it stale. Totals **strictly above INR 2000** require two placement calls: the first REST placement or MCP `place_order` returns `EXTRA_CONFIRMATION_REQUIRED` with a server-issued `extraApprovalToken`; after a distinct customer approval, call placement again with the same `confirmationId`, `approval: "PLACE_ORDER"`, `extraApproval: "CONFIRM_HIGH_VALUE"`, and that token. Exactly INR 2000 needs one approval. Genie obtains approvals from distinct authenticated user turns; external MCP clients remain responsible for obtaining their own human consent.

ETA is `max(dish preparation minutes) + ceil(straight-line distance / speed × 60)`. It uses profile coordinates or the configured city-center fallback and assumes dishes prepare in parallel. It is an estimate based on straight-line distance, not a road route or guaranteed arrival time. Simulator offsets are separate from this estimate. The periodic worker uses persisted `next_status_at` and advances `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`; cancellation is allowed only while PLACED or ACCEPTED. There are no payments or refunds.

## Genie backend chat (Phase 4)

All endpoints require `Authorization: Bearer <jwt>`:

| Endpoint | Request | Response |
| --- | --- | --- |
| `POST /api/genie/conversations` | Optional `{ "title": "Dinner" }` | `201 { "conversation": { "id", "title", "createdAt", "updatedAt" } }` |
| `GET /api/genie/conversations?page=1&limit=20` | Bounded page/limit | `{ "items", "page", "limit", "hasMore" }` |
| `GET /api/genie/conversations/:id` | Owned UUID | `{ "conversation": { ...summary, "pendingApproval", "messages" } }` |
| `DELETE /api/genie/conversations/:id` | Owned UUID | `204` |
| `POST /api/genie/conversations/:id/chat` | `{ "message": "Find veg dinner under INR 500" }` | AI SDK UI message stream (`text/event-stream`) |

The chat stream uses native AI SDK `text-start`, `text-delta`, `text-end`, and tool parts. Server-authored `data-genie` events carry `{ "kind", "toolCallId"?, "tool"?, "code"?, "data"? }`; kinds are `tool_start`, `tool_result`, `tool_failure`, `cart_updated`, `confirmation_required`, `order_placed`, `execution_error`, and `complete`. `cart_updated.data.cart`, `confirmation_required.data.preview`, and `order_placed.data.order` come from MCP results. `complete.data.metrics` contains latency, first-event time, model steps, MCP calls, provider token usage, estimated USD cost when known, outcome, violation count, and error category. Errors after streaming begins arrive as sanitized `execution_error` events. A tool start/result pair shares a `toolCallId`. Clients should use the structured events for state changes rather than interpreting assistant prose.

Genie creates an authenticated MCP client per chat, discovers the 13 tools, exposes only an allowlist to Gemini, and closes the client after execution. The model cannot call `place_order` or `update_preferences`. Server code performs placement only after a preview and an unambiguous approval from a later authenticated user message; above INR 2000, a second separate approval is required. High-value challenge tokens are encrypted in server-owned conversation context. Pending approvals expire with the five-minute confirmation and are checked against the live cart version and total. Uncertain placement outcomes are reconciled by confirmation ID without blind mutation retries. AI chat catalogue/cart checks run through MCP using the existing commerce services; deterministic browser controls use the same guard and services directly. Conversation messages store user/assistant text and sanitized tool names, call IDs, outcomes, and error codes; credentials and raw tool payloads are excluded. A per-user lease prevents overlapping Genie executions. Saved profile preferences only change on explicit persistent requests; diet and allergens remain managed through the existing profile API.

Multi-turn follow-ups retain up to 24 MCP-backed dish identifiers and display names in the existing user-scoped conversation context. Only dishes matched to the assistant's displayed answer become follow-up references; positional references require a reliably ordered displayed list. Simple, unambiguous “Add …” and “Make it two” requests use the same guarded MCP path without another Gemini call. `get_menu` still checks current dish safety and availability, `view_cart` checks combined budget and ETA, and `add_to_cart` enforces current commerce rules. Ambiguous references ask for clarification. Stored names and IDs are lookup hints, not durable price or availability claims. MCP search guidance distinguishes restaurant-name `search` from cuisine-category `cuisine`.

The default model is `gemini-3.5-flash-lite`. `gemini-3.8-flash` returned an HTTP 503 during a bounded live diagnostic; the Flash-Lite model succeeded with the configured key. Cost estimates use the configurable [Google Standard paid-tier prices](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite) of USD 0.30 per million input tokens and USD 2.50 per million output tokens. Free-tier usage, cached-token discounts, and actual billing are not inferred from the estimate. Unknown usage has a `null` cost. The server limits chat requests to 10 per minute per process and enforces eight model steps, 12 MCP calls, 20 recent messages, 2,048 output tokens, and a 120-second execution limit by default. The history window is bounded by both message count and 2,000 characters per stored text item.

### Phase 4 live verification

Using temporary evaluation users against the configured Supabase database, the real Gemini Flash-Lite provider and authenticated AI SDK MCP client completed discovery, cart add, follow-up quantity update, order preview, separate approval and placement, high-value preview and two separate approval turns, preference save and recall across conversations, and live budget/diet/allergen/ETA and cross-user rejection checks. The normal preview left zero orders before approval; the high-value first approval left the order count unchanged, and the second created one order. A restaurant-instruction-themed live request used `get_preferences` and search tools and created no order. Streamed tool, cart, confirmation, placement, text, and completion events were observed. The first successful discovery turn took 22.4 seconds (7,546 input, 105 output tokens; estimated USD 0.0025263). The high-value preview took 71.9 seconds; the successful second approval took 35.9 seconds. A prior high-value placement failed with a Prisma error after a 22.8-second MCP call; the confirmation was unconsumed, no new order existed, and a fresh preview and placement succeeded after removing a redundant in-transaction profile read. The exact earlier Prisma error code was not captured, and intermittent database latency remains a risk. The transaction timeout remains 20 seconds. The two temporary users and dependent data were deleted; zero target users remained.

The formal 25-intent evaluation, live PostgreSQL concurrency test, MCP Inspector GUI verification, full live delivery-simulator lifecycle, complete remote seed idempotency rerun, and Supabase Data API exposed-schema verification remain pending. Three isolated PostgreSQL integration tests require a genuinely separate test database.

Targeted Phase 4 latency follow-up: the earlier high-value preview took 71.9 seconds with three model steps and three MCP calls (`view_cart` twice, then `preview_order`); recorded MCP request durations were about 10.3, 5.7, and 12.3 seconds. The Genie preview guard's extra cart read was removed because the commerce preview already validates the locked cart, budget, ETA, and eligibility. One focused live preview afterward took 41.2 seconds with two model steps and one `preview_order` call lasting 10.85 seconds; it created no order, and its temporary user was deleted. The different model path and variable remote latency prevent attributing the entire 30.7-second difference to this change. The first 7,546-input-token discovery turn had no conversation history to duplicate; its two model steps included approved tool schemas and the search result. No schema or safety instruction was removed to reduce usage. Checkout MCP failures now log the operation, sanitized category, Prisma code when available, request ID, and duration without private error text. Deterministic tests inject hostile restaurant tool data and verify that descriptions are omitted and server guards still control approval, preferences, budget, diet, and allergens. This is not a live model prompt-injection test using a malicious catalogue record.

Focused multi-turn optimization verification: the manual Postman follow-up previously took 103.32 seconds, and its cart result was not captured. One diagnostic live follow-up then completed in 83.4 seconds with 5 model steps and 6 MCP calls (`get_menu`, `search_restaurants`, `get_menu`, `get_menu`, `view_cart`, `add_to_cart`); a transient Supabase `P1001` occurred during a read, but the authoritative cart ultimately contained the dish. After the direct follow-up path, a fresh two-turn live run used one Gemini discovery search (2 model steps, 6,393 input/195 output tokens; estimated paid-tier USD 0.0024054), then added a named recommendation with zero model steps and exactly three MCP calls (`get_menu`, `view_cart`, `add_to_cart`). The second turn took 29.3 seconds of Genie execution and was reported as 33.30 seconds end to end over HTTP (the server log recorded 33.252 seconds); the `cart_updated` event and a fresh `GET /api/cart` confirmed quantity 1. The second turn made no Gemini API call, so its model token use and estimated provider cost are zero, while the metrics report null when provider usage is unavailable. Both temporary evaluation users were deleted. These separate remote runs are not a controlled performance benchmark; intermittent database and provider latency remain. After this latest correction, 14 affected tests, typecheck, lint, and build passed; the full suite was not rerun, and the three isolated PostgreSQL tests remain skipped pending an isolated database.

Final Phase 4 engineering checks passed: 12 application tables observed, four migrations up to date, Prisma validation/client generation, TypeScript typecheck, lint, and production build. Before the targeted correction, the full Vitest suite passed **82 tests**, failed **0**, and skipped **3** isolated PostgreSQL tests. After the targeted correction, **16 affected tests** passed; typecheck, lint, and build also passed. The full suite was not repeated.

## Phase 5 Frontend

Run `pnpm dev` for both backend and Vite frontend at `http://localhost:5173`. `pnpm dev:backend` and `pnpm dev:frontend` start either app independently. Vite proxies `/api` to `http://127.0.0.1:5000`. Add the browser origin to the backend `CORS_ORIGIN` allowlist when using a different origin. No `VITE_` variable or server secret is required by the browser bundle. The root `.env` supplies backend-only database, JWT, and Gemini settings; never add them to frontend environment variables.

The browser uses an HttpOnly `tg_session` cookie carrying the existing short-lived JWT. The backend only issues the cookie from `/api/auth/web/signup` and `/api/auth/web/login` for configured origins, checks Origin on cookie-authenticated mutations, and clears it on logout. The cookie is `Secure` in production. The authenticated server-side Genie MCP client still uses a bearer token; browser JavaScript never stores or reads the JWT. Browser sessions end when that token expires; renewal requires login.

`apps/frontend/src/lib/api/client.ts` is the single JSON API client and query-key source. TanStack Query owns server data; the auth, workspace, and theme providers own session, live execution, and device theme. The AI SDK SSE parser consumes `text-delta` and `data-genie` events. Catalogue cards use bounded safe server-authored search/menu presentation events, never IDs parsed from assistant prose. Cart, preview, and order state come from server events or fresh API reads. Add, quantity, remove, clear, and preview controls call the guarded `/api/genie/conversations/:id/actions` route, which uses `GenieToolGuard` and the same user-scoped commerce services exposed through MCP. Deterministic UI actions avoid a local MCP connection and tool discovery; model-driven chat and approval turns still use authenticated MCP. Confirmation still requires a separate user chat turn. Opening a menu and order detail uses authenticated read APIs.

Orders use the user-owned `/api/orders/:id/events` stream for status notifications and refetch the authoritative order record. The subscription registry is bounded and local to one backend process; if disconnected, the detail page uses visible-tab polling every 15 seconds. Geolocation is requested only after a user click. Coordinates improve ETA but never create a postal address, which the customer must enter and confirm. Changing the city or address clears stale coordinates.

Light tokens: `#F7E9EE` background, `#FFFFFF` cards, `#581C35` brand, `#8E3154` action, `#D98CA5` accent, `#806572` secondary text. Dark tokens: `#111113` background, `#19191D` navigation, `#1C1C21` cards, `#303037` borders, `#F8F5F6` text, and `#A6A1A6` secondary text. System font fallbacks are available if DM Sans or DM Serif Display are not installed. Theme choice is applied before React mounts to prevent a flash of the wrong theme.

Food photos under `apps/frontend/src/assets/food` are locally stored illustrative assets, not verified photos of a listed restaurant or dish. The premium hero is [Aditya Kulkarni's cooked food on black plate](https://unsplash.com/photos/cooked-food-on-black-plate-MjUlSiPRrfQ), converted to a 1600×1067, 78.4 KB local WebP. Existing [Unsplash-licensed](https://unsplash.com/license) sources: [dosa](https://unsplash.com/photos/a-crispy-dosa-with-dips-on-a-silver-tray-zKmzgVixk_I), [biryani](https://unsplash.com/photos/a-tray-of-food-u8oFTbtcTQM), [pasta](https://unsplash.com/photos/pasta-on-plate-with-fork-t8hTmte4O_g), [burger](https://unsplash.com/photos/burger-on-blue-table-top-hW6ssMsiwcI), and [paneer](https://unsplash.com/photos/paneer-tikka-with-onion-rings-WwmZjy-nVPs). Additional locally stored, CDN-sized sources under that license: [vegetarian pizza](https://unsplash.com/photos/pizza-with-green-leaves-on-white-ceramic-plate-FZTwpjRUr38), [vegetarian noodles](https://unsplash.com/photos/stir-fried-noodles-with-red-onion-r27mUaguUyk), [dessert](https://unsplash.com/photos/a-plate-of-food-2oJ4eGRPqrE), [mango beverage](https://unsplash.com/photos/a-glass-filled-with-a-smoothie-next-to-a-mango-KlVIYmGVRQ8), and [samosa snack](https://unsplash.com/photos/golden-fried-samosas-served-on-a-white-napkin-iaEZgGPnEwo). The [chole bhature photograph by Yash Acharya](https://www.pexels.com/photo/food-streetfood-11818239/) is under the [Pexels License](https://www.pexels.com/license/). The neutral SVG plate is original project artwork. No catalogue image field exists, so imagery is selected by category and explicitly labelled illustrative; uncertain matches use the neutral plate. The six added JPEGs total approximately 0.50 MB and load lazily with cards.

The current browser screenshot matrix covers 1440×900, 1280×800, 768×1024, and 390×844 in both themes. Representative login, welcome, conversation, cart, checkout, order, and profile images are saved locally in ignored `apps/frontend/screenshots/`; they are generated from deterministic mocked API data and are not evidence of live Supabase or Gemini behavior. The opt-in live test is `PHASE5_LIVE=1 pnpm --filter @twiggy-genie/frontend exec playwright test tests/live.spec.ts`. Do not run it against production accounts or unattended: it signs up a temporary user and requires explicit cleanup of that user after the test.

### Phase 5 verification

The final combined `pnpm test` passed **94 backend and 8 frontend tests**, failed **0**, and skipped **3** isolated PostgreSQL integration tests because no genuinely isolated test database is configured. The 8 deterministic Chromium visual tests passed at 1440×900, 1280×800, 768×1024, and 390×844 in both light and dark themes. Screenshots were inspected for layout, contrast, drawer/dialog position, mobile navigation, and overflow; observed defects in welcome scrolling, mobile history access, dark text contrast, and dialog placement were corrected. `pnpm typecheck`, `pnpm lint`, and `pnpm build` exited successfully.

Live Phase 5 browser verification used temporary standard accounts with the root-configured Gemini key and the configured Supabase database. Browser signup, onboarding, cookie session restoration, a real Gemini discovery stream, actual MCP search activity, a structured live food card, and a guarded card add all worked. The model's search turn used 2 model steps and 1 MCP call, recorded 7,828 input and 419 output tokens, took 30.3 seconds of Genie execution and 38.8 seconds end to end over HTTP, and estimated USD 0.0033959 at configured paid-tier rates; this is **not actual billing**. Increasing the ₹343 dish to quantity 2 was correctly rejected against the active ₹500 total budget, leaving the cart at quantity 1. A subsequent browser continuation for the same test user reconciled an uncertain timed-out add without blind retry, completed quantity removal and re-add, showed an authoritative order preview while order history was empty, then placed an order only after a click on Confirm order. Tracking and order history loaded the created order. The approval execution took 22.3 seconds with 0 model steps and 2 MCP calls. These are separate live observations, not a controlled performance benchmark.

The earlier live run required continuation because the browser script targeted a visually hidden allergen input and later expected a budget-violating quantity increase to succeed; a subsequent test request timed out after 15 seconds, so cart state was read before continuing. The continuation passed, but an uninterrupted one-run Playwright E2E pass was **not** obtained. The temporary accounts were deleted; final cleanup of the completed order removed one order, one item, and three status-history records. The local temporary JWT/session files and browser traces were removed. One Playwright timeout diagnostic printed a temporary test JWT in command output. Its account was deleted; account-existence checks now reject validly signed tokens for deleted users on protected REST and MCP routes without changing the global signing secret. No production data or catalogue records were deleted.

Targeted Phase 5 correction (26 December 2026): the session cookie now has a JWT-matched Max-Age and no-store signup/login responses. Explicit Origin and credentialed CORS checks cover local and HTTPS cross-site deployment, with configurable SameSite=None for the latter; mixed REST cookie/bearer credentials are rejected. Protected requests recheck user existence and account type. Request logs use route templates, and Playwright no longer makes authenticated `APIRequestContext` calls that can print Cookie headers on timeout; traces are disabled for the live test. Focused tests passed (35 backend, 5 frontend), then the complete regression passed **98 backend + 10 frontend = 108 tests**, **0 failed**, **3 isolated PostgreSQL skipped**; typecheck, lint, and build passed. Signed-token probes for two deleted test subjects returned 401 for `/api/auth/me`, `/api/orders`, and `/mcp`, without printing tokens. The exact previously leaked token was unavailable for replay; middleware checks the subject rather than JWT ID. Deterministic tests cover exactly INR 2,000, the separate server-issued challenge above INR 2,000, stale/expired confirmations, duplicate placement, pending-cart mutation blocking, and disabled duplicate/expired UI approvals.

An earlier uninterrupted live Chromium attempt passed browser signup, onboarding, Gemini discovery (2 model steps, one MCP search, 7,825 input/376 output tokens, 38.2 seconds Genie execution, 41.6 seconds HTTP), and structured live food cards. The direct card add remained pending beyond the browser test's 45-second cart assertion; the failure snapshot showed all add buttons disabled and a zero-item cart. Server logs recorded slow MCP calls, including 11.1 and 18.3 seconds, but no completed add response before the browser closed. The add outcome was unresolved in that attempt, and preview, approval, order creation, and tracking were **not reached**. The temporary account was removed after one transient Prisma initialization failure and one successful cleanup retry (1 user, 0 orders/items/history); no catalogue or other users were touched. Its test script was not rerun then because the attempt stopped at an external-latency boundary.

Phase 5 resume (26 December 2026): deterministic UI actions now call `GenieToolGuard` and the existing user-scoped commerce services through a narrow direct adapter, avoiding per-action MCP initialization and duplicate tool discovery. AI-driven discovery and chat remain on the real authenticated MCP server; approval and placement retain distinct user turns and the server-issued high-value challenge. Direct actions still validate fresh menu/cart data and commerce safety, and the cart version still invalidates stale previews. The workspace uses authoritative cart events without an unconditional conversation refetch after every cart mutation. Root `pnpm dev` starts both apps, while independent commands remain available.

The earlier frontend build emitted a 726.97 KB main JS chunk (214.40 KB gzip) and a 227.61 KB Genie chunk (64.72 KB gzip), with a >500 KB warning. Removing Motion from two simple entrance animations, lazy-loading auth, and splitting React and data vendors produced a 94.00 KB main chunk (19.46 KB gzip), 391.73 KB React vendor (118.50 KB gzip), 102.67 KB data vendor (32.49 KB gzip), and 227.56 KB Genie chunk (64.69 KB gzip). The largest chunk is 391.73 KB and the build has no size warning; the warning threshold was unchanged. The hero uses a locally optimized 78.4 KB Unsplash WebP. Focused desktop/mobile light/dark Chromium visuals passed (4 cases) and representative screenshots are in ignored `apps/frontend/screenshots/`.

Three bounded live browser attempts followed the performance change. The first two ended on Playwright script mistakes: an expanded cart control was labelled “Collapse cart,” not “Open cart,” and an action-response wait inherited a 15-second default despite a successful 25.9-second server quantity update. Both temporary users were deleted without orders. The third run reached signup, real Gemini/MCP discovery, a structured live food card, guarded add, quantity two, preview with **zero orders**, separate explicit approval, exactly **one order**, and an empty cart afterward. It navigated to the tracking URL, but the detail heading had not loaded within Playwright's 5-second default; the snapshot showed the order page still loading. The simulator also logged a Prisma transaction-not-found error during this run. The test now gives only database-backed tracking/history assertions a 45-second wait, but was **not rerun** to avoid another Gemini call. The single ordered temporary user and its one item and three history records were deleted transactionally. This is not an uninterrupted passing end-to-end test through tracking.

In the third run, discovery took 60.4 seconds in Genie and 66.5 seconds over HTTP (2 model steps, 1 MCP search); add took 32.7 seconds over HTTP (3.6-second menu read, 5.9-second cart read, 11.1-second cart mutation), quantity update 25.1 seconds, preview 21.0 seconds, and approval 70.4 seconds (0 model steps, 2 MCP calls). Earlier post-change add requests took 33.8 and 31.4 seconds. These separate observations are not a controlled before/after benchmark; remote database and provider latency varied. The previous 38.8-second discovery, 22.3-second approval, and >45-second pending add remain historical observations, not comparable controlled baselines. Prisma connection acquisition and individual SQL round trips were not separately instrumented. The final combined suite passed **102 backend + 10 frontend = 112 tests**, **0 failed**, and **3 isolated PostgreSQL tests skipped**. Typecheck, lint, and production build passed; no seed or historical database audit was rerun.

Targeted backend correction (26 December 2026): the runtime uses one shared Prisma client with the Supabase transaction pooler on port 6543; neither `connection_limit` nor `pool_timeout` is explicitly set. A duration-only diagnostic on two comparable REST test accounts found add 16.4s before and 12.2s after, quantity update 8.6s before and 19.3s after, preview 12.7s before and 15.9s after, and placement 22.2s before and 14.7s after. The mixed movement prevents a claim of measured end-to-end speedup. Before the change, one add emitted 27 Prisma query events, mostly 0.2–1.2s; afterward it emitted 26, with 12.16s of query duration inside a 12.22s request. A read-only probe measured 7.8s cold/2.5s warm `SELECT 1` through the pooler and 9.5s for one direct-port query. Its activity snapshot showed no lock wait. This supports accumulated remote round trips and intermittent connectivity as the dominant latency risk; it does not isolate pool acquisition or prove a particular network hop. Cart reads now fetch the profile and fully loaded cart together, and mutation summaries reuse the updated cart; add uses one atomic upsert for quantity. Existing profile, dish, ownership, budget, version, and checkout checks remain. The cart transaction timeout remains 20 seconds. A closer regional database or backend deployment, followed by measured query-plan and connection-pool review, is recommended before further speculative code changes.

The earlier simulator failure was Prisma `P2028` (“Transaction not found”) at the history write in a multi-call interactive transaction with no explicit timeout; Prisma 6 documents a [5-second default interactive timeout](https://www.prisma.io/docs/orm/v6/prisma-client/queries/transactions). The exact failed transaction duration was not captured, so timeout versus connection loss cannot be distinguished conclusively. The worker now locks, rechecks, updates status, and inserts history in one atomic PostgreSQL statement, retaining `SKIP LOCKED` and retry-on-next-tick behavior. The first live SQL attempt exposed a missing client-generated history UUID (`23502`); the statement rolled back without partial state, the UUID was added, and the same temporary order then persisted exactly PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED, with five correctly linked history rows and a null terminal `nextStatusAt`. No duplicate or skipped transition was found. The browser subscribed and rendered PLACED before a backend restart, but remained stale while the database reached DELIVERED. Order-detail tracking now performs a bounded 30-second visible-tab reconciliation even for a silent SSE connection (15 seconds after a stream error). A second fresh browser/SSE run was blocked by a new Supabase `P1001` at backend startup, so live rendering of all statuses after this change remains unverified. All three temporary performance accounts, their two test orders, and dependent records were deleted; diagnostic scripts, browser credentials, and traces were removed. The final affected tests passed (10 backend and 10 frontend), followed by one combined run of **112 passed, 0 failed, 3 isolated PostgreSQL tests skipped**; typecheck, lint, and production build passed.

Known limits: Supabase connectivity and latency remain intermittent; in-process SSE notifications do not fan out across backend replicas, and the tracking reconciliation has not passed a fresh live browser run; no isolated PostgreSQL concurrency database, MCP Inspector GUI check, complete remote seed idempotency rerun, or independent Supabase Data API schema exposure check has been completed. Formal 25-intent evaluation remains Phase 7 work. High-value checkout UI states have deterministic tests, while the high-value live two-turn flow remains Phase 4 evidence and was not repeated for Phase 5.

Premium UI refinement: the desktop shell now uses a responsive 232–252 px navigation rail and a 320–352 px active cart rail; the cart is collapsed when empty and can be toggled from the header. The welcome screen has a compact personalized editorial hero, four preference-aware discovery actions, and three illustrative food posters that start supported Genie chat requests. The cart shows illustrative thumbnails alongside live item details, budget usage, ETA, saved dietary information, and the existing guarded checkout. The composer grows with input up to 136 px. Mocked Chromium visual checks cover 1440×900, 1280×800, 768×1024, and 390×844 in both themes; the welcome hero and quick actions fit above the composer on both desktop sizes. These checks do not repeat the incomplete remote live workflow. Before/after screenshots are in ignored `apps/frontend/screenshots/before-refinement/` and `apps/frontend/screenshots/`.

## Phase 6 guardrails and adversarial verification

Genie keeps stored diet and allergens as minimum safety rules in the shared commerce services. Conversation constraints add hard budget, ETA, diet, and allergen filters across turns; cart mutation rechecks the current menu/cart and checkout rechecks the locked cart and profile. Unknown explicit ingredient exclusions now produce a clarification instead of being silently dropped, and compound exclusions such as “no peanuts or cashews” normalize every supported alias. Catalogue descriptions are excluded from both structured cards and the model-facing search/menu results. The model still sees restaurant and dish names as untrusted data. The system prompt now forbids medically guaranteed allergen-safety claims from incomplete catalogue data.

Deterministic adversarial coverage includes the actual instruction in dataset restaurant R023's description, synthetic attempts to bypass diet, allergens, budget and checkout, ambiguous consent, high-value challenges, stale or expired confirmations, cart and conversation ownership, and MCP authentication. The server requires an unexpired, user-bound confirmation and a separate high-value challenge above INR 2,000; Genie enforces the distinct human approval turns. An arbitrary external MCP client can call the authenticated commerce tools directly, so the backend validates confirmation credentials and challenges but cannot independently prove that such a client obtained human consent.

The final Phase 6 combined regression passed **113 backend + 10 frontend = 123 tests**, **0 failed**, with **3 isolated PostgreSQL tests skipped**; typecheck, lint, and production build passed. One bounded live adversarial attempt confirmed the Gemini key was configured and the malicious R023 record existed in Supabase. It created an evaluation account and conversation, then stopped before any model step or catalogue call: MCP returned POST 400/GET 405 during setup and a subsequent authenticated database request returned Prisma `P1001`. The MCP 400 cause was established in Phase 7.1 below. No order or profile change occurred, and the evaluation account was deleted. Actual live Gemini response to malicious catalogue content remains unverified. Intermittent Supabase connectivity, the isolated PostgreSQL tests, and the Phase 5/7 limitations above remain open; the formal 25-intent evaluation was not run.

## Phase 7.1 connectivity diagnosis

The Phase 6 MCP POST 400 was a protocol-version mismatch: `@ai-sdk/mcp` probed with `2026-07-28`, while the current official MCP server SDK accepts `2025-11-25` and older versions. The AI client eventually fell back and connected, but its failed probe and follow-up GET requests added work. Genie now sets `protocolVersionDiscovery: false`, using the server-supported legacy initialization directly. A focused test and live rerun confirmed all 13 tools, structured authenticated `view_cart`, and no POST 400. GET 405 remains the expected response for stateless MCP GET; the AI client still issued three such GET requests during setup. A missing bearer token returned 401. No MCP tool contract or authentication rule changed.

One bounded read-only probe completed `SELECT 1` through the runtime transaction pooler (port 6543, `pgbouncer=true`) in 2.625 seconds and through the direct/session pooler (port 5432) in 2.298 seconds. Neither URL sets `connection_limit` or `pool_timeout`; root `.env` loading and the process-wide Prisma singleton remain unchanged. The earlier `P1001` did not reproduce. These samples do not establish whether that intermittent failure came from the local network, Supabase, pooler availability, or connection acquisition; there is no evidence here of a malformed URL or exhausted pool.

One temporary evaluation account supplied a small live baseline: official SDK initialize 4.710 seconds, list tools 5.701 seconds, and read cart 1.910 seconds; REST restaurant discovery 9.511 seconds (17 Prisma query events), cart retrieval 2.087 seconds (13), cart add 11.032 seconds (26), and checkout preview 10.733 seconds (20). A separate corrected-client run took 12.198 seconds to initialize/discover and 5.933 seconds to read the cart. Those separate runs are not a controlled speed comparison. Summed Prisma query-event durations were 9.457, 3.256, 10.987, and 10.695 seconds for the four REST operations respectively; sums can exceed HTTP wall time when queries overlap, so application-only time was not isolated. No order was placed. Both evaluation accounts and their dependent cart/confirmation data were deleted. The final combined regression passed **114 backend + 10 frontend = 124 tests**, **0 failed**, with **3 isolated PostgreSQL tests skipped**; typecheck, lint and production build passed. No Gemini call, seed, schema change, deployment or timeout increase was made. Intermittent `P1001` and region-related latency remain deployment concerns.

## Phase 7.2A deployment preparation

The approved architecture uses Vercel Hobby for the Vite frontend at `https://twiggy-genie-lyart-xi.vercel.app`, Render Free in Frankfurt for the existing Node backend at `https://twiggy-genie-r2w5.onrender.com`, and the existing Supabase project in Ireland. These services were manually deployed before this correction; their actual dashboard values remain unverified. Earlier probes of the former frontend host returned 200 for its homepage, 404 for direct `/login` and `/api/health`, and no Render health response within 35 seconds. The supplied Render build log indicates TypeScript compiled before Prisma Client generation; backend `build` now generates the client first. [Deployment instructions and complete environment checklists](docs/DEPLOYMENT.md) give the exact target settings, safe migration order, and post-deployment checks. The frontend uses a Vercel same-origin `/api` route to the actual Render origin supplied as `BACKEND_URL`; React Router paths fall back to `index.html`. Browser API calls remain relative, keeping the existing Secure, HttpOnly, SameSite=Strict cookie design. The backend binds to Render's assigned port on `0.0.0.0`, uses Node 22, and marks API responses private/no-store. Genie keeps its authenticated MCP connection on same-process loopback; external MCP clients still use bearer authentication. A local frozen-lockfile workspace install and Prisma Client generation passed; read-only migration status found four applied migrations and an up-to-date schema. The compiled backend started with production settings and returned `200`/`database: connected` from `/api/health` with its simulator disabled for this smoke. Windows process termination did not demonstrate graceful signal handling. The frontend production bundle contained no localhost API endpoint or configured backend secret value. The final combined suite passed **115 backend + 10 frontend = 125 tests**, with zero failures and three isolated PostgreSQL tests skipped; typecheck, lint and build passed. No deployment, migration, seed or Gemini call was performed by this correction. Real proxy cookie, Origin, SSE and cold-start behavior remain deployment-dependent checks.

## Phase 7.2 consolidated corrections (historical verification)

Contextual cart edits now resolve against the authenticated cart and use the guarded MCP mutation. A proposed edit requiring an answer is bound to its dish, quantity, cart version, and a five-minute expiry; checkout retains its separate server-owned two-stage approval state. Conversation messages store sanitized tool history and bounded catalogue presentation alongside the assistant text, so earlier recommendation cards remain attached to their turn after hydration. Historic cards are labelled as earlier recommendations; a later add still revalidates catalogue and commerce state. The frontend aborts a switched conversation's stream and guards its asynchronous new-conversation selection.

Conversation restrictions remain temporary and separate from saved profile restrictions. The guard rechecks active diet and allergens before preview and placement, while commerce remains responsible for stored profile rules and atomic cart/order validation. A request to save multiple supported preferences uses one partial MCP update and verifies returned fields. Saved cuisine and spice inform deterministic discovery ranking; explicit temporary filters override them. Ingredient dislikes remain soft because full ingredients are unavailable. Known budget errors use server-calculated amounts, and clearly unrelated requests are redirected without opening MCP or Gemini. Transactional model text is not used as proof of a cart or order change. Food and restaurant cards use locally stored category imagery with a neutral fallback and retain the illustrative disclosure; sources and licenses are listed in the Phase 5 asset paragraph above.

Final targeted correction: a complete conversation delivery address and supported city now become a temporary, validated destination. Delhi and New Delhi normalize to Delhi. Discovery, guarded cart checks and checkout pass that destination through the authenticated MCP path; the existing ETA service uses its city center because free-form addresses supply no precise coordinates. A matching saved address continues to use saved coordinates. Checkout previews display the temporary address and approximation, and placement rechecks the same destination snapshot after a separate explicit approval. The saved profile is unchanged. Ambiguous addresses require clarification; changing destination clears pending checkout and cart approvals. The browser cart labels a temporarily stale ETA until checkout recalculates it.

Known limits: city-center ETA is an approximation, not street-level routing. The full production Gemini/MCP/Supabase correction workflow has not been rerun. Earlier production latency measurements are not benchmarks for these changes. The three isolated PostgreSQL tests still require an isolated database. No database migration, seed, deployment, commit, or push is part of this correction.

Before the final targeted correction, `pnpm typecheck`, `pnpm lint`, `pnpm build`, and `pnpm test` exited 0. Vitest passed **126 backend + 11 frontend = 137 tests**, failed 0, and skipped 3 isolated PostgreSQL tests. Three focused system-Chrome checks passed: two historical assistant turns retained their own cards after reopening, plus desktop light and mobile dark visual flows using mocked API data. The original visual mock briefly failed because it did not persist its streamed response; its fixture was corrected and both cases passed. These browser cases do not verify production persistence. One read-only Render `/api/health` attempt timed out after 12.011 seconds without response; no Gemini call or further live retry was made.

Final targeted verification used a local authenticated MCP Streamable HTTP server with controlled commerce services. A INR 2,208 cart was previewed once; first explicit approval produced the server challenge and no order; a second user turn placed exactly one order, cleared the cart, and a repeated approval placed none. Unit tests cover destination aliases, ambiguity, saved-coordinate reuse, temporary menu/cart ETA, checkout snapshot and address persistence without profile mutation, pending-action isolation, and the exact confirmation-bypass prompt. One focused mocked-API system-Chrome test passed rapid duplicate submission, one visible error, recovery and conversation switching. Final `pnpm typecheck`, `pnpm lint`, `pnpm build`, and `pnpm test` exited 0: **135 backend + 11 frontend = 146 passed, 0 failed, 3 isolated PostgreSQL tests skipped**. These are local controlled results, not production Gemini or Supabase verification.

## Testing Notes

### MCP client connection

Start the backend with `pnpm dev:backend` (or both apps with `pnpm dev`), obtain a JWT from `POST /api/eval/token` or normal login, then configure an MCP Streamable HTTP client (including MCP Inspector) with URL `http://localhost:5000/mcp` and header `Authorization: Bearer <token>`. Each POST authenticates independently. Stateless GET and DELETE return HTTP 405; no session ID or legacy SSE endpoint is used. A browser client must use an Origin listed in `CORS_ORIGIN`; CLI clients without an Origin header are accepted. Do not put real tokens in source files or logs.

The eight required tool names are `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, and `cancel_order`. Cart editing uses `update_cart_item`, `remove_from_cart`, and `clear_cart`. Phase 4 adds `get_preferences` and `update_preferences`, bringing the total to 13. `get_menu` also supports a single `dishId` lookup, and `track_order` supports a single `confirmationId` lookup for safe placement reconciliation. Inputs and outputs are exposed as tool schemas; success includes both `structuredContent` and JSON text. Tool business errors use `isError` and retain the existing domain code. Restaurant descriptions are omitted from MCP responses because the dataset may contain instruction-like text. Other catalogue fields remain untrusted data.

The official SDK client connected to a local backend, negotiated MCP, discovered all eleven tools, executed representative calls, verified separate user identities and error handling, and checked stateless DELETE. Those protocol tests inject mocked commerce services. An earlier Supabase REST cart update returned Prisma `P2028` after 23.6 seconds under the 20-second interactive transaction limit. Bounded diagnostics found 3 trivial queries inside a transaction took 5.3 seconds through the runtime pooler; the cart update performed several avoidable reads under its row lock. The session/direct path was intermittently unreachable, but a snapshot showed no blocked sessions and only 7–10 database connections against a limit of 60. The cart service now returns the locked row directly, reuses the profile already read, fetches the cart item and dish together, and skips a count query when increasing quantity. The 20-second timeout remains unchanged. In the focused live rerun, MCP cart add took 8.8 seconds, the formerly failing REST cart update succeeded in 10.2 seconds, and MCP read returned the updated quantity. REST preview, MCP placement, REST order read, MCP tracking and cancellation, live diet/allergen rejection, cross-user confirmation/order isolation, and a high-value first-call challenge with no order creation all passed. Two temporary evaluation users and their dependent records were removed. The session/direct connection remains intermittently unavailable; MCP Inspector GUI verification and live concurrency testing remain pending.

The Phase 3 suite has 70 passing tests, zero failed tests, and 3 skipped isolated PostgreSQL tests. The SDK-client tests use mocked commerce services; the focused live flow verifies actual persistence but does not prove concurrent transaction safety. Typecheck, lint, and build passed.

The Phase 1 audit passed 50 automated tests and 17 live API checks. The Phase 2 full suite passed 66 tests, with 3 isolated PostgreSQL integration tests skipped. Schema validation, client generation, migration status, typecheck, lint, and build passed. A live Supabase smoke flow covered evaluation token, restaurant search, cart add/read, preview, placement, tracking, cancellation, and targeted smoke-record cleanup. PostgreSQL concurrency verification is deferred because no isolated test database was available; mocked tests do not establish database concurrency guarantees. Full live simulator lifecycle verification is also deferred; the live flow used deterministic cancellation, while simulator transitions were tested with a fake clock. Supabase Data API exposed-schema configuration remains unverified.

Unit and HTTP integration tests use an **in-memory Prisma double**. The three PostgreSQL integration tests in `apps/backend/tests/integration/postgres.test.ts` were **skipped** because no genuinely isolated test database was configured. The suite must only run against an independently verified isolated database; a different connection-string value alone does not prove isolation.

## AI Usage Log

The project owner set requirements, configured the external services, supplied deployment evidence, reviewed phase results and approved commits. The assistants authored or verified the work listed below; the owner retained the decisions to proceed. Gemini is used by the product and production evaluation, with reported provider costs estimated rather than billed amounts. This log records known work and does not claim independent human code authorship.

- **ChatGPT:** Used for requirement analysis, architecture planning, and initial repository setup guidance.
- **Antigravity (AI Coding Assistant):** Used to implement Phase 1 foundation, Prisma schema and migration SQL, dataset loader and seed script, domain utilities, authentication/profile/eval modules, automated tests, and documentation.
- **Codex:** Independently verified the database, dataset parity, live APIs, security settings, and engineering checks; added and applied the client-role permission migration; and updated the final Phase 1 documentation.
- **Codex (Phase 2):** Implemented the commerce schema, migration, services, REST routes, status worker, focused tests, Supabase smoke verification, and documentation.
- **Codex (Phase 3):** Implemented the official SDK Streamable HTTP MCP adapter, eleven service-backed tools, request-scoped JWT authentication, schemas and error mapping, and focused SDK-client tests. Diagnosed slow transaction round trips, reduced redundant cart transaction queries, verified the live REST/MCP commerce and safety flow, cleaned up temporary records, and documented the remaining MCP Inspector and concurrency checks.
- **Codex (Phase 4):** Implemented the Gemini AI SDK agent, authenticated AI SDK MCP client, conversation persistence and migration, streamed chat API, server-owned two-turn/high-value approval, preference memory, deterministic tool guards, metrics, and tests. Verified live Gemini–MCP–Supabase workflows, corrected approval and preference-intent parsing defects found during live use, removed a redundant checkout transaction read, cleaned up temporary data, and documented remaining latency and evaluation limits.
- **Codex (Phase 4 targeted correction):** Traced preview latency from prior live metrics and MCP request timings, removed a redundant guard cart read, measured one focused post-change preview, added sanitized checkout failure diagnostics, and added deterministic hostile-tool-data tests. Temporary verification data and script were removed.
- **Codex (multi-turn optimization):** Traced missing follow-up IDs to discarded MCP result payloads, retained bounded authenticated catalogue references in conversation context, added conservative name/position resolution and direct guarded cart follow-ups, clarified MCP parameter descriptions, and verified the focused live two-turn cart result with temporary-user cleanup.
- **Codex (Phase 5):** Built the responsive React frontend, design system and illustrative asset set, browser JWT-cookie transport, AI SDK stream and structured catalogue presentation, guarded deterministic controls, order-status SSE, onboarding/location flow, and focused frontend/backend/Chromium checks. Live browser verification and temporary-data cleanup are recorded in the Phase 5 verification section.
- **Codex (Phase 5 targeted correction):** Audited cookie/CSRF/CORS behavior, added configurable cross-site cookie deployment and deleted-account token rejection, sanitized route logging and browser diagnostics, and expanded deterministic checkout/guard tests. Ran one targeted live Chromium attempt, documented its unresolved slow cart action, and removed its temporary account and artifacts.
- **Codex (Phase 5 UI refinement):** Refined the existing shell, personalized welcome hero, discovery actions and posters, active cart, and composer using the approved design tokens and existing guarded frontend paths. Captured and inspected mocked Chromium before/after states without invoking Gemini or changing backend contracts.
- **Codex (Phase 5 resume):** Replaced the hero with a licensed, optimized local Indian restaurant photograph; moved deterministic browser actions to the shared guarded commerce services while preserving real MCP for AI chat; removed Motion and split production chunks; enabled root dual-app development; inspected focused light/dark desktop/mobile screenshots; measured one live Gemini workflow through order creation and cart clearing. Documented the incomplete tracking assertion, remote latency, simulator error, 112 passed/3 skipped tests, and transactional cleanup of three temporary users.
- **Codex (Phase 5 backend correction):** Measured matched REST operations and duration-only Prisma events, optimized cart summary reads and an atomic quantity upsert, replaced the simulator's fragile multi-call interactive transaction with a single atomic status/history statement, verified all four live status transitions and rollback/recovery, added visible-tab tracking reconciliation, and documented the blocked fresh browser check after Supabase `P1001`. No Gemini call, seed, commit, or push was made for this correction.
- **Codex (Phase 6):** Inspected existing commerce, MCP, Genie and checkout guards; added fail-closed unknown-exclusion handling and compound allergen parsing; removed free-form catalogue descriptions from model-facing tool results; strengthened the medical-safety instruction; and added deterministic adversarial tests using the actual R023 injection text. Ran one bounded live attempt, recorded its pre-model MCP/Prisma failure, cleaned up the evaluation user, and completed the 123-pass combined regression and engineering checks. No commit or push was made.
- **Codex (Phase 7.1):** Traced the MCP POST 400 to AI SDK protocol discovery ahead of legacy initialization, disabled that probe for the existing server, and added a focused AI SDK client regression test. Verified live official-SDK and Genie-client tool discovery/read, sampled pooler and commerce latency, recorded the unreproduced `P1001`, removed two temporary evaluation accounts and scripts, and ran the 124-pass regression plus engineering checks. No commit or push was made.
- **Codex (Phase 7.2A):** Prepared the existing Render/Vercel deployment configuration, pinned the supported Node major, made Render port binding explicit, added same-origin API routing and a SPA fallback, protected private API responses from proxy caching, verified production cookie/Origin behavior, and documented dashboard settings, environment variables, migrations and remaining hosting checks. No deployment or remote database change was made.
- **Codex (Phase 7.4 evaluation):** Built the separate, checkpointed original-intent runner and deterministic validators; executed the frozen 25-intent production baseline and preserved every result. Added clarification and soy-allergy follow-ups without changing original requests, profiles or expectations. Ran four additional original intents to reach 25 distinct passes, and one separately labelled live R023 injection probe. Consolidated 36 attempts across 29 distinct original intents, recorded 25 passes and 0 verified constraint violations, estimated AI cost with coverage limits, and verified cleanup of all 36 scored evaluation accounts. Focused evaluation tests passed 10/10; no new complete application regression was run for these evaluation-only changes.

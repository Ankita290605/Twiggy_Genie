# Twiggy Genie

An AI-powered food ordering platform built for the India AI Open Round 2 AI Engineer (Build) challenge. The complete system will enable users to discover restaurants, manage carts, and place orders through natural-language conversations using the Model Context Protocol (MCP).

> **Current Phase:** Phase 2 commerce backend implemented. MCP, the Genie application, and the frontend remain future work.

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

### Planned (Subsequent Phases)

- Authenticated Twiggy MCP Server over Streamable HTTP (reusing backend services & `TokenService`)
- Evaluation runner using `dataset/intents.json` (`evals/`)
- Genie conversational web application (React, Tailwind CSS, Vercel AI SDK, Gemini API)

## Technology Stack

- **Runtime:** Node.js LTS (`>=20.11.0`, verified on Node 22)
- **Package Manager:** pnpm workspaces (`pnpm@10.34.10`)
- **Framework:** Express 5
- **Language:** TypeScript 5 (strict mode)
- **Database:** PostgreSQL hosted on Supabase
- **ORM:** Prisma 6 (`6.19.3`)
- **Validation:** Zod 3
- **Auth & Security:** JWT (`jsonwebtoken`, HS256), `bcrypt`, `helmet`, `cors`, `express-rate-limit`
- **Testing & Quality:** Vitest 3, Supertest 7, ESLint 9 (`typescript-eslint`)

## Repository Structure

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

3. Generate a strong `JWT_SECRET` (at least 32 characters):

   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
   ```

4. Generate the Prisma client:

   ```bash
   pnpm db:generate
   ```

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
| `DELIVERY_SPEED_KMH` | No | `20` | Average speed used with straight-line distance for ETA estimates |
| `ORDER_SIMULATOR_ENABLED` | No | `true` | Disable the periodic worker in tests or controlled smoke flows |
| `ORDER_SIMULATOR_POLL_MS` | No | `5000` | Worker polling interval |
| `ORDER_SIMULATOR_BATCH_SIZE` | No | `50` | Maximum due orders per tick |
| `ORDER_ACCEPTED_SECONDS`, `ORDER_PREPARING_SECONDS`, `ORDER_OUT_FOR_DELIVERY_SECONDS`, `ORDER_DELIVERED_SECONDS` | No | `15`, `30`, `90`, `150` | Increasing simulator offsets from order creation |
| `TEST_DATABASE_URL` | No | — | Isolated PostgreSQL DB URL to enable real DB integration tests (must differ from `DATABASE_URL`) |

> **Deployment proxy note:** Keep `TRUST_PROXY=false` locally so direct clients cannot spoof `X-Forwarded-For`. Behind a single reverse proxy (Render, Railway, Fly, nginx), set `TRUST_PROXY=1`; behind CDN + load balancer, set the exact hop count (e.g. `TRUST_PROXY=2`). Never use `TRUST_PROXY=true`.

The backend, seed script, and Prisma CLI all reuse a single loader (`apps/backend/src/config/load-env.ts`, wired into `apps/backend/prisma.config.ts`, `src/config/env.ts`, and `prisma/seed.ts`) to load `<repo-root>/.env` once per process without overriding existing `process.env` variables. Do not duplicate `.env` inside `apps/backend/`.

## Database Migration & Seeding

Three migrations are applied to the configured Supabase database. The second migration, `20261225010000_revoke_client_table_privileges`, revokes privileges on the original four tables. The third, `20261225020000_commerce`, adds six commerce tables and revokes their privileges from `anon`, `authenticated`, and `PUBLIC`. Prisma connects as the `postgres` database role and retains server-side access. RLS is currently disabled; client roles have no effective privileges on these application tables. Supabase Data API exposed-schema configuration has not been independently verified. Review Data API exposure and RLS before granting clients direct table access.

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
pnpm dev                # Start backend in watch mode (tsx watch)
pnpm start              # Start compiled backend (node dist/server.js)
pnpm build              # Compile TypeScript to apps/backend/dist
pnpm typecheck          # Run tsc --noEmit (strict mode)
pnpm lint               # Run ESLint across backend src, prisma, and tests
pnpm test               # Run Vitest test suite
pnpm test:unit          # Run unit tests only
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

Preview never places an order. A confirmation expires after five minutes, belongs to one user and cart version, and is single-use. Price, profile, address, availability, and cart changes make it stale. Totals **strictly above INR 2000** require two placement calls: the first `POST /api/orders` returns `409 EXTRA_CONFIRMATION_REQUIRED` with a server-issued `extraApprovalToken`; after a distinct customer approval, call `POST /api/orders` again with the same `confirmationId`, `approval: "PLACE_ORDER"`, `extraApproval: "CONFIRM_HIGH_VALUE"`, and that token. Exactly INR 2000 needs one approval. The backend enforces separate requests and a challenge; it cannot prove a human provided consent. Future MCP and Genie clients must obtain approvals from distinct customer turns and must not treat model-generated fields as consent.

ETA is `max(dish preparation minutes) + ceil(straight-line distance / speed × 60)`. It uses profile coordinates or the configured city-center fallback and assumes dishes prepare in parallel. It is an estimate based on straight-line distance, not a road route or guaranteed arrival time. Simulator offsets are separate from this estimate. The periodic worker uses persisted `next_status_at` and advances `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`; cancellation is allowed only while PLACED or ACCEPTED. There are no payments or refunds.

## Testing Notes

The Phase 1 audit passed 50 automated tests and 17 live API checks. The Phase 2 full suite passed 66 tests, with 3 isolated PostgreSQL integration tests skipped. Schema validation, client generation, migration status, typecheck, lint, and build passed. A live Supabase smoke flow covered evaluation token, restaurant search, cart add/read, preview, placement, tracking, cancellation, and targeted smoke-record cleanup. PostgreSQL concurrency verification is deferred because no isolated test database was available; mocked tests do not establish database concurrency guarantees. Full live simulator lifecycle verification is also deferred; the live flow used deterministic cancellation, while simulator transitions were tested with a fake clock. Supabase Data API exposed-schema configuration remains unverified.

Unit and HTTP integration tests use an **in-memory Prisma double**. The three PostgreSQL integration tests in `apps/backend/tests/integration/postgres.test.ts` were **skipped** because no genuinely isolated test database was configured. The suite must only run against an independently verified isolated database; a different connection-string value alone does not prove isolation.

## AI Usage Log

- **ChatGPT:** Used for requirement analysis, architecture planning, and initial repository setup guidance.
- **Antigravity (AI Coding Assistant):** Used to implement Phase 1 foundation, Prisma schema and migration SQL, dataset loader and seed script, domain utilities, authentication/profile/eval modules, automated tests, and documentation.
- **Codex:** Independently verified the database, dataset parity, live APIs, security settings, and engineering checks; added and applied the client-role permission migration; and updated the final Phase 1 documentation.
- **Codex (Phase 2):** Implemented the commerce schema, migration, services, REST routes, status worker, focused tests, Supabase smoke verification, and documentation.

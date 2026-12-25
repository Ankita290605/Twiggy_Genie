# Twiggy Genie Architecture

## Architectural Overview

Twiggy Genie is a **feature-based modular monolith** inside a pnpm workspace. Phase 1 implements authentication, profiles, evaluation access, and the database foundation. Phase 2 adds the commerce backend. Phase 3 adds an authenticated MCP adapter over the same services and domain utilities.

### Phase 1 (Implemented)

- `apps/backend` Express 5 application separated into `app.ts` (composable app factory) and `server.ts` (startup, DB check, graceful shutdown).
- Feature modules: `auth`, `profile`, `eval`.
- Shared layer: `constants`, `errors`, `types`, `utils`, `validators`.
- Infrastructure layer: `config` (centralized env validation, singleton Prisma client, JSON logger) and `middleware` (Helmet/CORS/body limit at app level, bearer auth, Zod body validation, request logger, rate limiting, centralized error handler).
- Database: PostgreSQL on Supabase managed with Prisma 6 and two applied SQL migrations: initial schema and client-role permission revocation.

The configured database contains 120 restaurants and 3,000 dishes across 6 cities, with 9 closed restaurants and zero orphan dishes. The catalogue matched the source dataset in the Phase 1 audit. A full remote seed idempotency rerun remains deferred because the audit run was interrupted for time and cost.

### Phase 2 (Implemented)

- `restaurants`: authenticated restaurant discovery and menu retrieval with combined dish-level diet, allergen, price, spice, rating, and ETA filtering.
- `commerce`: shared safety checks and configurable straight-line ETA calculation.
- `cart`: one persistent cart per user, one restaurant per non-empty cart, exact decimal totals, row-locked versioned mutations, and explicit restaurant replacement.
- `orders`: expiring confirmation snapshots, transactional placement, immutable item price snapshots, user-scoped tracking and cancellation, and a PostgreSQL-backed status simulator.
- Migration `20261225020000_commerce` adds six tables, CHECK constraints, indexes, foreign keys, and client-role privilege revocations.

### Phase 3 (Implemented)

- `mcp`: official TypeScript SDK server embedded at `/mcp` using stateless Streamable HTTP. A fresh server and transport are created per authenticated POST, closed with the HTTP response, and are not persisted as sessions.
- The Express bearer middleware verifies JWTs before MCP dispatch. A request-local user ID is passed to tool registrations; tool handlers call `RestaurantService`, `MenuService`, `CartService`, and `OrderService` directly. They do not call REST or Prisma.
- Eleven tools have Zod input/output schemas, JSON text and structured success results, domain `isError` results, and read-only/mutation annotations. Restaurant descriptions are omitted from MCP outputs. Existing safety, cart versioning, confirmation, and order ownership checks stay in shared services.
- The endpoint enforces the configured Origin allowlist for browser requests, the existing 100 KB JSON limit, and a dedicated in-memory rate limit. GET and DELETE return 405 in stateless mode.

### Planned Phases

- Evaluation harness consuming `dataset/intents.json`.
- Frontend conversational web app (`apps/web`).

## Database Schema & Relationships

```mermaid
erDiagram
    users ||--|| user_profiles : "has one"
    restaurants ||--o{ dishes : "offers"

    users {
        uuid id PK
        varchar name
        varchar email UK
        varchar password_hash
        AccountType account_type "standard | eval"
        timestamptz created_at
        timestamptz updated_at
    }

    user_profiles {
        uuid user_id PK, FK
        varchar delivery_address "nullable"
        varchar city "nullable"
        decimal latitude "nullable (9,6)"
        decimal longitude "nullable (9,6)"
        LocationSource location_source "user | city_default | null"
        UserDiet diet "veg | nonveg | jain | eggetarian"
        text_array allergens "canonical identifiers"
        decimal default_budget "nullable (10,2)"
        timestamptz created_at
        timestamptz updated_at
    }

    restaurants {
        varchar id PK "e.g. R001"
        varchar name
        varchar city "indexed"
        varchar cuisine "indexed"
        text description "untrusted data, verbatim"
        decimal lat "(9,6)"
        decimal lng "(9,6)"
        decimal rating "(2,1)"
        varchar open_hours
        boolean is_open "indexed"
        int price_band "1..4"
        timestamptz created_at
        timestamptz updated_at
    }

    dishes {
        varchar id PK "e.g. D0001"
        varchar restaurant_id FK "indexed"
        varchar name
        DishVegType veg_type "veg | egg | nonveg (indexed)"
        boolean jain_friendly
        int spice_level "0..5"
        text_array allergens "canonical identifiers"
        decimal price "(10,2) indexed"
        int prep_minutes
        decimal rating "(2,1)"
        timestamptz created_at
        timestamptz updated_at
    }
```

Phase 2 adds `carts` (unique `user_id`, optional restaurant, version) and `cart_items` (unique cart/dish pair and bounded positive quantity). `order_confirmations` belongs to a user and cart and stores the quoted total, JSONB snapshot, cart version, expiry, consumption time, and high-value approval challenge state. `orders` belongs to a user, restaurant, and unique confirmation; `order_items` stores dish names and prices at order time; `order_status_history` records every transition. Order item foreign keys preserve catalogue identity while snapshots preserve historical price and name. The migration adds indexes for cart retrieval, confirmation ownership/expiry, user order history, due simulator work, and status history.

Eight new SQL CHECK constraints enforce non-negative cart/confirmation versions and totals, positive bounded quantities, confirmation expiry after creation, and valid item subtotals. The migration creates UUID identifiers through Prisma and introduces no sequences or database functions.

### Data Integrity Constraints (13 Raw SQL `CHECK` Constraints)

Beyond Prisma types, the initial SQL migration (`20261225000000_init`) adds 13 PostgreSQL `CHECK` constraints that Prisma schema syntax cannot represent natively. They are documented at the top of `apps/backend/prisma/schema.prisma` and **must be preserved** in all future migrations:

- `users_eval_no_login_chk`: evaluation accounts must store the non-bcrypt sentinel `!disabled:eval` in `password_hash`.
- `user_profiles_budget_chk`: `default_budget` is `NULL` or non-negative.
- `user_profiles_lat_chk`, `user_profiles_lng_chk`, `user_profiles_coords_pair_chk`: valid latitude/longitude bounds, always supplied or cleared as a pair.
- `restaurants_lat_chk`, `restaurants_lng_chk`, `restaurants_rating_chk`, `restaurants_price_band_chk`.
- `dishes_spice_level_chk` (`0`–`5`, matching actual dataset records where 430 dishes have `spice_level: 0`), `dishes_price_chk`, `dishes_prep_minutes_chk`, `dishes_rating_chk`.

> **Migration hygiene:** When running `prisma migrate dev` in future phases, always review the generated SQL file to ensure none of these 13 `CHECK` constraints are altered or dropped.

## Authentication Flow

```mermaid
sequenceDiagram
    participant C as Client (REST / MCP)
    participant API as Express App
    participant AS as AuthService
    participant TS as TokenService (HS256)
    participant DB as PostgreSQL (Prisma)

    C->>API: POST /api/auth/signup { name, email, password }
    API->>API: Zod validation + normalize email + bcrypt byte limit
    API->>AS: signup(input)
    AS->>AS: bcrypt.hash(password)
    AS->>DB: Atomic user.create + nested profile.create (null address/coords)
    DB-->>AS: User + UserProfile
    AS->>TS: signAccessToken({ userId, accountType: 'standard' })
    TS-->>AS: JWT (HS256, sub, iss, aud, exp, jti)
    AS-->>C: 201 { token, user (no hash), profile }

    C->>API: GET /api/auth/me (Authorization: Bearer JWT)
    API->>TS: verifyAccessToken(token)
    TS-->>API: { sub: userId, accountType }
    API->>AS: getMe(userId)
    AS->>DB: user.findUnique({ id: userId, include: profile })
    DB-->>AS: User + UserProfile
    AS-->>C: 200 { user (no hash), profile }
```

## Evaluation Token Flow

```mermaid
sequenceDiagram
    participant E as Evaluation Harness
    participant API as Express App
    participant ES as EvalService
    participant TS as TokenService (HS256)
    participant DB as PostgreSQL (Prisma)

    E->>API: POST /api/eval/token { diet, allergens, city, budget }
    API->>API: Rate limit + Zod strict validation & normalization
    API->>ES: createEvalToken(input)
    ES->>ES: Generate UUID, internal email, city-center fallback coords
    ES->>DB: Atomic user.create (accountType='eval', passwordHash='!disabled:eval') + profile.create (locationSource='city_default')
    DB-->>ES: Created User + UserProfile
    ES->>TS: signAccessToken({ userId, accountType: 'eval' })
    TS-->>ES: JWT (same issuer, audience, algorithm, verifier)
    ES-->>E: 200 { "token": "<jwt>" } (exact contract, no extra fields)
```

## Database Access Boundary and Verification

The server uses Prisma with the `postgres` database role. Migration `20261225010000_revoke_client_table_privileges` removes client-role privileges from the original four tables; `20261225020000_commerce` does the same for the six commerce tables. `anon`, `authenticated`, and `PUBLIC` have no effective table privileges on the new tables. The server role retains normal access. RLS is disabled because the application uses server-side Prisma rather than direct client table access. Supabase Data API exposed-schema configuration was not independently verified. Direct client access in a later phase requires a fresh RLS and Data API review.

The Phase 1 audit passed 50 automated tests and 17 live API checks. Three PostgreSQL integration tests were skipped because no genuinely isolated test database was configured. The remote seed rerun was interrupted, so complete seed idempotency verification remains deferred.

The Phase 2 full suite passed 66 tests with the same three isolated PostgreSQL tests skipped. A sequential live Supabase commerce smoke flow verified search, cart, preview, placement, tracking, cancellation, and cleanup. PostgreSQL concurrency verification is deferred until an isolated test database is available. Full live simulator lifecycle verification is deferred; focused fake-clock tests cover transitions, and the live flow used deterministic cancellation. Supabase Data API exposed-schema configuration remains unverified.

Phase 3 protocol integration uses the official MCP SDK client against a local HTTP backend with mocked commerce services. It verifies tool discovery, typed responses, authentication rejection, identity isolation, input validation, domain errors, and stateless method handling. The earlier `P2028` cart update ran 23.6 seconds against a 20-second interactive transaction limit. Bounded diagnostics showed 3 trivial in-transaction reads took 5.3 seconds on the runtime transaction pooler (port 6543, `pgbouncer=true`); the session/direct path intermittently failed to connect. A snapshot found no blocked sessions and 7–10 connections against a maximum of 60. `withLockedCart` now uses the row returned by its `FOR UPDATE` query; cart updates reuse the current profile, fetch the cart item and dish together, and avoid a redundant count when quantity remains positive. The timeout remains 20 seconds. The focused live workflow then passed the original MCP add → REST update → MCP read path (update 10.2 seconds), REST preview, MCP placement, REST order retrieval, MCP tracking/cancellation, diet/allergen rejection, cross-user isolation, and high-value first-call challenge without order creation. Two temporary evaluation users and their dependent records were deleted in dependency order. The suite finished with 70 passed, zero failed, and 3 isolated PostgreSQL tests skipped. Session/direct connectivity remains intermittent; the MCP Inspector GUI check and live concurrency test remain pending.

## Commerce Services, Confirmation, and Worker

All commerce routes require the existing JWT middleware. Controllers parse strict Zod inputs and call `RestaurantService`, `MenuService`, `CartService`, or `OrderService` with the authenticated user ID; those services do not use Express objects. `EtaService` and shared safety helpers are reused by discovery, menu, cart summaries, and checkout. The MCP adapter calls these same services after JWT verification and maps their domain errors to MCP tool errors.

ETA uses haversine straight-line distance from profile coordinates or the city-center fallback. Travel minutes are `ceil(distance_km / speed_kmh × 60)` with speed defaulting to 20 km/h. Multi-item preparation uses the maximum dish preparation time, assuming parallel preparation. This is not a road-based ETA. Stored default budget is advisory; explicit price, total, and ETA limits are enforced.

Cart mutation and placement lock the user's cart row inside a serializable transaction. Confirmation snapshots bind cart version, restaurant, items, prices, relevant profile fields, delivery address, and explicit limits. Preview stores a five-minute, single-use confirmation without placing an order. Placement rechecks the snapshot, eligibility, price, expiry, ownership, and consumption before writing the order, immutable item snapshots, initial history, consumed confirmation, and cleared versioned cart in one transaction. A unique order `confirmation_id` prevents duplicate placement. Cart changes invalidate older confirmations.

Orders strictly above INR 2000 require a separate server-issued challenge after the first explicit placement approval request. A second request must include `extraApproval: "CONFIRM_HIGH_VALUE"` and the challenge token. The backend enforces this two-request protocol but cannot attest human consent; future Genie and external MCP clients must obtain approvals in distinct customer turns. Model-generated fields alone do not establish customer authorization. Exactly INR 2000 uses one approval.

The simulator polls due active orders in bounded batches using persisted `next_status_at`. It locks each row with `FOR UPDATE SKIP LOCKED`, updates status and history atomically, and advances one step per tick through `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`. Default offsets from creation are 15, 30, 90, and 150 seconds; polling defaults to five seconds. Cancellation locks the same order row, allows only PLACED or ACCEPTED, and clears the next transition. Timings are separate from customer-facing ETA and the worker can be disabled for tests. In-memory rate limiting and straight-line ETA remain deployment limitations; there are no payments, refunds, MCP transport, or Genie agent in Phase 2.

## Key Technical & Reusability Decisions

1. **Single `TokenService` for REST and MCP:** JWT generation and verification are encapsulated in `TokenService` with explicit `HS256` pinning, `iss`, `aud`, `sub`, `exp`, and unique `jti`. The MCP Streamable HTTP endpoint reuses this verifier and a request-scoped identity context.
2. **HTTP-agnostic Services:** `AuthService`, `ProfileService`, and `EvalService` take `PrismaClient` and domain objects as inputs rather than Express `req`/`res`, so MCP tools can call them directly without duplicating business logic or validation.
3. **Strict Domain Utilities:** City normalization, allergen normalization, diet compatibility (`isDishCompatibleWithDiet`), allergen safety (`isDishSafeForAllergens`), and monetary validation live in `src/shared/utils/domain.ts`. Unknown user allergens throw validation errors instead of being silently dropped; unknown dish allergens fail closed.
4. **No Generic Repository Layer:** Services call Prisma directly to avoid unnecessary boilerplate while keeping constructor injection for testing.
5. **Exact Monetary & Coordinate Storage:** `price`, `default_budget`, `lat`/`lng`, and `rating` use PostgreSQL `DECIMAL` via `Prisma.Decimal`.

## Trade-offs

- **Prisma 6 over Prisma 7/8:** Pinned to `6.19.3` for stable Supabase dual-URL support (`DATABASE_URL` + `DIRECT_URL`), mature tooling compatibility, and predictable migration behavior.
- **Sentinel password hash + `accountType` check for eval accounts:** Stores `!disabled:eval` (non-bcrypt, rejected by DB `CHECK` constraint and `AuthService.login()`) rather than burning bcrypt CPU on every eval token request, while preserving a non-nullable `password_hash` column.
- **Explicit `locationSource` column:** Distinguishes deterministic city-center coordinates assigned to evaluation accounts (`city_default`) from user-supplied delivery coordinates (`user`), while leaving standard signups unset (`null`) until the user completes their profile.
- **Prompt-injection safety:** Restaurant descriptions containing prompt injections are stored verbatim as inert text in PostgreSQL and omitted from MCP tool responses. The future Genie agent must still treat all catalogue fields as untrusted data.
- **Rate limiting:** Uses `express-rate-limit` in-memory store (no Redis dependency) with separate configurable limits for standard auth endpoints (`20 / 15m`) and automated evaluation token provisioning (`120 / 1m`).
- **Mocked-persistence tests vs real DB tests:** Unit and HTTP tests use an in-memory Prisma double. Live API and read-only database checks were completed against Supabase; the three dedicated PostgreSQL integration tests remain skipped until a genuinely isolated test database is available.

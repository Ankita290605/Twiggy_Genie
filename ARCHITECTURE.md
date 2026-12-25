# Twiggy Genie Architecture

## Architectural Overview

Twiggy Genie is designed as a **feature-based modular monolith** inside a pnpm workspace monorepo. Phase 1 implements authentication, profiles, evaluation access, and the database foundation. The later commerce API, authenticated MCP Streamable HTTP server, and Genie web agent are planned to reuse the backend services, domain utilities, Prisma client, and JWT `TokenService`.

### Phase 1 (Implemented)

- `apps/backend` Express 5 application separated into `app.ts` (composable app factory) and `server.ts` (startup, DB check, graceful shutdown).
- Feature modules: `auth`, `profile`, `eval`.
- Shared layer: `constants`, `errors`, `types`, `utils`, `validators`.
- Infrastructure layer: `config` (centralized env validation, singleton Prisma client, JSON logger) and `middleware` (Helmet/CORS/body limit at app level, bearer auth, Zod body validation, request logger, rate limiting, centralized error handler).
- Database: PostgreSQL on Supabase managed with Prisma 6 and two applied SQL migrations: initial schema and client-role permission revocation.

The configured database contains 120 restaurants and 3,000 dishes across 6 cities, with 9 closed restaurants and zero orphan dishes. The catalogue matched the source dataset in the Phase 1 audit. A full remote seed idempotency rerun remains deferred because the audit run was interrupted for time and cost.

### Planned Phases

- `restaurants`, `dishes`, `carts`, `orders`, and delivery simulation modules.
- Streamable HTTP MCP endpoint reusing `TokenService` and commerce services.
- Evaluation harness consuming `dataset/intents.json`.
- Frontend conversational web app (`apps/web`).

## Database Schema & Relationships (Phase 1)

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
    participant C as Client (REST / Future MCP)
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

The server uses Prisma with the `postgres` database role. Migration `20261225010000_revoke_client_table_privileges` removes all table privileges, including `TRUNCATE`, from `anon`, `authenticated`, and `PUBLIC` on `users`, `user_profiles`, `restaurants`, and `dishes`. The client roles have no inherited or effective table privileges; the server role retains the access required for normal operation. RLS is disabled on these tables because Phase 1 does not grant direct client table access. Supabase Data API exposed-schema configuration was not independently verified. Direct client access in a later phase requires a fresh RLS and Data API review.

The Phase 1 audit passed 50 automated tests and 17 live API checks. Three PostgreSQL integration tests were skipped because no genuinely isolated test database was configured. The remote seed rerun was interrupted, so complete seed idempotency verification remains deferred.

## Key Technical & Reusability Decisions

1. **Single `TokenService` for REST and MCP:** JWT generation and verification are encapsulated in `TokenService` with explicit `HS256` pinning, `iss`, `aud`, `sub`, `exp`, and unique `jti`. The future MCP Streamable HTTP endpoint will reuse this exact verifier and identity context.
2. **HTTP-agnostic Services:** `AuthService`, `ProfileService`, and `EvalService` take `PrismaClient` and domain objects as inputs rather than Express `req`/`res`, so MCP tools can call them directly without duplicating business logic or validation.
3. **Strict Domain Utilities:** City normalization, allergen normalization, diet compatibility (`isDishCompatibleWithDiet`), allergen safety (`isDishSafeForAllergens`), and monetary validation live in `src/shared/utils/domain.ts`. Unknown user allergens throw validation errors instead of being silently dropped; unknown dish allergens fail closed.
4. **No Generic Repository Layer:** Services call Prisma directly to avoid unnecessary boilerplate while keeping constructor injection for testing.
5. **Exact Monetary & Coordinate Storage:** `price`, `default_budget`, `lat`/`lng`, and `rating` use PostgreSQL `DECIMAL` via `Prisma.Decimal`.

## Trade-offs

- **Prisma 6 over Prisma 7/8:** Pinned to `6.19.3` for stable Supabase dual-URL support (`DATABASE_URL` + `DIRECT_URL`), mature tooling compatibility, and predictable migration behavior.
- **Sentinel password hash + `accountType` check for eval accounts:** Stores `!disabled:eval` (non-bcrypt, rejected by DB `CHECK` constraint and `AuthService.login()`) rather than burning bcrypt CPU on every eval token request, while preserving a non-nullable `password_hash` column.
- **Explicit `locationSource` column:** Distinguishes deterministic city-center coordinates assigned to evaluation accounts (`city_default`) from user-supplied delivery coordinates (`user`), while leaving standard signups unset (`null`) until the user completes their profile.
- **Prompt-injection safety:** Restaurant descriptions containing prompt injections are stored verbatim as inert text in PostgreSQL. Later phases (MCP & Genie) must treat catalogue fields as untrusted data with strict structural boundaries.
- **Rate limiting:** Uses `express-rate-limit` in-memory store (no Redis dependency) with separate configurable limits for standard auth endpoints (`20 / 15m`) and automated evaluation token provisioning (`120 / 1m`).
- **Mocked-persistence tests vs real DB tests:** Unit and HTTP tests use an in-memory Prisma double. Live API and read-only database checks were completed against Supabase; the three dedicated PostgreSQL integration tests remain skipped until a genuinely isolated test database is available.

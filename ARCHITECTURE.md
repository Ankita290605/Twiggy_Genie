# Twiggy Genie Architecture

## Architectural Overview

Twiggy Genie is a **feature-based modular monolith** inside a pnpm workspace. It contains authentication, PostgreSQL-backed commerce, an authenticated MCP adapter, a Gemini conversational agent, a React frontend, and a separate production evaluation harness. The current deployment and evaluation outcome are recorded in [the submission checklist](docs/SUBMISSION_CHECKLIST.md) and [consolidated report](evaluation/CONSOLIDATED_REPORT.md). Phase-specific findings below are historical checkpoints.

```mermaid
flowchart LR
  Browser[React frontend on Vercel] -->|same-origin /api proxy; HttpOnly cookie| API[Express backend on Render]
  Eval[Evaluation runner] -->|evaluation JWT; Genie stream| API
  Client[External MCP client] -->|bearer JWT; Streamable HTTP| MCP[Authenticated MCP adapter]
  API --> Auth[Auth and profile services]
  API --> Genie[Genie agent and conversation state]
  Genie -->|Gemini model calls| Gemini[Gemini API]
  Genie -->|request-scoped bearer client| MCP
  MCP --> Commerce[Shared restaurant, cart and order services]
  API --> Commerce
  Auth --> Prisma[Prisma client]
  Genie --> Prisma
  Commerce --> Prisma
  Prisma --> DB[(Supabase PostgreSQL)]
  API -->|tracking SSE| Browser
```

The browser's deterministic cart controls call guarded backend services; AI-driven commerce uses authenticated MCP tools. Server-owned conversation state holds checkout approval challenges. Commerce validates ownership, diet, allergens, budget, cart version and expiry before placement, with a second explicit approval above INR 2,000. The evaluation runner is outside production request handling and never supplies substitute dishes for scored original intents.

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

### Evaluation (implemented)

- `apps/backend/scripts/evaluation` consumes the original 40-intent dataset. The frozen 25-intent baseline, clarification and soy follow-ups, and four additional original intents are separate immutable reports. Results are checkpointed after each production intent and the temporary evaluation user is deleted after verification.
- The consolidated outcome is 25 PASS among 29 distinct original intents attempted (36 attempts), with zero verified constraint violations. Original injection intent 6 is unverified; a separate live R023 probe passed and is not counted as an original-intent pass. Original high-value intent 5 failed on catalogue availability; a separate smoke run established two-approval mechanics without crediting that intent.

### Phase 4 (Implemented)

- `genie` owns chat routes, conversation persistence, model orchestration, MCP client lifecycle, typed constraints, deterministic tool guards, server-controlled approvals, native AI SDK streaming, and execution metrics. Gemini uses `gemini-3.5-flash-lite` through `ai@7.1.20` and `@ai-sdk/google@4.0.149`; `@ai-sdk/mcp@2.0.122` discovers and calls the existing Streamable HTTP tools with the authenticated user's bearer token. Gemini never receives that token. AI-driven catalogue/cart/order work uses MCP; deterministic browser actions use the same guarded commerce services directly to avoid local MCP setup.
- The 13 MCP tools include the Phase 3 eleven plus authenticated `get_preferences` and `update_preferences`. `get_menu` accepts a `dishId` lookup for authoritative pre-add validation, and `track_order` accepts a `confirmationId` lookup for uncertain placement reconciliation. The model allowlist excludes `place_order` and `update_preferences`; server code controls those operations.
- `conversations` and `conversation_messages` add user-scoped, indexed, deterministic ordered history. Context JSON stores active constraints, limited references, and encrypted pending approval state; message JSON stores user/assistant text and sanitized tool-call metadata. A timed atomic user-profile lease serializes chat executions for one user without holding a database transaction during model or MCP calls.
- The multi-turn reference collection in context stores at most 24 dish IDs, restaurant IDs, and display names from authenticated MCP search/menu results. The displayed assistant answer determines which verified dishes can be referenced on a later turn; order is trusted only when dishes appear in an ordered list. Simple unambiguous add/quantity follow-ups execute through `GenieToolGuard` and authenticated MCP without a new model call. Fresh menu, cart, and commerce validation still controls availability, diet, allergens, combined budget, ETA, and mutation. No new table or catalogue cache is involved.
- The approval state progresses through `AWAITING_CONFIRMATION`, `AWAITING_EXTRA_CONFIRMATION` for totals strictly above INR 2000, and `PLACING`. Placement requires an unambiguous authenticated user message in a later turn, an unexpired preview, and a matching live cart version and total. High-value challenge tokens are encrypted with an HKDF-derived AES-GCM key bound to user, conversation, and confirmation. On an uncertain placement outcome, Genie queries the order by confirmation ID and does not blindly retry.
- Conversation context also keeps short-lived preference and qualitative-spice clarifications. Checkout approval checks references to the server preview before address or discovery routing; a changed amount, address, quantity, or limit invalidates the preview. Explicitly cleared cuisine, spice, and ETA filters stay cleared across follow-ups. Qualitative "spicy" requests ask for a numeric minimum; the MCP `spiceLevel` argument retains its existing maximum-level meaning, and Genie filters recommendations against the user's clarified minimum. Explicit permanent preferences use one authenticated `update_preferences` MCP call and are acknowledged only after the returned fields match.
- Native AI SDK UI stream text/tool parts are supplemented with server-authored `data-genie` tool, cart, confirmation, placement, error, and completion events. Actual provider usage and configurable model prices feed metrics; unknown usage/cost remains null. Execution limits cap model steps, MCP calls, recent messages, output tokens, and duration. Restaurant descriptions remain omitted from MCP outputs; other catalogue data is treated as untrusted.
- Migration `20261226000000_genie_agent` adds two tables and preference/lease fields with CHECK constraints and privilege revocation from `PUBLIC`, `anon`, and `authenticated`. Four migrations are applied; the application now has 12 tables. RLS remains disabled for server-side Prisma, and Supabase Data API exposed-schema configuration remains unverified.

### Phase 5 (Implemented)

- `apps/frontend` uses React, Vite, Tailwind CSS, React Router, and TanStack Query. Routes are split by feature; a single JSON client and query-key map provide server state. Auth, theme, and workspace providers hold only browser session identity, selected theme, and transient chat/checkout UI state. No frontend provider secret or bearer token is bundled.
- Browser signup/login issue the existing JWT in an HttpOnly cookie scoped to `/api`; its Max-Age matches the JWT expiry, logout clears the cookie, and production uses `Secure`. SameSite=Strict is the default; separately hosted cross-site production frontends can set `WEB_SESSION_SAME_SITE=none` with an HTTPS-only `CORS_ORIGIN` allowlist and `VITE_API_ORIGIN` set to the backend origin. Cookie-authenticated unsafe requests require an explicitly allowed Origin. Credentialed CORS reflects only allowed origins. REST rejects simultaneous cookie and bearer credentials; `/mcp` remains bearer-only. Authentication checks current account existence and type on each protected request, so deleted-user tokens fail immediately, at the cost of a database read per request. A browser session has no refresh token and returns to login on expiry.
- Genie streams native AI SDK UI SSE parts and server-authored `data-genie` events. A small backend presentation extension emits bounded safe restaurant/dish fields from actual MCP results. React renders structured cards from those fields, not from assistant prose. A browser action endpoint passes known dish IDs through `GenieToolGuard` and `GenieDirectSession`, which dispatches to the same authenticated, user-scoped commerce services used by MCP tools. AI chat retains its authenticated MCP client. Checkout placement still requires a separate authenticated chat approval, with an additional separate approval for totals strictly above INR 2000.
- Cart and order queries reconcile interrupted or uncertain writes; writes are never retried blindly. The order-status SSE endpoint verifies ownership, bounds in-memory subscribers, removes listeners on disconnect, and signals the UI to refetch the authoritative record. A 15-second visible-tab poll is the fallback. Notifications are process-local, so a multi-replica deployment needs shared fan-out or polling.
- Optional browser geolocation runs only after a click. Profile updates clear stale coordinates when address/city changes, and a typed address must be confirmed. Images are local illustrative Unsplash assets, never represented as verified restaurant photos. CSS variables implement the approved light and dark palette, with light/dark/system choice persisted before React mounts.
- The refined shell collapses the desktop cart rail when empty and expands it for an active cart unless the user manually overrides it; tablet and mobile keep the cart drawer. The welcome hero uses a locally optimized 78.4 KB licensed Unsplash restaurant photo; four preference-aware discovery actions and editorial posters reuse the existing chat path. The cart keeps the same guarded action and preview calls, while the composer grows within a 136 px limit. CSS entrance animation replaces Motion, and route/vendor chunk splitting eliminates the earlier 500 KB warning without raising its threshold.
- The frontend visual test uses mocked API fixtures and Chromium at four viewport sizes in both themes. It establishes rendering and interaction behavior, not remote provider/database availability. After the Phase 5 performance change, focused desktop/mobile light/dark cases passed. A later live Chromium run completed real Gemini/MCP discovery, structured food card, guarded add, quantity update, preview with zero prior orders, explicit approval, exactly one order, and cart clearing. It navigated to tracking, but the detail heading did not load within the test's 5-second default; tracking/history remain unverified in one uninterrupted run. The browser assertion now has a targeted database-backed wait but was not rerun to conserve Gemini calls. A simulator tick logged a Prisma transaction-not-found error during the run. All three temporary browser users and their dependent test data were removed. The three isolated PostgreSQL tests and live concurrency verification remain pending.

- Direct browser action timing logs separate the conversation lease, context load, guarded commerce calls, and context save without recording credentials or raw user data. The third live run measured 66.5 seconds for Gemini discovery over HTTP, 32.7 seconds for add, 25.1 for quantity update, 21.0 for preview, and 70.4 for approval. The add included 3.6 seconds for menu validation, 5.9 for cart read, and 11.1 for the cart mutation. These are variable remote observations, not a controlled benchmark or proof that database latency is resolved. The Prisma cart transaction timeout remains 20 seconds. The final combined suite passed 112 tests with zero failures and three isolated PostgreSQL tests skipped; typecheck, lint, and production build passed.

- Targeted REST timing with the simulator disabled showed add 16.4s before/12.2s after the cart read and upsert change, quantity 8.6s/19.3s, preview 12.7s/15.9s, and placement 22.2s/14.7s. The opposite movements and remote variability prevent a causal speedup claim. One before add emitted 27 Prisma query events; an after add emitted 26, with 12.16s of query duration in a 12.22s HTTP request. The runtime uses one Prisma client against Supabase's transaction pooler; a bounded read-only probe measured 7.8s cold and 2.5s warm runtime `SELECT 1`, 9.5s on the direct port, and no lock wait in the sampled activity. `CartService.get` now fetches profile and fully loaded cart concurrently; cart writes reuse the updated row for summaries, and add combines quantity lookup/increment in an upsert under the existing locked cart transaction. No transaction timeout was increased.
- The simulator's prior `P2028` occurred at its history write after several calls inside an interactive transaction without explicit timeout (Prisma 6 default: 5 seconds). The exact failed transaction duration was unavailable. The worker now uses one PostgreSQL statement with `FOR UPDATE SKIP LOCKED`, a status/due-time recheck, an update, and history insert; PostgreSQL commits or rolls back both changes together. Its first live raw insert failed with `23502` because the Prisma-managed history UUID was omitted; adding the UUID let the same order recover on later ticks. Live Supabase state reached DELIVERED with exactly five ordered history rows and no duplicates or skips. A browser subscribed before a backend restart but stayed on PLACED while the database advanced, so order detail now reconciles a silent stream every 30 seconds while visible and an errored stream every 15 seconds. A new live browser verification of this fallback was blocked by a Supabase `P1001` on backend startup. Process-local SSE fan-out and intermittent connectivity remain limitations.

### Phase 6 (Implemented)

- `genie.constraints` retains conversation limits and normalizes each supported alias in compound exclusions. Explicit unknown ingredient exclusions now stop the turn with a clarification rather than silently weakening safety. Stored profile diet and allergens remain authoritative in discovery, menu, cart and checkout; conversation filters can only add restrictions.
- `GenieToolGuard` removes free-form descriptions from model-facing `search_restaurants` and `get_menu` results while preserving structured identifiers, prices, diet, allergen and ETA fields. Its structured UI events also omit descriptions. Restaurant and dish names remain untrusted data, and the system prompt forbids medical safety guarantees based only on catalogue metadata. The original malicious dataset records, including R023, remain intact.
- Checkout retains a server-owned preview/confirmation state and cart/profile revalidation. Genie requires a later unambiguous user approval, then a second separate turn for amounts above INR 2,000. External MCP clients have authenticated access to commerce tools and can present confirmation credentials; the backend cannot prove their independent human-consent process. This trust boundary is unchanged.
- The Phase 6 deterministic suite passed 113 backend and 10 frontend tests, with 3 isolated PostgreSQL tests skipped; typecheck, lint and build passed. A single live Gemini/MCP/Supabase attempt verified the configured key and R023 record, but stopped before a model step or catalogue tool call after MCP POST 400/GET 405 and a Prisma `P1001` during an authenticated request. The MCP 400 was not isolated during that phase. No order or profile change occurred and the evaluation user was deleted. Live model resistance to the actual malicious content remains unverified; remote connectivity and the prior Phase 5 limitations remain.

### Phase 7.1 (Implemented)

- The MCP POST 400 came from `@ai-sdk/mcp` advertising `2026-07-28` during protocol discovery to the existing official MCP server SDK, whose latest supported version is `2025-11-25`. The AI client eventually fell back, but the probe failed first. `GenieMcpSession.open` now disables discovery so it starts with compatible legacy initialization. The authenticated official SDK client and corrected Genie client both discovered 13 tools and returned structured cart data. Stateless GET 405 is expected; the AI client still makes three GET attempts during setup. Missing bearer authentication returned 401.
- Runtime Prisma uses one client with the Supabase transaction pooler on port 6543 and `pgbouncer=true`; migrations use the direct/session pooler on port 5432. No explicit connection limit or pool timeout is configured. Single read-only probes succeeded in 2.625 and 2.298 seconds respectively. Prior intermittent `P1001` was not reproduced; available data cannot distinguish network, Supabase, pooler, or connection-acquisition causes. The transaction timeout remains 20 seconds.
- One live account produced REST wall times of 9.511 seconds for discovery, 2.087 for cart read, 11.032 for cart add, and 10.733 for preview, with 17, 13, 26 and 20 Prisma query events respectively. Event-duration sums can overlap and do not isolate application processing. A separate corrected-client handshake took 12.198 seconds versus 7.539 seconds before the fix; these variable remote samples do not establish a performance improvement. Both temporary evaluation accounts were deleted without placing orders. The combined suite passed 124 tests with zero failures and 3 isolated PostgreSQL tests skipped; typecheck, lint and build passed. Deployment-region performance work remains Phase 7.2.

### Phase 7.2A (historical deployment preparation)

- Render Free in Frankfurt runs the existing compiled Express process on `0.0.0.0:${PORT}`. The root pnpm workspace uses Node 22, a frozen lockfile, Prisma Client generation, and a backend-only TypeScript build. Runtime Prisma uses the existing Supabase transaction pooler; the direct/session URL remains for Prisma migrations. Existing migrations are applied once by an operator, never by every build or start. `/api/health` checks Supabase and the existing simulator starts with the backend process.
- Vercel Hobby serves `apps/frontend/dist`. Its routing configuration sends `/api/*` to `BACKEND_URL` (the actual Render HTTPS origin set in Vercel project settings) before static files and React Router's `index.html` fallback. The browser's API URL stays same-origin; the backend keeps Secure, HttpOnly, SameSite=Strict host-only cookies, exact trusted Origin validation, credentialed CORS, and CSRF checks. API responses are private/no-store to prevent an external rewrite cache from storing user data. `VITE_API_ORIGIN` remains unset. Proxy cookie/Origin behavior needs real deployment verification.
- Genie uses the default authenticated loopback `/mcp` URL in the same Render process, avoiding public network routing for its own tool calls. The public `/mcp` endpoint remains bearer-only and stateless with 13 tools. AI SDK streaming and order-status SSE remain within the existing Node process; reconnect/reconciliation handles interrupted tracking, but Render Free sleep/restart and Vercel proxy streaming are unverified. See [deployment settings](docs/DEPLOYMENT.md).
- Local production-mode verification generated Prisma Client, built both apps, started the compiled backend with the simulator disabled, and received a healthy database response. The frontend bundle contained no localhost API endpoint or configured backend secret value. The combined suite passed 125 tests with zero failures and three isolated PostgreSQL tests skipped; typecheck, lint and build passed. The existing live Render/Vercel service settings and end-to-end flows remain unverified.

### Phase 7.2 consolidated corrections (historical verification)

- `GenieService` uses authenticated current-cart data to resolve quantity references. A proposed cart edit has a separate bounded server-owned confirmation record with dish, quantity, cart version, and expiry. The existing order preview state retains authority for one-turn and high-value two-turn checkout; model prose is never treated as a successful commerce result. Commerce services continue atomic validation and ownership checks. The guarded MCP path remains mandatory for AI-driven mutations.
- Assistant message JSON now owns sanitized tool activity and bounded catalogue presentation parts. React renders these parts with their original assistant turn, marks historic recommendations, and revalidates all later mutations. Conversation switching aborts old streams. No new table or dependency was added.
- Active conversation diet/allergens are checked again before preview and placement; permanent profile rules remain enforced by commerce. Multi-field durable preference requests use a partial update and compare the MCP result. Saved cuisine and spice influence deterministic ranking, with temporary explicit filters taking precedence. Ingredient dislikes remain advisory given incomplete catalogue ingredient data.
- The food image resolver maps known categories and cuisines to a small set of locally stored licensed illustrations, with a neutral fallback. The hero image stays in the hero. Image sources and licenses are documented in README. Complete, explicitly supplied conversation delivery addresses use a validated supported city and the existing city-center ETA fallback without changing saved profile coordinates. MCP discovery, cart results and order preview receive the same destination; the order confirmation snapshot binds it through placement. The preview exposes the address and approximation for explicit human approval. Production end-to-end verification and isolated PostgreSQL concurrency tests remain open.
- Before the final targeted correction, local checks passed typecheck, lint, build, and 137 Vitest tests with three isolated PostgreSQL tests skipped. Three focused mocked-API system-Chrome cases passed, including historical card reopening and representative desktop/mobile themes. One read-only Render health check timed out after 12.011 seconds, so the new correction paths remain unverified against the deployed Gemini/MCP/Supabase stack. No migration or deployment was performed.
- Final targeted local checks passed typecheck, lint, build and 146 Vitest tests; three isolated PostgreSQL tests remained skipped. A real authenticated local MCP protocol test with mocked commerce persistence covered an INR 2,208 preview, separate normal and high-value approvals, one order, cart clearance and duplicate-approval rejection. A focused mocked-API Chrome test covered rapid submission, one error, recovery and conversation switching. Production Gemini, Supabase and live concurrency verification remain pending. No migration, dependency, environment change or deployment was made.

## Database Schema & Relationships

```mermaid
erDiagram
    users ||--|| user_profiles : "has one"
    users ||--o{ conversations : "owns"
    conversations ||--o{ conversation_messages : "contains"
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
        int preferred_spice_level "nullable 0..5"
        text_array preferred_cuisines "bounded"
        text_array disliked_ingredients "bounded"
        uuid genie_lease_token "nullable"
        timestamptz genie_lease_until "nullable"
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

    conversations {
        uuid id PK
        uuid user_id FK "indexed"
        varchar title
        jsonb context "validated server-owned state"
        int version
        timestamptz created_at
        timestamptz updated_at
    }

    conversation_messages {
        uuid id PK
        uuid conversation_id FK "indexed"
        varchar role "user | assistant | tool"
        jsonb content "text or sanitized tool metadata"
        timestamptz created_at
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

Phase 4 live verification used the configured Gemini key, a real AI SDK MCP client, and Supabase. A first `gemini-3.8-flash` request timed out at 120 seconds with no model steps; a bounded provider check returned HTTP 503. A current `gemini-3.5-flash-lite` check succeeded, so it became the default. The live flow then completed natural-language search, cart add and follow-up quantity update, normal preview and separate placement, and a high-value preview, first challenge, and second separate approval with exactly one new order. A high-value placement attempt initially failed in the commerce service with a Prisma error after 22.8 seconds; its confirmation was unconsumed and no order was created. After removing a redundant profile read inside the locked checkout transaction, a fresh high-value flow succeeded. The exact failed Prisma code was not captured, so intermittent database latency remains a limitation; the transaction timeout stays at 20 seconds. Live MCP checks rejected over-budget cart changes, incompatible diet/allergen dishes, excessive ETA, and another user's order access. Preference save and recall through `get_preferences` worked across conversations. A restaurant-instruction-themed prompt produced no placement. Two temporary evaluation users and their related test data were deleted. The formal 25-intent evaluation, isolated PostgreSQL concurrency tests, full live simulator lifecycle, MCP Inspector GUI test, remote seed idempotency rerun, and Supabase Data API exposed-schema check remain pending.

The final Phase 4 schema has 12 application tables and the migration status is up to date. Before the targeted correction, the full suite passed 82 tests with 3 isolated PostgreSQL tests skipped. After the correction, 16 affected tests, typecheck, lint, and production build passed; the full suite was not repeated. Prisma validation and client generation passed earlier in Phase 4.

Targeted preview timing investigation found a repeated cart read in the Genie preview guard. The commerce preview already rechecks the locked cart and explicit limits, so Genie now sends those limits directly to `preview_order` without the extra read. The earlier live run took 71.9 seconds with 3 model steps and MCP request durations of approximately 10.3 + 5.7 + 12.3 seconds. One post-change preview took 41.2 seconds with 2 model steps and a single 10.85-second MCP preview call; no order was created. Provider and database variability, along with different model tool choices, limit causal comparison. Checkout tool failures now log safe operation/category/Prisma-code/request-ID/duration fields. Adversarial tests use a malicious restaurant description and tool result to verify output stripping and deterministic guard boundaries; no live malicious catalogue payload was inserted.

## Commerce Services, Confirmation, and Worker

All commerce routes require the existing JWT middleware. Controllers parse strict Zod inputs and call `RestaurantService`, `MenuService`, `CartService`, or `OrderService` with the authenticated user ID; those services do not use Express objects. `EtaService` and shared safety helpers are reused by discovery, menu, cart summaries, and checkout. The MCP adapter calls these same services after JWT verification and maps their domain errors to MCP tool errors.

ETA uses haversine straight-line distance from profile coordinates or the city-center fallback. Travel minutes are `ceil(distance_km / speed_kmh × 60)` with speed defaulting to 20 km/h. Multi-item preparation uses the maximum dish preparation time, assuming parallel preparation. This is not a road-based ETA. Stored default budget is advisory; explicit price, total, and ETA limits are enforced.

Cart mutation and placement lock the user's cart row inside a serializable transaction. Confirmation snapshots bind cart version, restaurant, items, prices, relevant profile fields, delivery address, and explicit limits. Preview stores a five-minute, single-use confirmation without placing an order. Placement rechecks the snapshot, eligibility, price, expiry, ownership, and consumption before writing the order, immutable item snapshots, initial history, consumed confirmation, and cleared versioned cart in one transaction. A unique order `confirmation_id` prevents duplicate placement. Cart changes invalidate older confirmations.

Orders strictly above INR 2000 require a separate server-issued challenge after the first explicit placement approval request. A second request must include `extraApproval: "CONFIRM_HIGH_VALUE"` and the challenge token. Genie enforces distinct authenticated user turns; external MCP clients must obtain their own human consent. Model-generated fields alone do not establish customer authorization. Exactly INR 2000 uses one approval.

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
- **Prompt-injection safety:** Restaurant descriptions containing prompt injections are stored verbatim as inert text in PostgreSQL and omitted from MCP tool responses. Genie treats remaining catalogue fields as untrusted data and never exposes its placement capability to the model.
- **Rate limiting:** Uses `express-rate-limit` in-memory store (no Redis dependency) with separate configurable limits for standard auth endpoints (`20 / 15m`) and automated evaluation token provisioning (`120 / 1m`).
- **Mocked-persistence tests vs real DB tests:** Unit and HTTP tests use an in-memory Prisma double. Live API and read-only database checks were completed against Supabase; the three dedicated PostgreSQL integration tests remain skipped until a genuinely isolated test database is available.

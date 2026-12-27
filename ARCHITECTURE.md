# Twiggy Genie Architecture

## System overview

Twiggy Genie is a TypeScript modular monolith in a pnpm workspace. A React frontend talks to an Express backend. The backend exposes REST APIs for the web application and an authenticated, stateless MCP Streamable HTTP endpoint for external assistants. Both interfaces use the same commerce services and Prisma-managed PostgreSQL data. Genie uses Gemini for language understanding and calls the MCP server as the authenticated user for AI-driven commerce.

The developer directed the architecture, technology choices and business rules; AI tools assisted implementation, investigation and validation as recorded in the [AI Usage Log](docs/AI_USAGE_LOG.md).

```mermaid
flowchart LR
  Browser[React web app<br/>Vercel] -->|same-origin /api proxy<br/>HttpOnly session| API[Express backend<br/>Render]
  External[External AI client] -->|Bearer JWT<br/>Streamable HTTP| MCP[MCP adapter /mcp]
  API --> Genie[Genie orchestration<br/>conversation state]
  Genie -->|model request| Gemini[Gemini]
  Genie -->|authenticated MCP client| MCP
  API --> REST[REST adapters]
  REST --> Services[Shared commerce and profile services]
  MCP --> Services
  Services --> Prisma[Prisma]
  Genie --> Prisma
  Prisma --> DB[(Supabase PostgreSQL)]
  API -->|order-status SSE| Browser
  Eval[Evaluation runner] -->|fresh evaluation JWT<br/>streamed chat and state checks| API
```

The browser's deterministic cart and checkout controls call guarded backend services directly. Model-driven commerce continues through the authenticated MCP client. Adapters contain transport concerns; shared services own validation and persistence. The evaluation runner is separate from production request handling.

## Interfaces and request flow

| Interface | Role |
| --- | --- |
| REST `/api/*` | Signup/login, profiles, discovery, cart, orders, Genie conversations and evaluation tokens. Controllers validate inputs and pass authenticated user identity to services. |
| MCP `POST /mcp` | Official TypeScript SDK Streamable HTTP transport. Each request authenticates its bearer JWT, constructs request-scoped identity and exposes 13 typed tools over the shared services. Stateless GET and DELETE do not create sessions. |
| Genie chat | Persists conversation messages and server-owned context; streams text, structured catalogue cards, tool events, cart changes and checkout events. Gemini sees bounded, sanitized tool data and never receives the user's bearer token. |
| Frontend | React/Vite application with responsive light/dark layouts, browser-cookie sessions, visible MCP activity, guarded cart actions, checkout panels and order tracking. Vercel routes same-origin `/api/*` traffic to Render. |

The eight required MCP tools are `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order` and `cancel_order`. The five additional tools are `update_cart_item`, `remove_from_cart`, `clear_cart`, `get_preferences` and `update_preferences`. MCP handlers call shared services rather than REST endpoints or Prisma directly.

## Data model

The application has 12 PostgreSQL tables across identity, catalogue, commerce and conversation data.

```mermaid
erDiagram
  users ||--|| user_profiles : has
  users ||--o| carts : owns
  users ||--o{ orders : places
  users ||--o{ order_confirmations : approves
  users ||--o{ conversations : owns
  restaurants ||--o{ dishes : offers
  restaurants ||--o{ orders : fulfills
  carts ||--o{ cart_items : contains
  carts ||--o{ order_confirmations : quotes
  dishes ||--o{ cart_items : selected_as
  dishes ||--o{ order_items : recorded_as
  order_confirmations ||--o| orders : authorizes
  orders ||--o{ order_items : contains
  orders ||--o{ order_status_history : records
  conversations ||--o{ conversation_messages : contains
```

- `users` and `user_profiles` store account type, authentication identity, saved diet/allergens, location, budget and preferences. Evaluation accounts have a distinct account type and cannot use password login.
- `restaurants` and `dishes` preserve the original catalogue IDs, price, diet, allergen and location metadata. Free-text descriptions are untrusted data.
- `carts` and `cart_items` store one active restaurant cart per user with a version and exact decimal totals.
- `order_confirmations` stores the expiring, user-bound quote and cart version. `orders`, `order_items` and `order_status_history` preserve placed-order snapshots and each simulated transition.
- `conversations` and `conversation_messages` store user-scoped chat history and validated server-owned context. Temporary delivery destinations in conversation state do not overwrite a saved address unless explicitly requested.

Prisma migrations define foreign keys, uniqueness and database checks. The initial migration includes 13 PostgreSQL `CHECK` constraints; commerce migrations add their own checks. Currency and coordinates use decimal storage. The private company dataset is Git-ignored and is loaded locally without changing original IDs.

## Safety and approval boundaries

**Authentication.** The backend uses one JWT service for REST and MCP with pinned HS256, issuer, audience, expiry and unique token ID. Browser signup/login set an HttpOnly cookie; production uses Secure and the configured SameSite policy. Cookie-authenticated mutations require a trusted Origin, credentialed CORS uses an exact allowlist, and REST rejects simultaneous cookie and bearer credentials. MCP accepts bearer tokens only. Protected requests verify account existence and type.

**Food constraints.** Shared discovery, menu, cart and checkout services enforce user diet, allergens, restaurant availability and explicit budget/ETA restrictions. Unknown user allergens are rejected, and unknown dish allergen metadata fails closed. Genie may add conversational restrictions but cannot silently remove saved safety constraints. Restaurant descriptions are withheld from model-facing MCP results; other catalogue fields remain untrusted.

**Checkout.** Preview creates an authoritative five-minute, single-use confirmation bound to the user, destination, restaurant, items, quoted prices and cart version. No order is created at preview. A separate explicit human approval is required for totals up to ₹2,000. Above ₹2,000, the first approval obtains a server-issued additional challenge without creating an order; a second separate approval completes placement. Placement revalidates ownership, expiry, cart version, prices, safety and challenge state inside an atomic transaction. Cart changes invalidate stale approvals, and a unique confirmation relationship prevents duplicate placement. External MCP clients are responsible for their own human-consent interface.

**Order status.** A PostgreSQL-backed simulator advances persisted orders through `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`. It selects due work with `FOR UPDATE SKIP LOCKED` and writes status and history atomically. User-scoped SSE and frontend reconciliation present updates; terminal orders are not advanced.

## Evaluation and deployment

The separate evaluation runner creates fresh accounts through `POST /api/eval/token`, executes original natural-language prompts through real Gemini and authenticated MCP, checks streamed evidence and persisted cart/order state, then cleans up its own records. It checkpoints each attempt and preserves the frozen baseline, follow-ups and supplementary probes separately. The result is **25 successfully verified original evaluation intents**, **zero verified constraint violations**, and **86.21% overall unique task success** across 29 distinct original intents attempted (36 attempts). The [consolidated report](evaluation/CONSOLIDATED_REPORT.md) retains all failures, unverified outcomes, tool calls, latency and estimated AI cost.

Vercel serves the frontend and proxies `/api/*` to Render. Render runs the compiled backend and its same-process MCP endpoint; Prisma uses the Supabase transaction pooler for runtime and a direct/session connection for migrations. Secrets are supplied through environment settings, never the browser bundle or Git. See [deployment instructions](docs/DEPLOYMENT.md) and the [environment template](.env.example).

## Technical decisions and limits

- **Shared services and one database:** REST, MCP and deterministic browser actions reuse domain rules, avoiding separate carts or divergent validation.
- **Server-owned approvals:** The model can suggest actions; only authenticated user turns and commerce services can authorize placement.
- **Stateless MCP:** Request-scoped authentication avoids persistent transport sessions while keeping external clients compatible with Streamable HTTP.
- **Prisma and SQL constraints:** Prisma provides typed queries and migrations; SQL checks protect data integrity beyond application validation.
- **Straight-line ETA and simulated delivery:** Fast and reproducible, but not a road-routing or real courier estimate.
- **In-process rate limits and SSE:** Simple deployment with no extra infrastructure; restarts, hosting sleep and remote database latency can affect responsiveness.

Three dedicated PostgreSQL integration tests still require an isolated database. The Supabase Data API exposed-schema setting was not independently verified; application-table client-role grants were revoked, and the architecture assumes server-side Prisma access. The original dataset has no compound-allergen intent; original high-value intent 5 failed on catalogue availability, and injection intent 6 remains unverified because its named restaurant is absent. Separate safety probes do not change those scores.

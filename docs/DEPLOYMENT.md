# Production deployment and operations

The public origins are `https://twiggy-genie-lyart-xi.vercel.app` and `https://twiggy-genie-r2w5.onrender.com`. The Render build/start settings below were supplied from the dashboard and its deployment logs; Vercel settings still require dashboard review. On 27 December 2026, bounded live checks returned HTTP 200 for the backend `/api/health`, frontend `/`, and Vercel-proxied `/api/health`. These checks establish URL reachability and the API rewrite, not every authenticated browser flow or the revision of a later documentation-only deployment. The existing Supabase catalogue must not be reseeded for deployment.

## Render backend dashboard

| Setting | Value |
| --- | --- |
| Service | Web Service, Native Node, Free |
| Repository / branch | This repository / `main` |
| Region | Frankfurt |
| Root directory | Repository root (leave blank) |
| Node | 22.x, constrained by root `engines.node` (`>=22 <23`) |
| Build command | `corepack pnpm install --frozen-lockfile --prod=false && corepack pnpm --filter @twiggy-genie/backend build` |
| Start command | `node apps/backend/dist/server.js` |
| Health check path | `/api/health` |

Render supplies `PORT`; the server binds to `0.0.0.0:${PORT}`. Root workspace installation uses the committed `pnpm-lock.yaml` and the exact pnpm version from `packageManager`. `--prod=false` keeps the build-time Prisma CLI and TypeScript compiler available even with `NODE_ENV=production`. No shared workspace package has a separate build step. The backend `build` script generates Prisma Client before compiling TypeScript, preventing compilation against Prisma's placeholder types; the start command runs compiled JavaScript. The server checks PostgreSQL before listening, starts the existing order simulator when enabled, and handles `SIGTERM`/`SIGINT` by stopping the simulator and disconnecting Prisma. `/mcp` remains a stateless bearer-authenticated endpoint on this same service. Genie should use its default loopback URL, `http://127.0.0.1:${PORT}/mcp`, while external clients use `https://twiggy-genie-r2w5.onrender.com/mcp` with a bearer token. The installed AI SDK MCP client uses legacy initialization compatible with the server's protocol version.

The backend build now removes only its generated `apps/backend/dist` directory before Prisma generation and TypeScript compilation. It then writes `dist/build-info.json` containing the Git revision and hashes of the source and compiled Genie service. Startup logs one `Backend artifact identity.` record with the revision, a short compiled hash, whether the manifest matches the executable file, and whether the explicit restaurant menu route is present. No source text or credentials are logged. After deployment, inspect that record in Render logs before repeating a Genie scenario. A missing record or `manifestMatchesArtifact: false` indicates that the running artifact did not follow this build/start path; do not infer the deployed JavaScript from the dashboard commit alone.

Phase 7.3.4 evidence: Render reported checkout of commit `38281cf` and a successful backend build, yet a fresh direct-backend R023 request followed the model path and a later R023 request repeated prior Delhi discovery results. The local compiled code selects the explicit R023 menu route for both requests. The exact deployed JavaScript was unavailable for inspection, so the cause of this discrepancy is unresolved. The clean build and startup identity log are diagnostic safeguards; they are not proof that the production issue is fixed.

### Render environment checklist

Set the following in the Render dashboard, never in source control. The examples are placeholders, not connection strings or credentials.

| Variable | Required | Purpose and safe example | Where to obtain it |
| --- | --- | --- | --- |
| `NODE_ENV` | Yes | `production`; enables Secure cookies and production origin checks | Fixed application setting |
| `DATABASE_URL` | Yes | `<Supabase transaction pooler URL, port 6543, pgbouncer=true>`; Prisma runtime pool | Existing Supabase project → Connect → transaction pooler |
| `DIRECT_URL` | Yes | `<Supabase direct/session URL, port 5432>`; Prisma schema and migrations | Existing Supabase project → Connect → session/direct connection |
| `JWT_SECRET` | Yes | `<new strong random value, at least 32 characters>`; signs JWTs and approval challenges. Preserve the existing value if existing sessions must remain valid | Existing secret manager or generate securely once |
| `CORS_ORIGIN` | Yes | `https://twiggy-genie-lyart-xi.vercel.app`; exact trusted browser Origin, no trailing slash or wildcard | Supplied Vercel production domain |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Yes for Genie | `<Gemini API key>`; server-only model access | Existing Google AI key management |

Recommended production settings, all supported by the current environment schema:

| Variable | Required | Purpose and safe example | Where to obtain it |
| --- | --- | --- | --- |
| `TRUST_PROXY` | Recommended | `1`; trust Render's last reverse proxy for request IP handling. Do not use `true` | Render proxy topology |
| `WEB_SESSION_SAME_SITE` | Recommended | `strict`; same-origin Vercel `/api` proxy with host-only HttpOnly cookies | Fixed deployment choice |
| `LOG_LEVEL` | Optional | `info` or `warn`; sanitized JSON logs | Operations preference |
| `JWT_EXPIRES_IN` | Optional | `24h` default; cookie Max-Age matches | Session policy |
| `JWT_ISSUER` | Optional | `twiggy-genie-api` default | Existing token contract |
| `JWT_AUDIENCE` | Optional | `twiggy-genie-clients` default | Existing token contract |
| `PORT` | Automatic | Render-assigned value; do not override | Render runtime |
| `GENIE_MCP_URL` | Optional | Leave unset for same-service loopback `http://127.0.0.1:${PORT}/mcp` | Existing backend endpoint |
| `GENIE_MODEL` | Optional | `gemini-3.5-flash-lite` default; do not change for this deployment | Existing model configuration |
| `BCRYPT_SALT_ROUNDS` | Optional | `12` default | Authentication policy |
| `AUTH_RATE_LIMIT_WINDOW_MS`, `AUTH_RATE_LIMIT_MAX` | Optional | `900000`, `20` defaults | Existing rate-limit policy |
| `EVAL_TOKEN_RATE_LIMIT_WINDOW_MS`, `EVAL_TOKEN_RATE_LIMIT_MAX` | Optional | `60000`, `120` defaults | Existing rate-limit policy |
| `MCP_RATE_LIMIT_WINDOW_MS`, `MCP_RATE_LIMIT_MAX` | Optional | `60000`, `120` defaults | Existing rate-limit policy |
| `GENIE_RATE_LIMIT_WINDOW_MS`, `GENIE_RATE_LIMIT_MAX` | Optional | `60000`, `10` defaults | Existing rate-limit policy |
| `GENIE_MAX_STEPS`, `GENIE_MAX_TOOL_CALLS`, `GENIE_MAX_MESSAGES` | Optional | `8`, `12`, `20` defaults | Existing agent limits |
| `GENIE_MAX_OUTPUT_TOKENS`, `GENIE_MAX_DURATION_MS`, `GENIE_READ_RETRIES` | Optional | `2048`, `120000`, `1` defaults | Existing agent limits |
| `GENIE_INPUT_USD_PER_MILLION`, `GENIE_OUTPUT_USD_PER_MILLION` | Optional | `0.30`, `2.50` defaults; **estimates only, not actual billing** | Current provider pricing if updating estimates |
| `DELIVERY_SPEED_KMH` | Optional | `20` default | Existing ETA policy |
| `ORDER_SIMULATOR_ENABLED`, `ORDER_SIMULATOR_POLL_MS`, `ORDER_SIMULATOR_BATCH_SIZE` | Optional | `true`, `5000`, `50` defaults | Existing simulator policy |
| `ORDER_ACCEPTED_SECONDS`, `ORDER_PREPARING_SECONDS`, `ORDER_OUT_FOR_DELIVERY_SECONDS`, `ORDER_DELIVERED_SECONDS` | Optional | `15`, `30`, `90`, `150` defaults; must increase | Existing simulator policy |

`DATASET_DIR` is a seed-only override and is not needed on Render. `TEST_DATABASE_URL` and `TEST_DIRECT_URL` are only for isolated PostgreSQL tests and must not point to the application database.

## Vercel frontend dashboard

| Setting | Value |
| --- | --- |
| Project | This repository, Hobby plan |
| Root directory | `apps/frontend` |
| Include files outside root directory in build step | On, for root workspace and lockfile |
| Framework preset | Vite |
| Node.js version | 22.x |
| Install command | `corepack pnpm install --frozen-lockfile --prod=false` |
| Build command | `corepack pnpm build` |
| Output directory | `dist` (relative to `apps/frontend`) |

There is no shared package to build. `apps/frontend/vercel.json` routes bare `/api` and `/api/*` first to the actual Render origin through the non-client `BACKEND_URL` routing variable, serves built files including `/assets/*`, then serves `index.html` for React Router paths. This is Vercel's documented `routes`/`env`/`dest` expansion pattern, so the configured value is consumed at request time; if absent, the proxy is not usable. The browser keeps a same-origin `/api` URL, so the existing host-only `Secure`, `HttpOnly`, `SameSite=Strict` cookie can be used. The backend must still allow the exact Vercel origin for browser mutations. API responses carry `Cache-Control: private, no-store`; order SSE sets its own `no-cache, no-transform` header.

### Vercel environment checklist

| Variable | Required | Purpose and safe example | Where to obtain it |
| --- | --- | --- | --- |
| `BACKEND_URL` | Yes | `https://twiggy-genie-r2w5.onrender.com` with no trailing slash; server-side routing destination, not bundled into JavaScript | Supplied Render service public URL |
| `VITE_API_ORIGIN` | No | Leave unset or empty so browser calls `/api` on the Vercel origin | Fixed same-origin choice |

Do not add `JWT_SECRET`, database URLs, Gemini keys, or other backend variables to Vercel. Do not prefix backend variables with `VITE_`. If Vercel preview deployments need authenticated writes, allow each fixed preview origin explicitly or use a stable preview domain; never use wildcard credentialed CORS.

## Safe migration and deployment order

1. Review the existing migration files and take a normal Supabase backup or snapshot. Do not reset, truncate or reseed.
2. In a trusted environment with the existing `DATABASE_URL` and `DIRECT_URL` set privately, check `corepack pnpm db:migrate:status`, then apply existing pending migrations once with `corepack pnpm db:migrate:deploy`. A read-only local status check on 27 December 2026 found four applied migrations and an up-to-date schema; Render's configured URLs still need confirmation. Do not run migrations automatically in every Render build or start.
3. Configure and deploy Render after approval. Confirm `/api/health` returns 200, `/mcp` authenticates bearer clients, all 13 tools are listed, the simulator starts, and shutdown/restart recovery works.
4. Copy the actual Render HTTPS origin into Vercel `BACKEND_URL`; set Render `CORS_ORIGIN` to the actual Vercel HTTPS origin. Deploy Vercel after approval. Confirm `VITE_API_ORIGIN` is unset, and verify an `/api/health` request through Vercel, a static asset, a direct React Router refresh, and the absence of localhost or backend secrets in the built JavaScript.
5. With a temporary account, verify Secure/HttpOnly/SameSite cookie attributes and path, signup/login/logout, allowed Origin on mutations, rejected foreign Origin, streamed Genie events, order-status SSE plus reconciliation, and a complete checkout flow. Remove the temporary account afterward. Test a cold Render start and a backend restart before calling the deployment verified.

## Known hosting limits

Render Free services can sleep after inactivity; cold starts may delay API, Gemini streaming and the in-process order simulator. Persisted due times let the simulator resume, but tracking SSE connections end on restart and the frontend must reconcile from the database. Render HTTP health checks require a quick successful response; `/api/health` queries Supabase and may fail during intermittent `P1001` or slow database periods. The Vercel external rewrite and its cookie, Origin, streaming, and cache behavior must be checked on real deployment URLs. Render Frankfurt to Supabase Ireland latency and the previously observed intermittent database failures are not resolved by this configuration. No artificial keep-alive traffic is configured.

Platform references: [Render web service and port binding](https://render.com/docs/web-services), [Render health checks](https://render.com/docs/health-checks), [Render Free limits](https://render.com/docs/free), [Vercel build/root settings](https://vercel.com/docs/builds/configure-a-build), [Vercel routing environment expansion](https://vercel.com/docs/project-configuration/vercel-json), [Vercel external rewrites](https://vercel.com/docs/routing/rewrites).

## Local verification evidence

The supplied Render build log showed missing model and error exports from `@prisma/client`, consistent with TypeScript compiling against an ungenerated Prisma Client. The backend build now generates the client before TypeScript compilation. Public probes of the former frontend host on 27 December 2026 returned HTTP 200 for its homepage, HTTP 404 for direct `/login` and `/api/health` on Vercel, and no bytes from Render `/api/health` before a 35-second client timeout. The deployed rewrite and SPA fallback were therefore missing or ineffective. Render's public runtime state cannot be diagnosed from that timeout alone. These source corrections are not deployed yet.

The root frozen-lockfile install completed with pnpm 10.34.10, Prisma Client generation succeeded, and a read-only migration check found four applied migrations. A production-mode compiled backend started locally with the simulator disabled and `/api/health` returned HTTP 200 with the database connected. The local Windows process termination did not prove graceful signal handling. The frontend production bundle contained no localhost API URL or configured backend secret value. The combined regression passed 125 tests with zero failures and three isolated PostgreSQL tests skipped; typecheck, lint and build passed. A fresh production-mode `--prod=false` install was not exercised locally because pnpm would replace the existing populated `node_modules` in a noninteractive session; lockfile-only validation of that flag passed. No live Vercel-to-Render flow was verified during this preparation.

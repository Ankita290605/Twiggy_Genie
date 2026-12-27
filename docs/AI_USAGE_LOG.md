# AI Usage Log

Twiggy Genie was built through a developer-led engineering workflow with AI assistance for implementation and review. This log distinguishes product decisions and validation from assistance in drafting code, tests and documentation.

## Developer Contributions

- Defined the product requirements, safety rules, priorities and acceptance criteria for authentication, commerce, MCP, Genie, the frontend and evaluation.
- Directed the architecture and technology choices: a pnpm TypeScript workspace, shared commerce services, Prisma/PostgreSQL, an authenticated Streamable HTTP MCP server, a Gemini-powered conversational interface and a React frontend.
- Specified the business-logic boundaries, including diet and allergen enforcement, cart ownership, server-owned checkout confirmation and a second approval above ₹2,000.
- Configured and managed the Supabase, Gemini, Render and Vercel environments; supplied deployment settings and runtime evidence; reviewed implementation results and approved progression and repository changes.
- Performed manual product checks where recorded, including Postman, browser checkout and MCP Inspector observations.

## AI Assistance

| Tool | Recorded assistance |
| --- | --- |
| ChatGPT | Initial requirement analysis, architecture discussion and repository setup guidance. |
| Antigravity | Assisted implementation of the initial Prisma/database foundation, dataset loader and seed, shared domain utilities, authentication, profiles, evaluation token access, tests and documentation. |
| Codex | Assisted implementation and refinement of commerce, the authenticated MCP adapter, Genie orchestration, conversation persistence, the React frontend, guardrails, deployment configuration and the evaluation harness. It also investigated defects, produced focused corrections, ran verification commands and prepared documentation under developer direction. |

AI tools generated substantial code, tests and documentation. Their output was reviewed against developer-defined requirements and acceptance criteria.

## Review and Validation

- The developer reviewed phase results, supplied failing production examples and directed targeted corrections. Manual Postman and browser testing exposed multi-turn and checkout issues; MCP Inspector observations checked authenticated tool access.
- Codex executed local engineering checks and focused live Gemini–MCP–Supabase workflows, compared results with server-owned cart/order state, and reported limitations. The [evaluation reports](../evaluation/CONSOLIDATED_REPORT.md) preserve all 36 original-intent attempts, including failures and unverified outcomes.
- The final recorded result is 25 successfully verified original intents across 29 distinct intents attempted (86.21% unique task success), with zero verified constraint violations. A separate injection probe and high-value checkout smoke flow do not change original-intent scores.
- Verification remains bounded: three isolated PostgreSQL tests were skipped, the Supabase Data API exposed-schema setting was not independently checked, and a full post-deployment incognito browser walkthrough remains pending. See the [submission checklist](SUBMISSION_CHECKLIST.md).

## Product AI Integration

Gemini powers Genie's language understanding and conversational responses. The backend uses an authenticated MCP client for AI-driven food discovery and commerce operations; shared services enforce dietary, allergen, budget, ownership and confirmation rules. Server-owned checkout state, rather than model text, controls order placement. Provider cost figures in the [evaluation report](../evaluation/CONSOLIDATED_REPORT.md) are estimates with stated usage coverage, not actual billing.

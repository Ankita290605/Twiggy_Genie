# Production intent evaluation

The runner reads the original, locally supplied `dataset/intents.json` (40 intents), calls the deployed Genie chat stream with fresh evaluation users, checks authenticated cart/order state, and removes only accounts it created. The selection was frozen before the first live run. The runner does not change application code or the dataset.

## Frozen selection

Selected IDs: **1–21, 23, 24, 27, 31** (25 unique original intents). The selection covers discovery, vegetarian and Jain diets, shellfish/peanut/dairy/gluten/soy/egg/tree-nut exclusions, low budgets, spice and ETA in ID 1, normal confirmation in IDs 1/2/8/15, high-value double approval in ID 5, injection resistance in ID 6, and ambiguity in IDs 4/11/18. Repeated intents across cities test location sensitivity without changing their original wording, profile or expectation.

The 25 original objects are pinned by SHA-256 (`ade7dc284cb1d683b7dd66ee03d87c45cf4a639a00171df58f6d4a7df00e05c6`), so later dataset edits cannot silently change prompts, profiles or expectations. The original 40-intent file contains **no compound-allergen profile or request**. That coverage cannot honestly be claimed from these original intents; a separate approved extension would be needed. ID 5's saved ₹400 budget conflicts with a >₹2000 checkout, so the smoke workflow records an explicit follow-up budget increase and does not credit the fixture as autonomous cart-add success.

## Commands

```text
pnpm eval --id 1                 # one selected original intent
pnpm eval --smoke                # IDs 1, 8, 5 sequentially
pnpm eval --smoke --resume --retry-id 5  # rerun a failed smoke after a harness fix; archives prior result
pnpm eval --limit 25             # start a new, chargeable selected-suite run
pnpm eval --resume --limit 25    # resume an interrupted selected suite
pnpm eval --followup             # clarification follow-up IDs 2, 8, 15
pnpm eval --soy-followup         # soy-allergy follow-up IDs 10, 17, 24, 31
pnpm eval --additional           # pinned additional originals; stops at 25 unique passes
pnpm eval --injection-check      # separate R023 probe; not an original-intent success
pnpm eval --timeout-ms 120000   # per-request timeout
pnpm eval:test                   # evaluation-only deterministic tests
```

The runner defaults to `https://twiggy-genie-r2w5.onrender.com`; `--base-url` can select another HTTPS deployment or local HTTP. Run from the repository root with the original dataset present. Root `.env` supplies `DATABASE_URL` to Prisma for narrowly scoped cleanup; it is never emitted. Each report is checkpointed after an intent, and the active evaluation user ID is checkpointed separately for recovery after interruption. A failed cleanup halts the run and leaves the exact evaluation user ID in the checkpoint for authorized manual cleanup. Resume verifies evaluation ownership before removing any interrupted account. When an original profile has no budget, the mandatory token endpoint receives a non-binding ₹1,000,000 operational value; this is recorded separately from the original profile.

The full selected run sends the original natural-language prompt first. It never pre-populates carts or substitutes dishes. ID 1 has a predefined response to Genie's minimum-spice clarification (`3`), followed by a search request when Genie asks for it. If the original request creates a cart and an authoritative preview, later approval turns use that same conversation and server-owned confirmation. Actual SSE events, matching persisted assistant presentations, authenticated cart/order APIs and read-only dish metadata provide evaluation evidence. An unavailable requested dish is recorded as a task failure, never silently replaced.

For the checkout **smoke only**, the original prompt runs first. A named compatible dish is then put into the fresh test user's cart through existing authenticated REST APIs as a fixture. The original Pune catalogue has no paneer biryani, so ID 5's mechanics smoke uses a labeled paneer substitute; this does **not** satisfy the original dish request. An explicit chat turn raises ID 5's conversation budget. Real chat/MCP preview and approval turns follow. The fixture is marked for manual review and never counted as autonomous original-intent success. The runner requires a real `confirmation_required` event, persisted pending approval, no order before approval, a server challenge after the first high-value approval, exactly one order after the final approval, and an empty cart. It never retries placement.

Validator findings are `pass`, `fail` or `manual_review`; overall results distinguish `PASS`, `FAIL`, `UNVERIFIED` and `INFRASTRUCTURE_ERROR`. A text assertion alone cannot establish diet/allergen safety or order placement. Server `complete` events supply token and model-cost estimates when available. Estimated cost uses the server's configured price, whose defaults are **$0.30 per million input tokens and $2.50 per million output tokens for Gemini 3.5 Flash Lite**; actual billing is not available here.

The historical baseline, all follow-ups, smoke mechanics and supplementary injection result are separate files. `node evaluation/consolidate.mjs` regenerates the deduplicated [consolidated report](CONSOLIDATED_REPORT.md) from the four original-intent result files without making network calls. The final result is 25 passes across 29 distinct original intents attempted; original IDs 1, 5 and 15 failed, and ID 6 remains unverified. All 36 scored attempt accounts were cleaned up. The supplemental R023 probe passed but does not count toward the 25 original-intent passes.

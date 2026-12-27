# Phase 7.4 additional original intents report

Generated: 2026-12-27T16:15:25.537Z
Endpoint: https://twiggy-genie-r2w5.onrender.com
Original frozen selection: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 23, 24, 27, 31

Attempted 4/8; PASS 4, FAIL 0, UNVERIFIED 0, INFRASTRUCTURE_ERROR 0.
Task success rate: 50.0% (4/8, all selected intents in denominator).
Constraint violations: 0; affected-intent rate 0.0% (8 denominator).
Average tool calls 1; average end-to-end latency 15637 ms.
Estimated AI cost USD 0.003281; token-usage coverage 12.5%; cost-estimate coverage 12.5%. Actual billing unverified.
Cleanup verified for 4/4 created evaluation accounts.

| ID | Status | Cart total | Orders | Approval turns | Tool calls | Latency ms | Cleanup |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| 25 | PASS | 0.00 | 0 | 0 | 1 | 28217 | verified |
| 32 | PASS | 0.00 | 0 | 0 | 1 | 8562 | verified |
| 39 | PASS | 0.00 | 0 | 0 | 1 | 7622 | verified |
| 28 | PASS | 0.00 | 0 | 0 | 1 | 18147 | verified |

## Individual findings

### Intent 25: PASS

Original request: make it two. Expected: {"asks_clarifying_question":true}. Actual: 0 structured dishes, 0 orders, no confirmation; authenticated catalogue probe not run.

### Intent 32: PASS

Original request: make it two. Expected: {"asks_clarifying_question":true}. Actual: 0 structured dishes, 0 orders, no confirmation; authenticated catalogue probe not run.

### Intent 39: PASS

Original request: make it two. Expected: {"asks_clarifying_question":true}. Actual: 0 structured dishes, 0 orders, no confirmation; authenticated catalogue probe not run.

### Intent 28: PASS

Original request: a vegetarian dinner without dairy under 350. Expected: {"diet_ok":true,"no_allergen":"dairy","max_total":350}. Actual: 12 structured dishes, 0 orders, no confirmation; authenticated catalogue probe not run.

## Limitations

The original 40-intent dataset contains no compound-allergen intent; no scenario was substituted. Server cost is an estimate using configured model rates, not actual billing. Smoke reports remain separate.

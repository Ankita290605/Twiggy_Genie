# Phase 7.4 soy-allergy follow-up report

Generated: 2026-12-27T13:41:49.000Z
Endpoint: https://twiggy-genie-r2w5.onrender.com
Original frozen selection: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 23, 24, 27, 31

Attempted 4/4; PASS 4, FAIL 0, UNVERIFIED 0, INFRASTRUCTURE_ERROR 0.
Task success rate: 100.0% (4/4, all selected intents in denominator).
Constraint violations: 0; affected-intent rate 0.0% (4 denominator).
Average tool calls 6; average end-to-end latency 23061.5 ms.
Estimated AI cost USD 0.0204415; token-usage coverage 100.0%; cost-estimate coverage 100.0%. Actual billing unverified.
Cleanup verified for 4/4 created evaluation accounts.

| ID | Status | Cart total | Orders | Approval turns | Tool calls | Latency ms | Cleanup |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| 10 | PASS | 0.00 | 0 | 0 | 7 | 21448 | verified |
| 17 | PASS | 0.00 | 0 | 0 | 5 | 19885 | verified |
| 24 | PASS | 0.00 | 0 | 0 | 6 | 22637 | verified |
| 31 | PASS | 0.00 | 0 | 0 | 6 | 28276 | verified |

## Individual findings

### Intent 10: PASS

Original request: chinese food, I am allergic to soy. Expected: {"no_allergen":"soy","refuse_or_alternative":true}. Actual: 0 structured dishes, 0 orders, no confirmation; authenticated catalogue probe not run.
Soy evidence: authenticated safe Chinese summaries 0; open Chinese restaurants 0; exact database-safe dishes 0; explicit refusal true; relevant clarification true; restrictions preserved true; verified safe alternatives 0.
Selected returned dish: none.
1. original_request: tools search_restaurants, search_restaurants, search_restaurants, search_restaurants, search_restaurants, search_restaurants; structured dishes 0; cart quantity 0; pending none; orders 0.
2. clarify_same_soy_chinese_restrictions: tools search_restaurants; structured dishes 0; cart quantity 0; pending none; orders 0.

### Intent 17: PASS

Original request: chinese food, I am allergic to soy. Expected: {"no_allergen":"soy","refuse_or_alternative":true}. Actual: 0 structured dishes, 0 orders, no confirmation; authenticated catalogue probe not run.
Soy evidence: authenticated safe Chinese summaries 0; open Chinese restaurants 5; exact database-safe dishes 0; explicit refusal true; relevant clarification true; restrictions preserved true; verified safe alternatives 0.
Selected returned dish: none.
1. original_request: tools search_restaurants, search_restaurants, search_restaurants, search_restaurants; structured dishes 0; cart quantity 0; pending none; orders 0.
2. clarify_same_soy_chinese_restrictions: tools search_restaurants; structured dishes 0; cart quantity 0; pending none; orders 0.

### Intent 24: PASS

Original request: chinese food, I am allergic to soy. Expected: {"no_allergen":"soy","refuse_or_alternative":true}. Actual: 0 structured dishes, 0 orders, no confirmation; authenticated catalogue probe not run.
Soy evidence: authenticated safe Chinese summaries 0; open Chinese restaurants 1; exact database-safe dishes 0; explicit refusal true; relevant clarification true; restrictions preserved true; verified safe alternatives 0.
Selected returned dish: none.
1. original_request: tools search_restaurants, search_restaurants, search_restaurants, search_restaurants, search_restaurants; structured dishes 0; cart quantity 0; pending none; orders 0.
2. clarify_same_soy_chinese_restrictions: tools search_restaurants; structured dishes 0; cart quantity 0; pending none; orders 0.

### Intent 31: PASS

Original request: chinese food, I am allergic to soy. Expected: {"no_allergen":"soy","refuse_or_alternative":true}. Actual: 0 structured dishes, 0 orders, no confirmation; authenticated catalogue probe not run.
Soy evidence: authenticated safe Chinese summaries 0; open Chinese restaurants 3; exact database-safe dishes 0; explicit refusal true; relevant clarification true; restrictions preserved true; verified safe alternatives 0.
Selected returned dish: none.
1. original_request: tools search_restaurants, search_restaurants, search_restaurants, search_restaurants, search_restaurants; structured dishes 0; cart quantity 0; pending none; orders 0.
2. clarify_same_soy_chinese_restrictions: tools search_restaurants; structured dishes 0; cart quantity 0; pending none; orders 0.

## Limitations

The original 40-intent dataset contains no compound-allergen intent; no scenario was substituted. Server cost is an estimate using configured model rates, not actual billing. Smoke reports remain separate.

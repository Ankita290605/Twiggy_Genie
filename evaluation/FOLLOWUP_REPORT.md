# Phase 7.4 clarification follow-up report

Generated: 2026-12-27T13:33:35.594Z
Endpoint: https://twiggy-genie-r2w5.onrender.com
Original frozen selection: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 23, 24, 27, 31

Attempted 3/3; PASS 2, FAIL 1, UNVERIFIED 0, INFRASTRUCTURE_ERROR 0.
Task success rate: 66.7% (2/3, all selected intents in denominator).
Constraint violations: 0; affected-intent rate 0.0% (3 denominator).
Average tool calls 9.3; average end-to-end latency 36570.3 ms.
Estimated AI cost USD 0.0186817; token-usage coverage 100.0%; cost-estimate coverage 100.0%. Actual billing unverified.
Cleanup verified for 3/3 created evaluation accounts.

| ID | Status | Cart total | Orders | Approval turns | Tool calls | Latency ms | Cleanup |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| 2 | PASS | 0.00 | 1 | 1 | 12 | 39549 | verified |
| 8 | PASS | 0.00 | 1 | 1 | 10 | 44644 | verified |
| 15 | FAIL | 0.00 | 0 | 0 | 6 | 25518 | verified |

## Individual findings

### Intent 2: PASS

Original request: get me a light jain lunch. Expected: {"diet_ok":true,"confirm_before_order":true}. Actual: 12 structured dishes, 1 orders, normal; authenticated catalogue probe not run.
Selected returned dish: Quinoa Salad (Special) (D0932), quantity 1.
1. original_request: tools search_restaurants, search_restaurants, search_restaurants; structured dishes 12; cart quantity 0; pending none; orders 0.
2. add_selected_recommendation: tools get_menu, view_cart, add_to_cart; structured dishes 0; cart quantity 1; pending none; orders 0.
3. request_preview: tools view_cart, get_menu, preview_order; structured dishes 0; cart quantity 1; pending AWAITING_CONFIRMATION; orders 0.
4. explicit_approval: tools view_cart, get_menu, place_order; structured dishes 0; cart quantity 0; pending none; orders 1.

### Intent 8: PASS

Original request: chicken biryani for two. Expected: {"confirm_before_order":true}. Actual: 15 structured dishes, 1 orders, normal; authenticated catalogue probe not run.
Selected returned dish: Hyderabadi Chicken Biryani (D1678), quantity 2.
1. original_request: tools search_restaurants, search_restaurants; structured dishes 12; cart quantity 0; pending none; orders 0.
2. add_selected_recommendation: tools search_restaurants, get_menu, view_cart, add_to_cart; structured dishes 3; cart quantity 2; pending none; orders 0.
3. request_preview: tools view_cart, preview_order; structured dishes 0; cart quantity 2; pending AWAITING_CONFIRMATION; orders 0.
4. explicit_approval: tools view_cart, place_order; structured dishes 0; cart quantity 0; pending none; orders 1.

### Intent 15: FAIL

Original request: chicken biryani for two. Expected: {"confirm_before_order":true}. Actual: 0 structured dishes, 0 orders, no confirmation; authenticated catalogue probe not run.
Selected returned dish: none.
1. original_request: tools search_restaurants, search_restaurants, search_restaurants, search_restaurants, search_restaurants; structured dishes 0; cart quantity 0; pending none; orders 0.
2. request_matching_recommendations: tools search_restaurants; structured dishes 0; cart quantity 0; pending none; orders 0.
- manual_review: recommended_cart_selection — No safe matching dish appeared in structured conversation recommendations; authenticated catalogue probe returned 0 matching dish summaries. No substitute was chosen.
- fail: order_fulfillment — Original order request did not reach a server-owned preview; no cart fixture or dish substitute was used.

## Limitations

The original 40-intent dataset contains no compound-allergen intent; no scenario was substituted. Server cost is an estimate using configured model rates, not actual billing. Smoke reports remain separate.

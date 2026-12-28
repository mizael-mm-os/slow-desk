# 6. Suggestions: a rule first

**Going back: easy.** The store also sells without suggestions.

**Problem.** Whoever buys a dripper needs filters. A bad suggestion costs trust.

**Choice.** Show what fits first, then pairs often bought together, then the most ordered. Say why each one appears.

**Starting point.** Four written rules and 300 generated orders. They test the calculation; they do not show that suggestions increase sales.

**If it fails today.** The store keeps the last good list, or sells without suggestions.

**How it grows.** Near 100 products, compare what each product is. Consider a larger model only with millions of interactions.

**Proof.**
- [Calculation](../../src/modules/suggestions/learn.ts)
- [Logic tests](../../tests/logic/suggestions.test.ts), including few orders and no pattern
- [Measurements](../measurements.md#suggestions): with no pattern, 11.8% of the generated histories still showed a pair by chance

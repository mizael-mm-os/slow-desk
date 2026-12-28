# 7. No search yet

**Going back: easy.** Search can be added without changing orders or payments.

**Problem.** Search needs an index, handling for typing mistakes and a useful page when nothing is found. Nine products do not need that.

**Choice.** Do not build it. Show every product on one page, on three shelves.

**Starting point.** Brew, Write and Desk, with three products each.

**If it fails today.** Someone looking for a name uses the browser's own "find in page".

**How it grows.** When the products no longer fit comfortably on one page, or visitors ask for items the store already has, start with PostgreSQL text search. Add a separate search service only if that is not enough.

**Proof.**
- [Catalog](../../db/003_seed.sql): nine products
- [Shelves](../../src/ui/shop/shelves.tsx)
- No test covers this decision, because nothing was built.

# 1. One PostgreSQL database

**Going back: hard.** Many of the store's rules live in the database itself.

**Problem.** An order, its stock, its money and its record to send must never disagree.

**Choice.** Keep them in one PostgreSQL database and save them together.

**Starting point.** One database for the store and a separate one for the lab, on the same server.

**If it fails today.** Unfinished changes are undone. Orders stop until it returns. There is no backup or second copy: demo orders last 24 hours.

**How it grows.** When writes stay slow after the queries are tuned, move to a larger server. When losing orders is not acceptable, add backups and a standby copy.

**Proof.**
- [Tables and rules](../../db/001_tables.sql)
- [Orders tests](../../tests/db/orders.test.ts): "one missing item saves nothing, not even the new shop" and "the shelf always adds up, even against the owner"

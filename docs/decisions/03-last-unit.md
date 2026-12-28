# 3. Take the last unit in one step

**Going back: easy.** The stock rule lives in one file.

**Problem.** Many people want the last unit at the same moment.

**Choice.** Check and take it in one step, then hold it for 15 minutes while the payment arrives.

**Starting point.** One row per item. The database makes buyers of the same item take turns.

**If it fails today.** The order is undone whole. The sender returns unpaid units to the shelf. An abandoned order can hold a unit until then.

**How it grows.** When buyers start to read "busy" because they waited too long for the same item, use one row per unit. Then they stop waiting for each other.

![One run: 13 lamps sold without protection, 1 with it](../images/last-lamp.png)

**Proof.**
- [Stock](../../src/modules/stock.ts), function `setAside`
- [Last unit test](../../tests/db/heavy/last-unit.test.ts): 50 purchases at once, 20 rounds
- [Lab test](../../tests/db/heavy/lab-race.test.ts), against the unprotected store

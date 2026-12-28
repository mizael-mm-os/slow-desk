# 2. One app, split into modules

**Going back: easy.** A module can move out when there is a reason.

**Problem.** Separate services add network failures and more things to run. A store this small gains little from them.

**Choice.** One app, with a folder for each subject: stock, orders, payments, suggestions.

**Starting point.** Two processes share the same code: the app and the sender.

**If it fails today.** If the sender stops, card purchases continue. Transfers, reports and expired holds wait. If the app stops, the store stops.

**How it grows.** When one part needs its own release schedule or more machines, it moves out first. The boundaries are a convention today. Next: a check that enforces them.

**Proof.**
- [Modules](../../src/modules) and the [sender process](../../scripts/sender.ts)
- [Sender tests](../../tests/db/sender.test.ts): "two senders at the same time never send twice"

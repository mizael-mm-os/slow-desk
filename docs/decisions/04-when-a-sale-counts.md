# 4. A sale counts when the payment is confirmed

**Going back: hard.** Every total and report depends on this meaning.

**Problem.** A click is not money. The confirmation can also arrive more than once.

**Choice.** Count the sale only when a signed payment message arrives. Save the message number in the same step as the money.

**Starting point.** One database, one entry per message.

**If it fails today.** The step is undone whole and the message is sent again. If a late payment finds no stock, the refund is recorded in the same step.

**How it grows.** When messages arrive faster than the store can answer, put a queue in front.

**Proof.**
- [Receiving a payment](../../src/modules/payments/receive.ts)
- [Payment tests](../../tests/db/payments.test.ts): "10 equal notices at the same time put the money in the till once" and "a late payment without units is refunded in the same act"

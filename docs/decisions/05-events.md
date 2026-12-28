# 5. A queue in the same database

**Going back: easy.** Only the sender knows where records go.

**Problem.** The tool that counts sales stops. Sales continue, but their records are lost.

**Choice.** Save the record with the sale, then keep trying to send it. If the buyer said no, nothing is saved to send.

**Starting point.** A queue table and one sender. A record may be sent twice, so its key makes it count once.

**If it fails today.** Records wait and sales continue. After 8 failed tries, a record stops until a person runs `npm run sender -- --retry-stuck`.

**How it grows.** When the oldest waiting record keeps getting older in `npm run status`, run more senders. When several systems need to reread the same events, add a message broker.

**Proof.**
- [Queue](../../src/modules/queue.ts) and [sending](../../src/modules/outbox.ts)
- [Sender tests](../../tests/db/sender.test.ts): "the destination goes down and comes back: nothing is lost"

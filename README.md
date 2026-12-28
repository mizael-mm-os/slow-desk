# Slow Desk

**Every order, from the click to the money in the bank.**

A small demo store that shows its receipt. Buy something, then try to break it.

![The store, with an empty receipt on the right](docs/images/store.png)

> This is a demo. Products are fictional, payments are simulated and suggestions come from generated orders. The database and its rules are real.

## 30 seconds: three problems

Each test runs the same event through two stores. The unprotected one was written to fail in a common way.

| What you do | Unprotected store | Protected store |
|---|---|---|
| Send one payment message 3 times | Records 3 sales | Records 1 sale |
| Let 50 buyers want the last lamp | Sells it several times | Sells it once |
| Stop the sales tool while 5 people buy | Loses 5 records | Keeps them, then sends them |

![Result of the three tests in one run](docs/images/three-problems.png)

## 3 minutes: run it

You need Node 24 and Docker.

```bash
npm install
npm run setup
npm run dev
```

In a second terminal:

```bash
npm run sender
```

Open http://127.0.0.1:3210 and follow the tour. The sender confirms bank transfers, sends sales to the report and returns unpaid items to the shelf. More in [Running](docs/running.md).

## 15 minutes: how it works

```mermaid
flowchart LR
  B[Browser] --> A[One app<br/>catalog, stock, orders,<br/>payments, suggestions]
  P[Payment simulator] -->|signed message| A
  A -->|orders, stock,<br/>money, queue| D[(PostgreSQL)]
  S[Sender] -->|takes what is due| D
  S -->|one key per sale| R[Sales report]
  A -->|three tests| L[(Separate lab database)]
```

The money and the record to send are saved together or not at all. The sales report is a table in the same database, standing in for an outside tool.

### Decisions

Each one is a starting point, with what happens if it fails and what would change it.

| Decision | Going back |
|---|---|
| [One PostgreSQL database](docs/decisions/01-database.md) | Hard |
| [One app, split into modules](docs/decisions/02-one-app.md) | Easy |
| [Take the last unit in one step](docs/decisions/03-last-unit.md) | Easy |
| [A sale counts when the payment is confirmed](docs/decisions/04-when-a-sale-counts.md) | Hard |
| [A queue in the same database](docs/decisions/05-events.md) | Easy |
| [Suggestions: a rule first](docs/decisions/06-suggestions.md) | Easy |
| [No search yet](docs/decisions/07-no-search.md) | Easy |
| [Hosting on one server (planned)](docs/decisions/08-hosting.md) | Easy |

### Measured

On a busy laptop, 2026-12-27 and 28. Times vary a lot; the protected counts never did.

| Test | Result |
|---|---|
| 50 purchases of the last unit at once, 20 rounds | 1 sold every round, median 221 ms |
| Same problem in the lab, 20 rounds | Protected: 1 sold every round. Unprotected: 3 to 19 |
| Same message 3 times, 20 rounds | Protected: 1 sale every round. Unprotected: 3 |
| Sales tool down for 5 sales, 1 round | Protected: 5 delivered later. Unprotected: 5 lost |

The unprotected store pauses 60 ms between looking and selling, which makes the race easy to see. Method and limits: [Measurements](docs/measurements.md).

### Not built, and why

- **Real payments and a real sales tool.** Anyone can test without a card or an account.
- **Search.** Nine products fit on one page.
- **Separate services or a message broker.** One app and one database cover this size.
- **A suggestion model.** There is no real purchase history to learn from.

### Next

1. Put the store online, with the limits in [Running](docs/running.md).
2. Connect a payment provider in test mode.
3. Send sales to an outside tool.

[MIT license](LICENSE). Found a security problem? See [SECURITY.md](SECURITY.md).

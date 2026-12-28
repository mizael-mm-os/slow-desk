# Measurements

Only measured numbers. Each line says when, where and under which load.

**Machine:** laptop, AMD Ryzen 5 3500U, 10 GB of RAM, Windows 11, Node 24.22.1, PostgreSQL 17 in Docker limited to 256 MB, 8 connections per pool.
**Load:** a dozen other containers were running. CPU samples taken between runs read 49% and 100%. Times are therefore pessimistic and vary a lot; the counts do not.
**Date:** 2026-12-27.

| What | Command | Result | Time |
|---|---|---|---|
| 50 purchases of the last unit at the same instant, 20 rounds in a row | `npm run test:race` | 1 sold in all 20 rounds | 169 to 431 ms per round, median 221 ms |
| The same, in the slowest run, on a busier machine and before the change below | same | 1 sold in all 20 rounds | 934 to 5,498 ms per round, median 1,871 ms |
| Lab, 50 buyers over 300 ms, 1 lamp, 20 rounds, unprotected side pausing 60 ms | `npm run test:lab-race` | Store: 1 sold in all 20. Unprotected: 3 to 19 sold | Median 317 ms for the store, 306 ms unprotected |
| Lab, the same notice 3 times at once, 20 rounds | `npm run test:lab` | Store: 1 sale in all 20. Unprotected: 3 in all 20 | Median 267 ms for both sides together |
| Lab, 5 sales with tracking down, then back, 1 round | `npm run test:lab` | Store: 5 waiting, then 5 delivered in 10 attempts. Unprotected: 5 lost | 2,268 ms, including the real wait before the second attempt |

## Where the difference comes from

Both sides let the same 50 buyers in over 300 ms, so neither can finish much earlier than that. What is left is work:

- The unprotected side makes 1 trip to the database for a refused buyer. The store made 9: open the transaction, check the shop, look for a repeated click, read the price, write the order, look for declined orders, try to take the unit, undo everything and read the current stock for the answer.
- Each trip took about 2 ms, so one refused buyer cost 20.4 ms alone. The 50 buyers share 7 connections, and the rest is waiting for a free one. On a busy machine each trip gets slower and the line grows: that is how the same code measured from 335 to 1,570 ms.

**What changed:** the store now reads the stock together with the price. If the unit is already gone, it refuses before writing anything, with 3 trips fewer. The unit is still taken by the conditional update, so this early look can only refuse, never sell.

| 20 rounds each, minutes apart | Before | After |
|---|---|---|
| One refused buyer alone, median | 20.4 ms | 15.7 ms |
| 50 buyers at the same instant, median | 331 ms | 221 ms |
| Lab, store side, median | 335 ms | 319 ms |

The remaining trips stay on purpose: they recognize a repeated click, keep each shop apart and undo cleanly.

## Suggestions

Date: 2026-12-28. Generated orders; this does not prove it increases sales. It shows that the calculation finds a known pattern and stays quiet when there is none.

Each line is 400 generated histories, seeds 1 to 400. Four pairs were planted: when the first product is in the basket, the second is added 40% of the time. Run with `npm run test:logic`.

| World | Orders | Planted pairs found, average | Histories with all 4 found | Histories with at least one pair that was not planted |
|---|---:|---:|---:|---:|
| Planted pairs, few orders | 40 | 0 of 4 | 0% | 0% |
| Planted pairs | 300 | 3.94 of 4 | 94.3% | 4.8% |
| No pattern at all | 300 | none planted | none planted | 11.8% |

In the world with no pattern, about 1 history in 8 still shows a pair that is only chance, because every product is compared with the 8 others. The planted pairs are strong; weaker ones would need more orders.

The store uses one of these histories, with a fixed seed and 300 orders over 120 days. In it, all 4 planted pairs are found and no other.

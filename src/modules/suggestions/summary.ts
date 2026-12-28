import type { ShopView, Suggestion } from "../../contract.ts";
import { transaction, type Database, type Query } from "../../server/db.ts";
import { generateHistory, HISTORY_ORDERS, HISTORY_SEED } from "./history.ts";
import { rank, type PastOrder, type Rule } from "./learn.ts";

export type Learned = Pick<ShopView, "suggestions" | "learnedFrom">;

const LEARNING_LOCK = 3213;

export const nothingLearned = (): Learned => ({ suggestions: {}, learnedFrom: { orders: 0, generated: true } });

async function fillHistory(tx: Query) {
  const { rowCount } = await tx.query("select 1 from history_order limit 1");
  if (rowCount) return;
  const orders = generateHistory({ seed: HISTORY_SEED, orders: HISTORY_ORDERS, planted: true });
  await tx.query("insert into history_order (id, days_ago) select * from unnest($1::integer[], $2::integer[])", [orders.map((_, index) => index + 1), orders.map(({ daysAgo }) => daysAgo)]);
  const items = orders.flatMap(({ products }, index) => products.map((product) => ({ order: index + 1, product })));
  await tx.query("insert into history_item (order_id, product_id) select * from unnest($1::integer[], $2::text[])", [items.map(({ order }) => order), items.map(({ product }) => product)]);
}

async function readHistory(tx: Query) {
  const { rows } = await tx.query<PastOrder>(
    `select o.days_ago as "daysAgo", array_agg(i.product_id order by i.product_id) as products
     from history_order o join history_item i on i.order_id = o.id group by o.id order by o.id`,
  );
  return rows;
}

export function learn(owner: Database) {
  return transaction(owner, async (tx) => {
    await tx.query("select pg_advisory_xact_lock($1)", [LEARNING_LOCK]);
    await fillHistory(tx);
    const { rows: products } = await tx.query<{ id: string }>("select id from product order by position");
    const { rows: rules } = await tx.query<Rule>("select product_id as product, suggests, rule from product_rule");
    const orders = await readHistory(tx);
    const ranked = rank(products.map(({ id }) => id), rules, orders);
    await tx.query("delete from suggestion");
    for (const [product, list] of Object.entries(ranked)) {
      for (const [index, { product: suggests, reason }] of list.entries()) {
        const numbers = reason.kind === "fits" ? [reason.rule, null, null] : [null, reason.orders, reason.of];
        await tx.query("insert into suggestion (product_id, position, suggests, kind, rule, orders, out_of) values ($1, $2, $3, $4, $5, $6, $7)", [product, index + 1, suggests, reason.kind, ...numbers]);
      }
    }
    await tx.query("insert into suggestion_source (orders) values ($1) on conflict (only_row) do update set orders = excluded.orders, learned_at = now()", [orders.length]);
    return { orders: orders.length, together: Object.values(ranked).flat().filter(({ reason }) => reason.kind === "together").length };
  });
}

type Row = { product: string; suggests: string; kind: Suggestion["reason"]["kind"]; rule: string; orders: number; of: number; total: number };

export async function readSummary(db: Query): Promise<Learned> {
  const { rows } = await db.query<Row>(
    `select s.product_id as product, s.suggests, s.kind, s.rule, s.orders, s.out_of as of, r.orders as total
     from suggestion s cross join suggestion_source r
     order by s.product_id, s.position`,
  );
  const learned = nothingLearned();
  for (const { product, suggests, kind, rule, orders, of, total } of rows) {
    learned.learnedFrom.orders = total;
    (learned.suggestions[product] ??= []).push({ product: suggests, reason: kind === "fits" ? { kind, rule } : { kind, orders, of } });
  }
  return learned;
}

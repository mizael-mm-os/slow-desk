import type { Query } from "../server/db.ts";

export type StatusReport = {
  oldestInQueueSeconds: number;
  stuck: number;
  expiredHoldsNotReleased: number;
  tillDifferenceCents: number;
  stockDifferenceUnits: number;
  activeShops: number;
  errorsLastHour: number;
};

export async function readStatus(db: Query) {
  const { rows } = await db.query<StatusReport>(
    `with queue as (
       select status, created_at from outbox where status <> 'sent'
       union all
       select status, created_at from bank_notice where status <> 'sent'
     ), till as (
       select o.total_cents, o.status,
         coalesce((select sum(l.amount_cents) from ledger l where l.shop_id = o.shop_id and l.order_id = o.id), 0)
           - coalesce((select sum(r.amount_cents) from refund r where r.shop_id = o.shop_id and r.order_id = o.id), 0) as kept
       from orders o
     ), shelf as (
       select i.shop_id, i.variant_id,
         coalesce(sum(i.quantity) filter (where h.status = 'active'), 0) as held,
         coalesce(sum(i.quantity) filter (where h.status = 'used'), 0) as sold
       from order_item i join hold h on h.shop_id = i.shop_id and h.order_id = i.order_id
       group by i.shop_id, i.variant_id
     )
     select
       (select coalesce(floor(extract(epoch from now() - min(created_at))), 0)::integer from queue where status = 'waiting') as "oldestInQueueSeconds",
       (select count(*)::integer from queue where status = 'stuck') as stuck,
       (select count(*)::integer from hold where status = 'active' and expires_at <= now()) as "expiredHoldsNotReleased",
       (select coalesce(sum(abs(kept - case when status = 'paid' then total_cents else 0 end)), 0)::integer from till) as "tillDifferenceCents",
       (select coalesce(sum(abs(s.held - coalesce(shelf.held, 0)) + abs(s.sold - coalesce(shelf.sold, 0))), 0)::integer
          from stock s left join shelf on shelf.shop_id = s.shop_id and shelf.variant_id = s.variant_id) as "stockDifferenceUnits",
       (select count(*)::integer from shop where expires_at > now()) as "activeShops",
       (select coalesce(sum(total), 0)::integer from error_count where minute > now() - interval '1 hour') as "errorsLastHour"`,
  );
  return rows[0]!;
}

export const needsAttention = (report: StatusReport) =>
  report.oldestInQueueSeconds > 300 || report.stuck > 0 || report.expiredHoldsNotReleased > 0 || report.tillDifferenceCents > 0 || report.stockDifferenceUnits > 0;

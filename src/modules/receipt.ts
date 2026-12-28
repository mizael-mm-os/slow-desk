import type { ReceiptKind, ReceiptLine, ReceiptView } from "../contract.ts";
import type { Query } from "../server/db.ts";

type NewLine = { kind: ReceiptKind; amountCents?: number; count?: number };

export async function print(tx: Query, shopId: string, orderId: string, lines: NewLine[]) {
  const { rows } = await tx.query<{ last_line: number }>("update shop set last_line = last_line + $2, last_active_at = now() where id = $1 returning last_line", [shopId, lines.length]);
  const first = rows[0]!.last_line - lines.length + 1;
  for (const [index, { kind, amountCents, count }] of lines.entries()) {
    await tx.query("insert into receipt_line (shop_id, id, order_id, kind, amount_cents, count) values ($1, $2, $3, $4, $5, $6)", [
      shopId, first + index, orderId, kind, amountCents ?? null, count ?? null,
    ]);
  }
}

export async function readReceipt(db: Query, shopId: string | null, after: number): Promise<ReceiptView> {
  if (!shopId) return { lines: [], last: after };
  const { rows } = await db.query<Omit<ReceiptLine, "at"> & { at: Date }>(
    `select l.id, l.at, o.code as "order", l.kind, l.amount_cents as "amountCents", l.count
     from receipt_line l
     join orders o on o.shop_id = l.shop_id and o.id = l.order_id
     join shop s on s.id = l.shop_id and s.expires_at > now()
     where l.shop_id = $1 and l.id > $2
     order by l.id
     limit 200`,
    [shopId, after],
  );
  const lines = rows.map((line) => ({ ...line, at: line.at.toISOString() }));
  return { lines, last: lines.at(-1)?.id ?? after };
}

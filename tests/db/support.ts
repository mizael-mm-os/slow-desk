import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import pg from "pg";
import { appUrl, migrate, ownerUrl } from "../../scripts/migrate.ts";
import type { CreateOrder } from "../../src/contract.ts";
import type { Database } from "../../src/server/db.ts";

process.loadEnvFile(".env.db");

export async function prepare(name: string, { lab = false } = {}) {
  const store = `${name}_store`;
  const labName = `${name}_lab`;
  Object.assign(process.env, {
    STORE_MODE: "local",
    STORE_URL: "http://127.0.0.1:3210",
    INTERNAL_URL: "http://127.0.0.1:3210",
    DATABASE_URL: appUrl(store),
    LAB_DATABASE_URL: appUrl(labName),
    NOTICE_SECRET: "test-notice-secret-with-32-characters",
    LIMIT_SECRET: "test-limit-secret-with-32-characters-",
    SHOP_SECRET: "test-shop-secret-with-32-characters--",
    MAX_SHOPS: "500",
    TRUSTED_PROXY: "nginx",
    SHOPS_PER_ADDRESS: "30",
  });
  const database = lab ? labName : store;
  const admin = new pg.Client(ownerUrl("postgres"));
  await admin.connect();
  await admin.query(`drop database if exists ${database} with (force)`);
  await admin.query(`create database ${database}`);
  await migrate(database, { lab });
  const owner = new pg.Pool({ connectionString: ownerUrl(database), max: 2 });
  const { openPool } = await import("../../src/server/db.ts");
  const db = openPool(appUrl(database), 8);
  return {
    db,
    owner,
    again: () => migrate(database, { lab }),
    async close() {
      await db.end();
      await owner.end();
      for (let tries = 0; tries < 50; tries++) {
        const { rowCount } = await admin.query("select 1 from pg_stat_activity where datname = $1", [database]);
        if (!rowCount) break;
        await sleep(50);
      }
      await admin.query(`drop database if exists ${database} with (force)`);
      await admin.end();
    },
  };
}

export const prices: Record<string, number> = { lamp: 6800, dripper: 3200, filters: 900, "mug-green": 1800, pen: 2400, refills: 800, timer: 2800, tray: 2200 };

export function request(items: Record<string, number>, changes: Partial<CreateOrder> = {}): CreateOrder {
  return {
    key: randomUUID(),
    items: Object.entries(items).map(([variant, quantity]) => ({ variant, quantity, seenPriceCents: prices[variant]! })),
    method: "card",
    measure: true,
    ...changes,
  };
}

export async function brokenStock(db: Database, shopId?: string) {
  const { rows } = await db.query<{ broken: number }>(
    `select count(*)::integer as broken from stock s join variant v on v.id = s.variant_id
     where ($1::uuid is null or s.shop_id = $1) and (s.opening <> v.initial_stock or s.available + s.held + s.sold <> s.opening
       or s.held <> (select coalesce(sum(i.quantity), 0) from order_item i join hold h on h.order_id = i.order_id and h.status = 'active' where i.shop_id = s.shop_id and i.variant_id = s.variant_id)
       or s.sold <> (select coalesce(sum(i.quantity), 0) from order_item i join orders o on o.id = i.order_id and o.status = 'paid' where i.shop_id = s.shop_id and i.variant_id = s.variant_id))`,
    [shopId ?? null],
  );
  return rows[0]!.broken;
}

revoke all on schema public from public;
grant usage on schema public to app;

grant select on product, variant to app;
grant select, insert on shop, stock, orders, order_item, hold, notice, ledger, refund, outbox, report_entry, receipt_line to app;
grant update (last_line) on shop to app;
grant update (available, held, sold) on stock to app;
grant update (status, updated_at) on orders to app;
grant update (status) on hold to app;
grant update (status, attempts, next_attempt_at, last_error, sent_at) on outbox to app;
grant select, insert, delete, update (total) on rate_limit to app;

revoke all on function purge_shops(integer), keep_settled_orders(), limit_refunds() from public;
grant execute on function purge_shops(integer) to app;

alter table shop add column last_active_at timestamptz not null default now();
create index shop_last_active_at on shop (last_active_at);
grant update (last_active_at) on shop to app;

alter table rate_limit add column expires_at timestamptz not null default now() + interval '1 hour';
create index rate_limit_expires_at on rate_limit (expires_at);
drop index rate_limit_window;

create table error_count (
  minute timestamptz not null,
  source text not null check (char_length(source) <= 60),
  total integer not null,
  primary key (minute, source)
);
grant select, insert, delete, update (total) on error_count to app;

create table bank_notice (
  id bigint generated always as identity primary key,
  shop_id uuid not null,
  order_id uuid not null,
  key text not null unique,
  payload jsonb not null,
  status text not null default 'waiting' check (status in ('waiting', 'sent', 'stuck')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error text check (char_length(last_error) <= 300),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  check ((status = 'sent') = (sent_at is not null)),
  foreign key (shop_id, order_id) references orders (shop_id, id) on delete cascade
);
create index bank_notice_order on bank_notice (shop_id, order_id);
create index bank_notice_due on bank_notice (next_attempt_at) where status = 'waiting';
grant select, insert, update (status, attempts, next_attempt_at, last_error, sent_at) on bank_notice to app;

alter table notice drop constraint notice_outcome_check;
alter table notice add constraint notice_outcome_check
  check (outcome in ('applied', 'no_effect', 'mismatch', 'excess', 'payment_reused'));

alter table refund add column payment_id text;
update refund r set payment_id = l.payment_id from ledger l where l.order_id = r.order_id;
alter table refund alter column payment_id set not null;
alter table refund drop constraint refund_shop_id_order_id_fkey;

alter table ledger add column kind text not null default 'order' check (kind in ('order', 'excess'));
alter table ledger drop constraint ledger_order_id_key;
alter table ledger drop constraint ledger_shop_id_order_id_key;
alter table ledger add constraint ledger_payment_of_order unique (shop_id, order_id, payment_id);
create unique index ledger_one_sale_per_order on ledger (order_id) where kind = 'order';

alter table refund add constraint refund_of_payment
  foreign key (shop_id, order_id, payment_id) references ledger (shop_id, order_id, payment_id) on delete cascade;

create or replace function limit_refunds() returns trigger language plpgsql as $$
declare
  paid integer;
  returned integer;
begin
  perform 1 from orders where shop_id = new.shop_id and id = new.order_id for update;
  select amount_cents into paid from ledger where payment_id = new.payment_id;
  select coalesce(sum(amount_cents), 0) into returned from refund where payment_id = new.payment_id;
  if paid is null or returned + new.amount_cents > paid then
    raise exception 'refund is larger than what was paid' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create index refund_payment on refund (payment_id);

create function make_room() returns integer
  language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  with doomed as (
    select s.id from public.shop s
    where s.expires_at < now()
      or (s.last_active_at < now() - interval '30 minutes'
        and not exists (select 1 from public.hold h where h.shop_id = s.id and h.status = 'active')
        and not exists (select 1 from public.bank_notice b where b.shop_id = s.id and b.status = 'waiting'))
    order by s.expires_at >= now(),
      exists (select 1 from public.outbox o where o.shop_id = s.id and o.status = 'waiting'),
      s.last_active_at
    limit 1
    for update of s skip locked
  ), gone as (
    delete from public.shop where id in (select id from doomed) returning 1
  )
  select count(*)::integer from gone;
$$;
revoke all on function make_room() from public;
grant execute on function make_room() to app;

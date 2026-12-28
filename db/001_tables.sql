create table product (
  id text primary key check (id ~ '^[a-z]{1,40}$'),
  category text not null check (category in ('brew', 'write', 'desk')),
  position integer not null unique
);

create table variant (
  id text primary key check (id ~ '^[a-z-]{1,60}$'),
  product_id text not null references product (id),
  option text,
  price_cents integer not null check (price_cents > 0),
  initial_stock integer not null check (initial_stock >= 0),
  position integer not null unique,
  unique nulls not distinct (product_id, option)
);

create table shop (
  id uuid primary key,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  last_line integer not null default 0
);

create index shop_expires_at on shop (expires_at);

create table stock (
  shop_id uuid not null references shop (id) on delete cascade,
  variant_id text not null references variant (id),
  opening integer not null,
  available integer not null check (available >= 0),
  held integer not null default 0 check (held >= 0),
  sold integer not null default 0 check (sold >= 0),
  primary key (shop_id, variant_id),
  constraint stock_always_adds_up check (available + held + sold = opening)
);

create table orders (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shop (id) on delete cascade,
  key uuid not null,
  code text not null check (code ~ '^[0-9A-HJKMNP-TV-Z]{6}$'),
  status text not null default 'awaiting' check (status in ('awaiting', 'paid', 'declined', 'expired', 'refunded')),
  method text not null check (method in ('card', 'transfer')),
  measure boolean not null,
  total_cents integer not null check (total_cents > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_id, id),
  unique (shop_id, key),
  unique (shop_id, code)
);

create table order_item (
  shop_id uuid not null,
  order_id uuid not null,
  variant_id text not null,
  quantity integer not null check (quantity between 1 and 99),
  unit_cents integer not null check (unit_cents > 0),
  primary key (shop_id, order_id, variant_id),
  foreign key (shop_id, order_id) references orders (shop_id, id) on delete cascade,
  foreign key (shop_id, variant_id) references stock (shop_id, variant_id) on delete cascade
);

create index order_item_stock on order_item (shop_id, variant_id);

create table hold (
  id bigint generated always as identity primary key,
  shop_id uuid not null,
  order_id uuid not null,
  status text not null default 'active' check (status in ('active', 'used', 'released')),
  expires_at timestamptz not null,
  foreign key (shop_id, order_id) references orders (shop_id, id) on delete cascade
);

create index hold_order on hold (shop_id, order_id);
create unique index hold_one_active_per_order on hold (order_id) where status = 'active';
create index hold_due on hold (expires_at) where status = 'active';

create table notice (
  id text primary key check (char_length(id) <= 200),
  shop_id uuid not null,
  order_id uuid not null,
  type text not null,
  payment_id text not null,
  amount_cents integer not null,
  currency text not null,
  paid boolean not null,
  outcome text not null check (outcome in ('applied', 'no_effect', 'mismatch')),
  received_at timestamptz not null default now(),
  foreign key (shop_id, order_id) references orders (shop_id, id) on delete cascade
);

create index notice_order on notice (shop_id, order_id);

create table ledger (
  id bigint generated always as identity primary key,
  shop_id uuid not null,
  order_id uuid not null unique,
  payment_id text not null unique,
  amount_cents integer not null check (amount_cents > 0),
  received_at timestamptz not null default now(),
  unique (shop_id, order_id),
  foreign key (shop_id, order_id) references orders (shop_id, id) on delete cascade
);

create table refund (
  id bigint generated always as identity primary key,
  shop_id uuid not null,
  order_id uuid not null,
  attempt text not null unique,
  amount_cents integer not null check (amount_cents > 0),
  created_at timestamptz not null default now(),
  foreign key (shop_id, order_id) references ledger (shop_id, order_id) on delete cascade
);

create index refund_order on refund (shop_id, order_id);

create table outbox (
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

create index outbox_order on outbox (shop_id, order_id);
create index outbox_due on outbox (next_attempt_at) where status = 'waiting';

create table report_entry (
  key text primary key,
  shop_id uuid not null,
  order_id uuid not null,
  amount_cents integer not null,
  received_at timestamptz not null default now(),
  foreign key (shop_id, order_id) references orders (shop_id, id) on delete cascade
);

create index report_entry_order on report_entry (shop_id, order_id);

create table receipt_line (
  shop_id uuid not null,
  id integer not null,
  order_id uuid not null,
  kind text not null check (kind in (
    'order_created', 'items_held', 'hold_released', 'notice_received', 'notice_repeated', 'payment_declined',
    'money_in', 'refund_out', 'measure_waiting', 'measure_sent', 'measure_skipped'
  )),
  amount_cents integer,
  count integer,
  at timestamptz not null default clock_timestamp(),
  primary key (shop_id, id),
  foreign key (shop_id, order_id) references orders (shop_id, id) on delete cascade
);

create index receipt_line_order on receipt_line (shop_id, order_id);

create table rate_limit (
  key text not null,
  window_start timestamptz not null,
  total integer not null,
  primary key (key, window_start)
);

create index rate_limit_window on rate_limit (window_start);

create function keep_settled_orders() returns trigger language plpgsql as $$
begin
  raise exception 'order % cannot go from % to %', old.id, old.status, new.status using errcode = 'check_violation';
end;
$$;

create trigger settled_orders_stay_settled
  before update of status on orders
  for each row
  when ((old.status = 'paid' and new.status not in ('paid', 'refunded')) or (old.status = 'refunded' and new.status <> 'refunded'))
  execute function keep_settled_orders();

create function limit_refunds() returns trigger language plpgsql as $$
declare
  paid integer;
  returned integer;
begin
  perform 1 from orders where shop_id = new.shop_id and id = new.order_id for update;
  select amount_cents into paid from ledger where shop_id = new.shop_id and order_id = new.order_id;
  select coalesce(sum(amount_cents), 0) into returned from refund where shop_id = new.shop_id and order_id = new.order_id;
  if paid is null or returned + new.amount_cents > paid then
    raise exception 'refund is larger than what was paid' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger refunds_never_pass_the_payment
  before insert on refund
  for each row
  execute function limit_refunds();

create function purge_shops(most integer) returns integer
  language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  with doomed as (
    select id from public.shop where expires_at < now() order by expires_at limit least(most, 500) for update skip locked
  ), gone as (
    delete from public.shop where id in (select id from doomed) returning 1
  )
  select count(*)::integer from gone;
$$;

create table product_rule (
  product_id text not null references product (id),
  suggests text not null references product (id),
  rule text not null unique check (rule ~ '^[a-z_]{1,40}$'),
  primary key (product_id, suggests),
  check (product_id <> suggests)
);

insert into product_rule (product_id, suggests, rule) values
  ('dripper', 'filters', 'dripper'),
  ('filters', 'dripper', 'filters'),
  ('pen', 'refills', 'pen'),
  ('refills', 'pen', 'refills');

create table history_order (
  id integer primary key,
  days_ago integer not null check (days_ago >= 0)
);

create table history_item (
  order_id integer not null references history_order (id) on delete cascade,
  product_id text not null references product (id),
  primary key (order_id, product_id)
);

create table suggestion (
  product_id text not null references product (id),
  position integer not null check (position between 1 and 4),
  suggests text not null references product (id),
  kind text not null check (kind in ('fits', 'together', 'popular')),
  rule text,
  orders integer,
  out_of integer,
  primary key (product_id, position),
  unique (product_id, suggests),
  check (product_id <> suggests),
  check (case when kind = 'fits'
    then rule is not null and orders is null and out_of is null
    else rule is null and orders is not null and out_of is not null and orders between 1 and out_of end)
);

create table suggestion_source (
  only_row boolean primary key default true check (only_row),
  orders integer not null check (orders >= 0),
  learned_at timestamptz not null default now()
);

grant select on suggestion, suggestion_source to app;

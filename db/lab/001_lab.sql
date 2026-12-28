create table naive_stock (
  variant_id text primary key,
  available integer not null
);

create table naive_sale (
  id bigint generated always as identity primary key,
  buyer integer not null,
  amount_cents integer not null
);

create table naive_ledger (
  id bigint generated always as identity primary key,
  notice_id text not null,
  amount_cents integer not null
);

create table naive_report (
  id bigint generated always as identity primary key,
  sale integer not null,
  amount_cents integer not null
);

create table lab_counter (
  lab text primary key check (lab in ('notices', 'race', 'tracking')),
  runs integer not null default 0
);

insert into lab_counter (lab) values ('notices'), ('race'), ('tracking');

create function clear_lab() returns void
  language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  delete from public.shop;
  delete from public.naive_stock;
  delete from public.naive_sale;
  delete from public.naive_ledger;
  delete from public.naive_report;
$$;

revoke all on function clear_lab() from public;
grant execute on function clear_lab() to app;
grant select, insert, update on naive_stock to app;
grant select, insert on naive_sale, naive_ledger, naive_report to app;
grant select, update (runs) on lab_counter to app;

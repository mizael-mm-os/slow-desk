alter table shop add column address text check (char_length(address) = 32);
create index shop_address on shop (address, last_active_at) where address is not null;

create function make_room_for(visitor text) returns integer
  language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  with doomed as (
    select s.id from public.shop s
    where s.address = visitor
      and s.last_active_at < now() - interval '10 minutes'
      and not exists (select 1 from public.hold h where h.shop_id = s.id and h.status = 'active')
      and not exists (select 1 from public.bank_notice b where b.shop_id = s.id and b.status = 'waiting')
    order by s.last_active_at
    limit 1
    for update of s skip locked
  ), gone as (
    delete from public.shop where id in (select id from doomed) returning 1
  )
  select count(*)::integer from gone;
$$;
revoke all on function make_room_for(text) from public;
grant execute on function make_room_for(text) to app;

delete from rate_limit where expires_at - window_start > interval '10 minutes';

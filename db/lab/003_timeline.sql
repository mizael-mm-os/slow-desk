alter table naive_ledger add column at timestamptz not null default clock_timestamp();
update lab_counter set last_at = null, last_result = null;

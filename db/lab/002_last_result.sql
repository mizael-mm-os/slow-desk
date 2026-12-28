alter table lab_counter add column last_at timestamptz;
alter table lab_counter add column last_result jsonb;
grant update (last_at, last_result) on lab_counter to app;

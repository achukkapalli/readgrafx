-- supabase/migrations/0003_illustrations_bucket.sql
insert into storage.buckets (id, name, public)
values ('illustrations', 'illustrations', true)
on conflict (id) do nothing;

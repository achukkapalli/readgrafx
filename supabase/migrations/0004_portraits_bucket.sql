-- supabase/migrations/0004_portraits_bucket.sql
insert into storage.buckets (id, name, public)
values ('portraits', 'portraits', true)
on conflict (id) do nothing;

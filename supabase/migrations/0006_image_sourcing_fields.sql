-- supabase/migrations/0006_image_sourcing_fields.sql
alter table books add column cover_image_url text;
alter table books add column cover_image_credit text;
alter table books add column author_image_url text;
alter table books add column author_image_credit text;
alter table character_snapshots add column portrait_credit text;

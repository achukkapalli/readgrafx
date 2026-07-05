-- supabase/migrations/0002_rls_policies.sql
alter table books enable row level security;
alter table chunks enable row level security;
alter table illustrations enable row level security;
alter table characters enable row level security;
alter table character_snapshots enable row level security;
alter table reading_progress enable row level security;

create policy "published books are publicly readable" on books
  for select using (is_published = true);

create policy "chunks readable if parent book is published" on chunks
  for select using (exists (select 1 from books where books.id = chunks.book_id and books.is_published = true));

create policy "illustrations readable if parent book is published" on illustrations
  for select using (exists (select 1 from books where books.id = illustrations.book_id and books.is_published = true));

create policy "characters readable if parent book is published" on characters
  for select using (exists (select 1 from books where books.id = characters.book_id and books.is_published = true));

create policy "character_snapshots readable if parent book is published" on character_snapshots
  for select using (exists (
    select 1 from characters
    join books on books.id = characters.book_id
    where characters.id = character_snapshots.character_id and books.is_published = true
  ));

create policy "users manage their own reading progress" on reading_progress
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

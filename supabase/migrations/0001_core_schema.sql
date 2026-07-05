-- supabase/migrations/0001_core_schema.sql
create table books (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  author text not null,
  source_url text not null,
  art_style text not null,
  abridgment_ratio numeric not null,
  is_published boolean not null default false,
  created_at timestamptz not null default now()
);

create table chunks (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references books(id) on delete cascade,
  chapter int not null,
  order_index int not null,
  abridged_text text not null,
  unique (book_id, order_index)
);
create index chunks_book_order_idx on chunks (book_id, order_index);

create table illustrations (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references books(id) on delete cascade,
  chunk_id uuid not null references chunks(id) on delete cascade,
  image_url text not null,
  justification text,
  image_provider text not null,
  provider_response jsonb,
  created_at timestamptz not null default now()
);
create index illustrations_chunk_idx on illustrations (chunk_id);

create table characters (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references books(id) on delete cascade,
  name text not null,
  first_appearance_chunk_id uuid not null references chunks(id)
);

create table character_snapshots (
  id uuid primary key default gen_random_uuid(),
  character_id uuid not null references characters(id) on delete cascade,
  checkpoint_chunk_id uuid not null references chunks(id),
  description text not null,
  portrait_url text,
  created_at timestamptz not null default now()
);
create index character_snapshots_char_idx on character_snapshots (character_id, checkpoint_chunk_id);

create table reading_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  book_id uuid not null references books(id) on delete cascade,
  last_chunk_id uuid not null references chunks(id),
  updated_at timestamptz not null default now(),
  primary key (user_id, book_id)
);

create table pipeline_runs (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references books(id),
  step text not null,
  provider text not null,
  units numeric not null,
  estimated_cost numeric not null,
  created_at timestamptz not null default now()
);

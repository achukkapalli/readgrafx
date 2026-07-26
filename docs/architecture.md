# ReadGrafX — Architecture

*Companion doc: see `ReadGrafX_Product_Context.md` (what/why) and `ReadGrafX_Technical_Spec.md` (stack, data model sketch, prompts, build order). This doc translates both into a concrete system architecture — repo layout, schema (DDL), API surface, pipeline job design, and sequence flows — so building can start directly from it.*

---

## 1. System Overview

ReadGrafX has two runtime systems that share one Supabase database:

1. **Content Pipeline** — offline, batch, run by a maintainer per book, before that book is visible to any reader. Produces abridged text, chunks, illustrations, and character data as shared assets. No end user ever triggers this.
2. **Reader App** — the Next.js web app end users interact with: browse library, read abridged text, view the character list (public, ungated — see §6), and (experiment only) chat with a character.

> **Updated 2026-07-26:** this doc originally described a position-gated, auth-gated character list and a per-chunk paginated reading view. Both were superseded — the character list is now public/ungated (commit `dbf347c`, 2026-07-11) and the reading view is now per-chapter continuous scroll (`read/[chapter]/page.tsx`, 2026-07-26). §3, §4, and §6 below have been corrected to match; see `docs/implementationPlan.md`'s Global Constraints DEVIATION notes for the full history.

```
                     ┌─────────────────────────┐
                     │   Content Pipeline       │
                     │   (Node CLI scripts)     │
                     │                          │
  Gutenberg/Standard │  abridge → chunk →       │
  Ebooks source text │  key-moments → scenes →  │
  ─────────────────► │  characters → images     │
                     └───────────┬──────────────┘
                                 │ writes
                                 ▼
                     ┌─────────────────────────┐
                     │   Supabase (Postgres +   │
                     │   Auth + Storage)        │
                     └───────────┬──────────────┘
                                 │ reads (+ writes progress/chat)
                                 ▼
                     ┌─────────────────────────┐
                     │   Next.js Reader App     │
                     │   (Vercel)               │
                     └─────────────────────────┘
```

Both systems are one repo, two entry points — the pipeline is not a separate deployed service, it's a set of CLI scripts run locally/CI against the same Supabase project the app reads from.

---

## 2. Tech Stack (confirmed from Technical Spec §1)

| Layer | Choice |
|---|---|
| Frontend | Next.js (App Router) + Tailwind |
| Backend/DB/Auth/Storage | Supabase (Postgres, Auth, Storage) |
| Text understanding | Groq API (`llama-3.3-70b-versatile` for pipeline quality work; a cheaper/faster Groq model for character chat only) — switched from the originally planned Anthropic Claude during Phase 3 build (see implementationPlan.md Task 3.1) |
| Image generation | One provider, decided before build starts (Gemini/Imagen, or SDXL/Flux via Replicate or fal.ai) — single fixed painterly/watercolor style |
| Hosting | Vercel (app), Supabase (managed DB/storage) |
| Pipeline runner | Node/TypeScript CLI scripts, run locally or via a one-off CI job — not a long-running service |

**Open decision before Task 1 of the pipeline build:** which image API. Everything in §5 and §6 below is written provider-agnostically (an `image_provider` string + raw `provider_response` JSON column) so this choice doesn't block schema/API work.

---

## 3. Repository Layout

```
readgrafx/
├── app/                          # Next.js App Router
│   ├── (reader)/
│   │   ├── library/page.tsx             # book list
│   │   ├── books/[bookId]/
│   │   │   ├── page.tsx                 # overview page; Continue Reading resolves via lib/resolveReadChunk.ts
│   │   │   ├── complete/page.tsx        # book-completion moment
│   │   │   ├── (with-tabs)/read/[chapter]/page.tsx  # per-chapter continuous-scroll reading view
│   │   │   └── (with-tabs)/characters/page.tsx      # public character list (no gating — see §6)
│   │   └── layout.tsx
│   ├── api/
│   │   ├── progress/route.ts            # POST reading progress — dormant, requires auth.uid() and nothing in the app calls it (see §6)
│   │   ├── illustrations/[chunkId]/route.ts  # GET pre-generated asset for a chunk — dormant, scene illustrations deferred post-MVP
│   │   └── chat/
│   │       ├── sessions/route.ts        # POST create session (experiment, unbuilt)
│   │       └── sessions/[id]/messages/route.ts  # POST message, capped (experiment, unbuilt)
│   └── layout.tsx
├── components/
│   ├── reader/                  # BookCard, CharacterCard, ScrollProgressBar, ProgressTracker, ContinueReadingButton, BookProgressBar, CompletionMarker
│   └── chat/                     # ChatWindow, MessageBubble, AiDisclosureBanner (experiment, unbuilt)
├── lib/
│   ├── supabase/
│   │   ├── client.ts             # browser client
│   │   └── server.ts             # server client (RLS-aware, service-role for pipeline only)
│   ├── getBookCharacters.ts      # public character list query (first-appearance snapshot per character) — used directly by characters/page.tsx, no API route
│   ├── readingProgress.ts        # localStorage-based reading progress — used directly by client components, no API route
│   ├── groq.ts                   # thin wrapper around Groq SDK calls (was claude.ts)
│   └── image-provider.ts         # thin wrapper around chosen image API
├── pipeline/                     # offline content pipeline — CLI only, never imported by app/
│   ├── ingest.ts                 # fetch + normalize Gutenberg/Standard Ebooks source
│   ├── abridge.ts                # chapter -> abridged chapter (Groq)
│   ├── chunk.ts                  # abridged chapter -> ordered chunks
│   ├── selectKeyMoments.ts       # abridged chapter -> 1-3 chunk positions + justification
│   ├── extractScene.ts           # chunk -> scene JSON
│   ├── extractCharacters.ts      # chunk-by-chunk, text-so-far only -> character timeline
│   ├── generateIllustrations.ts  # scene JSON + character descriptions -> image API -> storage
│   ├── generatePortraits.ts      # character description -> portrait image -> storage
│   ├── run.ts                    # orchestrates the full per-book pipeline in order
│   └── prompts/                  # versioned prompt templates, one file per prompt in Tech Spec §7
├── supabase/
│   └── migrations/               # SQL migrations, see §5
├── docs/
│   ├── ReadGrafX_Product_Context.md
│   ├── ReadGrafX_Technical_Spec.md
│   └── architecture.md           # this file
└── tests/
    ├── pipeline/                 # unit tests per pipeline step, fixture-based (no live API calls)
    └── app/                      # component + API route tests
```

**Why `pipeline/` is isolated from `app/`:** the pipeline uses a Supabase **service-role** key (bypasses RLS, writes shared assets) and calls paid APIs per book, not per request. The app uses the **anon/user** key and must never accidentally import pipeline code into a request path — keeping them in separate top-level directories with no cross-imports makes that mistake structurally harder, not just a convention.

---

## 4. Data Model → Concrete Schema

Expands Technical Spec §6 into actual DDL. All tables live in Supabase Postgres.

```sql
-- Books (curated library, ~15-25 titles)
create table books (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  author text not null,
  source_url text not null,              -- Gutenberg/Standard Ebooks origin, for attribution
  art_style text not null,               -- fixed per MVP, stored for prompt assembly + future flexibility
  abridgment_ratio numeric not null,     -- e.g. 0.5, target compression used
  is_published boolean not null default false,  -- pipeline sets true only when all steps below succeed
  created_at timestamptz not null default now()
);

-- Chunks: the abridged, paginated reading unit
create table chunks (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references books(id) on delete cascade,
  chapter int not null,
  order_index int not null,              -- global order within the book, used for pagination + gating
  abridged_text text not null,
  unique (book_id, order_index)
);
create index chunks_book_order_idx on chunks (book_id, order_index);

-- Illustrations: shared assets, 1-3 per chapter, tied to the chunk that triggers the indicator
create table illustrations (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references books(id) on delete cascade,
  chunk_id uuid not null references chunks(id) on delete cascade,
  image_url text not null,               -- Supabase Storage public URL
  justification text,                    -- one-line reason from key-moment selection prompt
  image_provider text not null,
  provider_response jsonb,               -- raw response, for debugging/re-generation
  created_at timestamptz not null default now()
);
create index illustrations_chunk_idx on illustrations (chunk_id);

-- Characters: one row per named character per book
create table characters (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references books(id) on delete cascade,
  name text not null,
  first_appearance_chunk_id uuid not null references chunks(id)
);

-- Character snapshots: description + portrait, one or more checkpoints per character.
-- The reader-facing character list (lib/getBookCharacters.ts) always shows the
-- *first-appearance* snapshot, not the latest -- a soft anti-spoiler measure on
-- description text, but the character list itself is public/ungated (see §6).
create table character_snapshots (
  id uuid primary key default gen_random_uuid(),
  character_id uuid not null references characters(id) on delete cascade,
  checkpoint_chunk_id uuid not null references chunks(id),
  description text not null,             -- generated using text-so-far only, up to checkpoint_chunk_id
  portrait_url text,
  created_at timestamptz not null default now()
);
create index character_snapshots_char_idx on character_snapshots (character_id, checkpoint_chunk_id);

-- Reading progress: one row per user per book.
-- Dormant as of 2026-07-26 -- no auth UI exists, so no request is ever
-- authenticated and this table stays empty in practice. Reading progress is
-- currently tracked client-side in localStorage instead (lib/readingProgress.ts).
-- Kept for a future real-auth build, not actively read/written today.
create table reading_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  book_id uuid not null references books(id) on delete cascade,
  last_chunk_id uuid not null references chunks(id),
  updated_at timestamptz not null default now(),
  primary key (user_id, book_id)
);

-- Chat sessions (Phase 2 experiment only)
create table chat_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  book_id uuid not null references books(id),
  character_id uuid not null references characters(id),
  started_chunk_id uuid not null references chunks(id),  -- reader's position at session start; spoiler gate boundary for the whole session
  message_count int not null default 0,
  message_cap int not null default 20,
  started_at timestamptz not null default now()
);

create table chat_messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references chat_sessions(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  created_at timestamptz not null default now()
);
create index chat_messages_session_idx on chat_messages (session_id, created_at);
```

### Row-Level Security (Supabase)

- `books`, `chunks`, `illustrations`, `characters`, `character_snapshots`: **public read** where `books.is_published = true`; **no client write access** (pipeline writes via service-role key only).
- `reading_progress`, `chat_sessions`, `chat_messages`: readable/writable only where `user_id = auth.uid()`.
- `is_published` exists specifically so a book mid-pipeline (partially abridged, no illustrations yet) never appears in the library — the app filters on it, and it's flipped to `true` as the last step of `pipeline/run.ts`.

---

## 5. Content Pipeline Architecture

Confirms and sequences Technical Spec §2–§7. Run via `pipeline/run.ts <bookId>`, one book at a time, idempotent per step (each step checks whether its output already exists before calling a paid API again, so a failed run can resume rather than re-spend).

**Step order (each step's output is the next step's input):**

1. `ingest.ts` — fetch plain text/EPUB, split into raw chapters, insert a `books` row (`is_published = false`).
2. `abridge.ts` — per chapter, Groq call (`llama-3.3-70b-versatile`) using the abridging prompt (Tech Spec §7.1) → abridged chapter text. Nothing written to `chunks` yet — this step's output is transient until chunking.
3. `chunk.ts` — split each abridged chapter into paragraph/scene-sized units → insert `chunks` rows with `order_index`.
4. `selectKeyMoments.ts` — per chapter's chunks, one Groq call (Tech Spec §7.2) → 1–3 chunk positions + justification, held in memory for step 6.
5. `extractCharacters.ts` — walks chunks **in order_index order**, feeding the model only text seen so far (Tech Spec §4, §7.4). First appearance → insert `characters` row + initial `character_snapshots` row. Every ~20% checkpoint → additional `character_snapshots` row, still text-so-far only. This ordering constraint is the load-bearing part of spoiler safety — it must run strictly sequentially, not batched/parallelized across chunks.
6. `extractScene.ts` — for each key-moment chunk from step 4, one Groq call (Tech Spec §7.3) using preceding context + character descriptions known *as of that chunk* → scene JSON.
7. `generateIllustrations.ts` — assemble prompt (scene JSON + character descriptions + `books.art_style`, Tech Spec §7.5, pure code no model call) → call image API → upload to Supabase Storage → insert `illustrations` row.
8. `generatePortraits.ts` — for each character, generate one portrait per `character_snapshots` row using its own description (reuses the same image API wrapper as step 7).
9. `run.ts` finalization — set `books.is_published = true` only after steps 1–8 all succeed for every chapter.

**Storage layout:** Supabase Storage bucket `illustrations/{book_id}/{chunk_id}.png` and `portraits/{character_id}/{checkpoint_chunk_id}.png` — deterministic paths so re-running a step overwrites rather than orphaning old assets.

**Cost tracking:** every pipeline step logs `{book_id, step, model_or_provider, tokens_or_images, estimated_cost}` to a flat `pipeline_runs` table (not in the reader-facing schema above — internal only) so per-book fixed cost (Tech Spec §9) is measurable before scaling past the first few titles.

```sql
create table pipeline_runs (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references books(id),
  step text not null,
  provider text not null,
  units numeric not null,          -- tokens or images
  estimated_cost numeric not null,
  created_at timestamptz not null default now()
);
```

---

## 6. Reader App — API Surface

All routes below are read-heavy and cheap except the chat routes (the one variable-cost surface, per Product Context §7 and Tech Spec §8).

| Route | Method | Purpose | Notes |
|---|---|---|---|
| `/api/progress` | POST `{bookId, chunkId}` | Upsert `reading_progress` | **Dormant** — requires `auth.uid()`, but no auth UI exists, so this always 401s and nothing in the app calls it. Real reading progress is client-side `localStorage` (`lib/readingProgress.ts`), no route involved. |
| `/api/illustrations/[chunkId]` | GET | Return the illustration row for a chunk, if one exists | **Dormant** — scene illustrations are deferred post-MVP (2026-07-06); no `illustrations` rows are ever created, so this always 404s. |
| `/api/chat/sessions` | POST `{bookId, characterId}` | Create a capped chat session at the reader's current `reading_progress` position | Experiment, **unbuilt**. If built, its spoiler-boundary design (locked at session creation to the reader's position) needs re-validation against the character-list change below — it was designed assuming the position-gated list this section used to describe. |
| `/api/chat/sessions/[id]/messages` | POST `{content}` | Send a message, get character reply | Experiment, **unbuilt**. Same caveat as above. |

There is no `/api/characters` route. The character list is public and ungated: `characters/page.tsx` calls `lib/getBookCharacters.ts` directly as a Server Component (no fetch, no API layer), returning every character in the book with their first-appearance `character_snapshots` description — no auth check, no position filter. This replaced the originally-designed position-gated `/api/characters?bookId=&upToChunk=` route (commit `dbf347c`, 2026-07-11); see `docs/implementationPlan.md`'s Global Constraints DEVIATION note for the full history and open questions this leaves if auth is ever built.

**Illustration reveal flow described in the original Product Context §5, steps 3–6, does not apply** — that whole feature (key-moment selection, scene extraction, image generation, "Illustrate this scene" UI) is deferred post-MVP. The code referenced by the dormant `/api/illustrations/[chunkId]` row above still exists but is never invoked from the reading page.

---

## 7. Character Chat — Sequence (Phase 2 experiment)

```
Reader taps "chat with <character>"
        │
        ▼
POST /api/chat/sessions {bookId, characterId}
  - server reads reading_progress.last_chunk_id for this user (server-side, not client-trusted)
  - selects character_snapshots row: latest checkpoint_chunk_id <= last_chunk_id
  - inserts chat_sessions row with started_chunk_id = last_chunk_id, message_count = 0
        │
        ▼
Client renders ChatWindow with persistent AI-disclosure banner (Tech Spec §8 non-negotiable)
        │
        ▼
POST /api/chat/sessions/:id/messages {content}
  - reject if message_count >= message_cap
  - build system prompt: character_snapshots.description (at started_chunk_id)
    + plot summary up to started_chunk_id (precomputed once at pipeline time, or derived from chunks <= started_chunk_id)
  - call a cheap/fast Groq model (distinct from pipeline's llama-3.3-70b-versatile calls)
  - insert user + assistant chat_messages rows, increment message_count
  - log usage for cost tracking (per-session, separate from pipeline_runs)
```

No `chat_sessions` row is ever re-opened with a different `started_chunk_id` — "no persistent memory across sessions" (Tech Spec §8) means a new session always starts fresh, and the spoiler boundary is fixed at creation so a reader can't "level up" an existing session's knowledge by reading further mid-conversation.

---

## 8. Build Order Mapped to This Architecture

Confirms Technical Spec §10, pointing at the concrete pieces above:

1. Next.js + Supabase scaffold: `app/`, `lib/supabase/`, run migrations in `supabase/migrations/` for the schema in §4 (skip `chat_*` tables until step 10).
2. `pipeline/ingest.ts` + `pipeline/abridge.ts` for 3–5 books — tune the abridging prompt in `pipeline/prompts/` before anything downstream reads its output.
3. `pipeline/chunk.ts`, `pipeline/selectKeyMoments.ts`, `pipeline/extractCharacters.ts`.
4. `pipeline/extractScene.ts`, `pipeline/generateIllustrations.ts`, `pipeline/generatePortraits.ts` — decide the image provider here if not already chosen.
5. `app/(reader)/books/[bookId]/(with-tabs)/read/[chapter]/page.tsx` — per-chapter continuous-scroll view, "Abridged Edition" label, `localStorage`-based progress tracking (superseded the originally-planned per-chunk pagination + `/api/progress`, see `docs/implementationPlan.md` DEVIATION notes).
6. Illustration indicator + `/api/illustrations/[chunkId]` + reveal/dismiss UI. *(Deferred post-MVP — built but unwired.)*
7. `app/(reader)/books/[bookId]/(with-tabs)/characters/page.tsx` via `lib/getBookCharacters.ts` (superseded the originally-planned position-gated `/api/characters` route).
8. Run `pipeline/run.ts` across the remaining books to reach 15–25 titles; set `is_published = true` per book.
9. Closed beta on core features (1–8); instrument completion/immersion/abridgment-quality/cost metrics from Product Context §6.
10. Separately: `chat_sessions`/`chat_messages` migration, `/api/chat/*` routes, `components/chat/`, adversarial spoiler-gating tests, cost-per-session tracking — per Tech Spec §8 constraints.

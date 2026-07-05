# ReadGrafX — Architecture

*Companion doc: see `ReadGrafX_Product_Context.md` (what/why) and `ReadGrafX_Technical_Spec.md` (stack, data model sketch, prompts, build order). This doc translates both into a concrete system architecture — repo layout, schema (DDL), API surface, pipeline job design, and sequence flows — so building can start directly from it.*

---

## 1. System Overview

ReadGrafX has two runtime systems that share one Supabase database:

1. **Content Pipeline** — offline, batch, run by a maintainer per book, before that book is visible to any reader. Produces abridged text, chunks, illustrations, and character data as shared assets. No end user ever triggers this.
2. **Reader App** — the Next.js web app end users interact with: browse library, read abridged text, tap illustration indicators, view spoiler-gated character list, and (experiment only) chat with a character.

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
│   │   │   ├── page.tsx                 # redirects to last read chunk or chunk 1
│   │   │   ├── read/[chunkId]/page.tsx  # paginated reading view
│   │   │   └── characters/page.tsx      # spoiler-safe character list
│   │   └── layout.tsx
│   ├── api/
│   │   ├── progress/route.ts            # POST reading progress
│   │   ├── illustrations/[chunkId]/route.ts  # GET pre-generated asset for a chunk
│   │   ├── characters/route.ts          # GET position-gated character list
│   │   └── chat/
│   │       ├── sessions/route.ts        # POST create session (experiment)
│   │       └── sessions/[id]/messages/route.ts  # POST message, capped
│   └── layout.tsx
├── components/
│   ├── reader/                  # PageView, IllustrateIndicator, IllustrationOverlay
│   ├── characters/               # CharacterListItem, CharacterPortrait
│   └── chat/                     # ChatWindow, MessageBubble, AiDisclosureBanner
├── lib/
│   ├── supabase/
│   │   ├── client.ts             # browser client
│   │   └── server.ts             # server client (RLS-aware, service-role for pipeline only)
│   ├── groq.ts                   # thin wrapper around Groq SDK calls (was claude.ts)
│   ├── image-provider.ts         # thin wrapper around chosen image API
│   └── spoilerGate.ts            # shared position-gating logic (used by API + pipeline)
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

-- Character snapshots: position-gated description + portrait, one or more checkpoints per character
create table character_snapshots (
  id uuid primary key default gen_random_uuid(),
  character_id uuid not null references characters(id) on delete cascade,
  checkpoint_chunk_id uuid not null references chunks(id),
  description text not null,             -- generated using text-so-far only, up to checkpoint_chunk_id
  portrait_url text,
  created_at timestamptz not null default now()
);
create index character_snapshots_char_idx on character_snapshots (character_id, checkpoint_chunk_id);

-- Reading progress: one row per user per book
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
| `/api/progress` | POST `{bookId, chunkId}` | Upsert `reading_progress` | Called on page turn, debounced client-side |
| `/api/illustrations/[chunkId]` | GET | Return the illustration row for a chunk, if one exists | 404 if chunk isn't a pre-selected moment — client only shows the indicator where this would 200 |
| `/api/characters?bookId=&upToChunk=` | GET | Position-gated character list | Pure filter query: `first_appearance_chunk.order_index <= upToChunk.order_index`, joined to the latest `character_snapshots` row not exceeding `upToChunk` — **no live model call**, matches Tech Spec §4 |
| `/api/chat/sessions` | POST `{bookId, characterId}` | Create a capped chat session at the reader's current `reading_progress` position | `started_chunk_id` locked at creation; session's spoiler boundary never moves even if the reader keeps reading elsewhere |
| `/api/chat/sessions/[id]/messages` | POST `{content}` | Send a message, get character reply | Rejects once `message_count >= message_cap`; system prompt built from `character_snapshots` at `started_chunk_id` + plot summary up to that point only, per Tech Spec §8 spoiler-gating design |

**Illustration reveal flow (Product Context §5, steps 3–6):** the client already knows which chunk positions have indicators (returned alongside chunk content, e.g. `chunks` query joined to `illustrations` to flag `hasIllustration: boolean`) — tapping the indicator is a plain fetch to `/api/illustrations/[chunkId]`, not a generation trigger. Dismissal (scroll/navigate) is client-only state, no request.

**Character list gating enforcement:** `upToChunk` must be derived server-side from the authenticated user's `reading_progress` row, **not** trusted from a client-supplied query param — otherwise a reader could pass an arbitrary future `chunkId` and defeat the spoiler gate. Route should read `reading_progress.last_chunk_id` for `auth.uid()` and ignore/validate any client-supplied position against it.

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
5. `app/(reader)/books/[bookId]/read/[chunkId]/page.tsx` — paginated view, "Abridged Edition" label, progress tracking via `/api/progress`.
6. Illustration indicator + `/api/illustrations/[chunkId]` + reveal/dismiss UI.
7. `app/(reader)/books/[bookId]/characters/page.tsx` + `/api/characters`.
8. Run `pipeline/run.ts` across the remaining books to reach 15–25 titles; set `is_published = true` per book.
9. Closed beta on core features (1–8); instrument completion/immersion/abridgment-quality/cost metrics from Product Context §6.
10. Separately: `chat_sessions`/`chat_messages` migration, `/api/chat/*` routes, `components/chat/`, adversarial spoiler-gating tests, cost-per-session tracking — per Tech Spec §8 constraints.

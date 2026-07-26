# ReadGrafX Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build ReadGrafX end-to-end — offline content pipeline (ingest → abridge → chunk → illustrate → character-extract) plus the reader web app (library, reading view, illustration reveal, character list) — validated first on 3 short books, then scaled to the 12-title sample batch, then beta. **Scene illustrations + illustration reveal are deferred post-MVP as of 2026-07-06 (see Global Constraints); character portraits stay in scope.** **The character list dropped position/auth gating on 2026-07-11 and the reading view was rearchitected from per-chunk pagination to per-chapter scroll on 2026-07-26 — see Global Constraints.**

**Architecture:** See `architecture.md` for full detail. Two systems, one Supabase DB: `pipeline/` (Node/TS CLI scripts, service-role key, paid API calls, run once per book) and `app/` (Next.js reader, anon/user key, RLS-scoped reads). Character chat is a separately-tracked Phase 12 experiment, not core scope.

**Tech Stack:** Next.js (App Router) + Tailwind, Supabase (Postgres/Auth/Storage), Groq API (`meta-llama/llama-4-scout-17b-16e-instruct` for pipeline calls — switched from the originally planned Anthropic Claude during Phase 3 (Task 3.1), then from `llama-3.3-70b-versatile` during a live Phase 5 run due to a 12,000 TPM free-tier ceiling, see Task 5.5), Gemini (Nano Banana, `gemini-3.1-flash-image` via the Interactions API) for character portraits (scene-illustration image generation deferred, see above), Vitest for tests.

## Global Constraints

> **DEVIATION (2026-07-06, MVP scope reduction):** scene illustrations (key-moment selection → scene extraction → image generation → the "Illustrate this scene" reveal UI) are **out of MVP scope**. Character portraits stay in scope. `pipeline/run.ts`'s `runPipelineForBook` no longer calls `selectKeyMoments`/`extractScene`/`generateAndStoreIllustration`; `is_published` now gates on abridge/chunk/character-extraction + portrait generation only. The already-built code for the dropped feature (`selectKeyMoments.ts`, `extractScene.ts`, `generateIllustrations.ts`, `app/api/illustrations/[chunkId]/route.ts`, `components/reader/IllustrationOverlay.tsx`) is kept as post-MVP scaffolding, not deleted — see Phase 8's note. Every mention of "illustrate"/"illustration" below in Phases 4-8 refers to this now-deferred feature unless it specifically says "portrait."

> **DEVIATION (2026-07-11, character list gating dropped):** the position-gated, auth-gated character list built in Phase 9 (`app/api/characters/route.ts`, `upToChunk` server-derived from `reading_progress`) was replaced by commit `dbf347c` — the character list is now public and shows every character in the book immediately via `lib/getBookCharacters.ts`, no auth required. Each character's description still pins to their *first-appearance* snapshot as a soft anti-spoiler measure, but there's no longer a hard gate on which characters appear. Phase 9 below is a historical record of what was originally built, not what ships today — see its "Further Actual" note and `docs/architecture.md` §4/§6 (updated 2026-07-26) for the current design.

> **DEVIATION (2026-07-26, reading view rearchitected):** the paginated per-chunk reading view built in Task 7.3 (`read/[chunkId]/page.tsx`) was replaced by a per-chapter continuous-scroll view (`read/[chapter]/page.tsx`, `ScrollProgressBar`). Reading-progress tracking was also rebuilt on `localStorage` (`lib/readingProgress.ts`) rather than the auth-gated `reading_progress` table/`POST /api/progress` route — that route still exists and still requires `auth.uid()`, but nothing in the app calls it anymore since no auth UI exists. See `docs/superpowers/plans/2026-07-12-reading-engagement-redesign.md` (now fully implemented) and Task 7.3's "Further Actual" note.

- All abridging, chunking, key-moment, scene, and character extraction runs on **abridged text only** — original text is never stored per-chunk, only used transiently as abridging input (Technical Spec §2).
- `characters`/`character_snapshots` extraction MUST process chunks in strict `order_index` order, feeding the model only text seen so far — never parallelize across chunks (Technical Spec §4, architecture.md §5 step 5). This is the spoiler-safety mechanism; breaking the ordering breaks spoiler safety silently.
- Illustrations and portraits are shared assets generated once per book, never per-user, never on-demand at read time (Technical Spec §5). *(Illustrations deferred post-MVP per above; portraits still apply.)*
- Every book row stays `is_published = false` until all pipeline steps succeed for every chapter (architecture.md §4, §5). *(For MVP: abridge/chunk/character-extraction + portraits — not scene illustrations.)*
- UI must label every book's text "Abridged Edition" — no toggle to unabridged text in MVP (Product Context §4).
- ~~Character-list position gating (`upToChunk`) must be derived server-side from the authenticated user's `reading_progress`, never trusted from a client query param (architecture.md §6).~~ **Superseded 2026-07-11** — the character list is now public/ungated, see the DEVIATION note above.
- Use the 3 "fast pipeline-testing" books first (`ReadGrafX_Sample_Batch_URLs.md`) to validate the full pipeline before running it against the other 9 (some of which — Dracula, Jane Eyre — are 300+ pages and expensive to re-run if a prompt is wrong).
- **The Great Gatsby** entered US public domain in 2021 — if hosting serves non-US readers, confirm local public-domain status before including it in any published batch.

---

## Phase 0: Environment & Repo Setup

### Task 0.1: Repo, Next.js scaffold, Supabase link

**Files:**
- Create: `package.json`, `next.config.js`, `tailwind.config.ts`, `tsconfig.json`
- Create: `.gitignore`, `.env.local.example`
- Create: `supabase/config.toml` (via `supabase init`)

**Interfaces:**
- Produces: a runnable `npm run dev` Next.js app and a linked Supabase project referenced by every later task.

- [x] **Step 1: Initialize git and Next.js**

```bash
git init
npx create-next-app@latest . --typescript --tailwind --app --no-src-dir --import-alias "@/*"
```

- [x] **Step 2: Add Supabase and Anthropic SDKs**

```bash
npm install @supabase/supabase-js @supabase/ssr @anthropic-ai/sdk zod
npm install -D vitest @vitejs/plugin-react tsx
```

- [x] **Step 3: Initialize Supabase project link**

```bash
npx supabase init
npx supabase login
npx supabase link --project-ref <your-project-ref>
```

- [x] **Step 4: Create `.env.local.example`**

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
ANTHROPIC_API_KEY=
IMAGE_API_KEY=
IMAGE_PROVIDER=
```

Copy to `.env.local` and fill in real values (not committed — confirm `.env.local` is in `.gitignore`).

- [x] **Step 5: Verify dev server runs**

Run: `npm run dev`
Expected: Next.js starts on `localhost:3000` with the default scaffold page.

- [x] **Step 6: Commit**

```bash
git add package.json next.config.js tailwind.config.ts tsconfig.json .gitignore .env.local.example supabase/config.toml app
git commit -m "chore: scaffold Next.js app and link Supabase project"
```

---

## Phase 1: Database Schema

### Task 1.1: Core content schema migration

**Files:**
- Create: `supabase/migrations/0001_core_schema.sql`
- Test: `tests/pipeline/schema.test.ts`

**Interfaces:**
- Produces: `books`, `chunks`, `illustrations`, `characters`, `character_snapshots`, `reading_progress` tables — consumed by every pipeline script and API route in later phases.

- [x] **Step 1: Write the migration**

```sql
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
```

- [x] **Step 2: Apply migration locally and verify**

```bash
npx supabase db reset
```

Expected: all 7 tables created with no errors.

**Actual:** Docker Desktop's daemon wasn't running (needed for the local Postgres stack), so this was applied via `npx supabase db push` directly to the linked remote project (`deuemwdnfbtvojoomfbi`) instead, then verified with the Task 1.1 Step 3 smoke test against that same remote project. Fine for a fresh project with no production data yet — revisit local-first if Docker becomes available.

- [x] **Step 3: Write a schema smoke test**

```typescript
// tests/pipeline/schema.test.ts
import { describe, it, expect } from 'vitest';
import { createClient } from '@supabase/supabase-js';

describe('core schema', () => {
  it('inserts a book and cascades a chunk', async () => {
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
    const { data: book, error: bookErr } = await supabase
      .from('books')
      .insert({ title: 'Test Book', author: 'Test Author', source_url: 'https://example.com', art_style: 'watercolor', abridgment_ratio: 0.5 })
      .select()
      .single();
    expect(bookErr).toBeNull();

    const { data: chunk, error: chunkErr } = await supabase
      .from('chunks')
      .insert({ book_id: book!.id, chapter: 1, order_index: 0, abridged_text: 'Once upon a time.' })
      .select()
      .single();
    expect(chunkErr).toBeNull();
    expect(chunk!.book_id).toBe(book!.id);

    await supabase.from('books').delete().eq('id', book!.id); // cascades chunk
  });
});
```

- [x] **Step 4: Run test**

Run: `npx vitest run tests/pipeline/schema.test.ts`
Expected: PASS (1 test)

- [x] **Step 5: Commit**

```bash
git add supabase/migrations/0001_core_schema.sql tests/pipeline/schema.test.ts
git commit -m "feat: add core content schema migration"
```

### Task 1.2: Row-Level Security policies

**Files:**
- Create: `supabase/migrations/0002_rls_policies.sql`

**Interfaces:**
- Consumes: tables from Task 1.1.
- Produces: enforced RLS so the anon/user client can only read published books and only touch its own `reading_progress`.

- [x] **Step 1: Write RLS migration**

```sql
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
```

- [x] **Step 2: Apply and verify no client write access to content tables**

```bash
npx supabase db reset
```

Expected: reset succeeds; no insert/update/delete policy exists on `books`/`chunks`/`illustrations`/`characters`/`character_snapshots` — only the service-role key (which bypasses RLS) can write them.

- [x] **Step 3: Commit**

```bash
git add supabase/migrations/0002_rls_policies.sql
git commit -m "feat: add RLS policies for public read + per-user progress"
```

---

## Phase 2: Pipeline — Ingestion

### Task 2.1: Gutenberg ingestion for the 3 fast-test books

**Files:**
- Create: `pipeline/ingest.ts`
- Create: `pipeline/lib/gutenberg.ts`
- Test: `tests/pipeline/gutenberg.test.ts`
- Fixture: `tests/pipeline/fixtures/jekyll-hyde-sample.html`

**Interfaces:**
- Produces: `ingestBook(sourceUrl: string): Promise<{ title: string; chapters: string[] }>` — consumed by `abridge.ts` in Phase 3.

- [x] **Step 1: Write the failing test**

Save a short excerpt of `https://www.gutenberg.org/cache/epub/43/pg43-images.html` (just the license header + 2 short chapters) as the fixture file, then:

```typescript
// tests/pipeline/gutenberg.test.ts
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { stripGutenbergBoilerplate, splitIntoChapters } from '../../pipeline/lib/gutenberg';

describe('gutenberg ingestion', () => {
  it('strips license header and footer', () => {
    const raw = readFileSync('tests/pipeline/fixtures/jekyll-hyde-sample.html', 'utf-8');
    const stripped = stripGutenbergBoilerplate(raw);
    expect(stripped).not.toContain('PROJECT GUTENBERG');
    expect(stripped).not.toContain('*** START OF');
    expect(stripped).not.toContain('*** END OF');
  });

  it('splits stripped text into chapters', () => {
    const raw = readFileSync('tests/pipeline/fixtures/jekyll-hyde-sample.html', 'utf-8');
    const stripped = stripGutenbergBoilerplate(raw);
    const chapters = splitIntoChapters(stripped);
    expect(chapters.length).toBeGreaterThanOrEqual(2);
    expect(chapters[0].length).toBeGreaterThan(0);
  });
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/pipeline/gutenberg.test.ts`
Expected: FAIL — `pipeline/lib/gutenberg.ts` does not exist yet.

- [x] **Step 3: Implement**

```typescript
// pipeline/lib/gutenberg.ts
import * as cheerio from 'cheerio';

export function stripGutenbergBoilerplate(rawHtml: string): string {
  const $ = cheerio.load(rawHtml);
  const text = $('body').text();
  const startMarker = /\*\*\* ?START OF (THE|THIS) PROJECT GUTENBERG EBOOK.*?\*\*\*/i;
  const endMarker = /\*\*\* ?END OF (THE|THIS) PROJECT GUTENBERG EBOOK.*?\*\*\*/i;
  const startMatch = text.match(startMarker);
  const endMatch = text.match(endMarker);
  const start = startMatch ? (startMatch.index! + startMatch[0].length) : 0;
  const end = endMatch ? endMatch.index! : text.length;
  return text.slice(start, end).trim();
}

export function splitIntoChapters(strippedText: string): string[] {
  const chapterPattern = /\n\s*(CHAPTER|Chapter)\s+[IVXLC\d]+\.?.*\n/g;
  const parts = strippedText.split(chapterPattern).filter(p => p && !/^(CHAPTER|Chapter)$/.test(p.trim()));
  return parts.map(p => p.trim()).filter(p => p.length > 200); // drop TOC/front-matter fragments
}
```

```bash
npm install cheerio
```

**Actual:** the `splitIntoChapters` code above was never run as-is. Before implementing, the 3 real fast-test source files were downloaded and inspected directly — none of them contain the literal word "CHAPTER": Gutenberg's `-images.html` template wraps each chapter in `<div class="chapter">` instead (verified: 10 for Jekyll and Hyde matching its TOC, 3 for Metamorphosis's parts), and The Yellow Wallpaper has zero chapter divisions (single continuous short story). The regex above would have silently produced 0-1 "chapters" for all three real books. Implemented instead as an HTML-structure parse (`$('div.chapter')` via cheerio) with a single-chapter fallback when no chapter divs exist, taking raw HTML as input rather than pre-stripped plain text. The Step 1 test and fixture below reflect this corrected interface (fixture is a real trimmed excerpt of the Jekyll and Hyde source, not synthetic text). Verified end-to-end against live URLs: 1/3/10 chapters extracted respectively.

- [x] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/pipeline/gutenberg.test.ts`
Expected: PASS (2 tests)

- [x] **Step 5: Write `ingest.ts` orchestrator using the 3 fast-test URLs**

```typescript
// pipeline/ingest.ts
import { createClient } from '@supabase/supabase-js';
import { stripGutenbergBoilerplate, splitIntoChapters } from './lib/gutenberg';

const FAST_TEST_BOOKS = [
  { title: 'The Yellow Wallpaper', author: 'Charlotte Perkins Gilman', url: 'https://www.gutenberg.org/cache/epub/1952/pg1952-images.html' },
  { title: 'The Metamorphosis', author: 'Franz Kafka', url: 'https://www.gutenberg.org/cache/epub/5200/pg5200-images.html' },
  { title: 'The Strange Case of Dr Jekyll and Mr Hyde', author: 'Robert Louis Stevenson', url: 'https://www.gutenberg.org/cache/epub/43/pg43-images.html' },
];

export async function ingestBook(sourceUrl: string, title: string, author: string) {
  const res = await fetch(sourceUrl);
  const rawHtml = await res.text();
  const stripped = stripGutenbergBoilerplate(rawHtml);
  const chapters = splitIntoChapters(stripped);

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const { data: book, error } = await supabase
    .from('books')
    .insert({ title, author, source_url: sourceUrl, art_style: 'painterly watercolor', abridgment_ratio: 0.5, is_published: false })
    .select()
    .single();
  if (error) throw error;

  return { bookId: book.id as string, chapters };
}

async function main() {
  for (const entry of FAST_TEST_BOOKS) {
    const { bookId, chapters } = await ingestBook(entry.url, entry.title, entry.author);
    console.log(`Ingested "${entry.title}" -> book_id=${bookId}, ${chapters.length} chapters`);
  }
}

if (require.main === module) main();
```

- [x] **Step 6: Run against real fast-test URLs**

Run: `npx tsx --env-file=.env.local pipeline/ingest.ts`
Expected: console output showing 3 books ingested with chapter counts; verify 3 rows in `books` table via Supabase dashboard, each with `is_published = false`.

**Actual:** plain `npx tsx pipeline/ingest.ts` fails with `supabaseUrl is required` — unlike Next.js, tsx doesn't auto-load `.env.local`. Node's native `--env-file=.env.local` flag (Node 20.6+) fixes it without adding a dotenv import to pipeline scripts. **Use this flag for every future standalone `npx tsx pipeline/*.ts` invocation in later phases.** Verified output: Yellow Wallpaper → 1 chapter, Metamorphosis → 3 chapters, Jekyll and Hyde → 10 chapters; all 3 book rows confirmed in Supabase with `is_published: false`.

- [x] **Step 7: Commit**

```bash
git add pipeline/ingest.ts pipeline/lib/gutenberg.ts tests/pipeline/gutenberg.test.ts tests/pipeline/fixtures package.json
git commit -m "feat: ingest Gutenberg source text for fast-test batch"
```

---

## Phase 3: Pipeline — Abridging

### Task 3.1: Abridging prompt + step

**Files:**
- Create: `pipeline/prompts/abridge.ts`
- Create: `pipeline/abridge.ts`
- Test: `tests/pipeline/abridge.test.ts`

**Interfaces:**
- Consumes: raw chapter strings from `ingestBook()` (Phase 2).
- Produces: `abridgeChapter(chapterText: string, ratio: number): Promise<string>` — consumed by `chunk.ts` in Phase 4.

**DEVIATION (permanent, applies to all remaining phases below): mid-task, the LLM provider was switched from Anthropic Claude to Groq.** `npm uninstall @anthropic-ai/sdk && npm install groq-sdk`. Every remaining Anthropic code sample in this document (Phase 4, 5, 12) needs the same substitution when you get there:
- `import Anthropic from '@anthropic-ai/sdk'` → `import Groq from 'groq-sdk'`
- `new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })` → `new Groq({ apiKey: process.env.GROQ_API_KEY })`
- `anthropic.messages.create({ model: 'claude-sonnet-5', max_tokens, messages })` → `groq.chat.completions.create({ model: 'llama-3.3-70b-versatile', max_tokens, messages })` (same `messages` shape)
- Response shape: `message.content[0].type === 'text' ? message.content[0].text : ...` → `completion.choices[0]?.message?.content`
- Test mocks: `vi.fn().mockImplementation(() => ({...}))` as a constructor **does not work reliably in Vitest 4** ("is not a constructor") — mock with an actual `class MockGroq { chat = { completions: { create: vi.fn()... } } }` instead (see `tests/pipeline/abridge.test.ts` for the working pattern). Mock the module as `{ __esModule: true, default: MockGroq }`.
- `.env.local` variable: `ANTHROPIC_API_KEY` → `GROQ_API_KEY`
- Chat experiment (Phase 12) "cheap/fast tier" → use a smaller Groq model (e.g. `llama-3.1-8b-instant`) instead of `claude-haiku-4-5`.

**FURTHER DEVIATION (permanent, discovered live in Phase 5 when actually running the pipeline):** `llama-3.3-70b-versatile`'s free/`on_demand` tier caps at **12,000 tokens/minute (TPM)** — a single abridging call for *The Yellow Wallpaper* (one continuous story with no chapter divisions, so its whole text goes into one call) alone requested 12,079 tokens and got `429 rate_limit_exceeded`, before any pacing could help. Switched every Groq call site (`abridge.ts`, `selectKeyMoments.ts`, `extractScene.ts`, `extractCharacters.ts`) to **`meta-llama/llama-4-scout-17b-16e-instruct`** (30,000 TPM free tier, 128K context — verified against Groq's docs, not assumed; note `llama-3.1-8b-instant` is *lower* at 6,000 TPM despite being the smaller model, so "pick a smaller model" doesn't reliably mean "higher free-tier limit" on Groq). Also added chapter-splitting to `abridgeChapter` (paragraph-boundary groups under a conservative ~20,000-char/~5,000-token budget per call, sentence-boundary fallback for a single oversized paragraph, re-concatenated after) as a safety net for any future chapter still too large for one call even under the higher limit — relevant given Dracula/Jane Eyre are flagged above as 300+ pages.

**Known unaddressed risk:** `extractCharactersForBook`'s `textSoFar` grows monotonically and is resent in full on every chunk call — for a long book, later chunks could hit the same TPM ceiling even on Scout. Not fixed preemptively since it hasn't been observed failing yet; revisit if/when a real run hits it.

- [x] **Step 1: Write the prompt template**

```typescript
// pipeline/prompts/abridge.ts
export function buildAbridgePrompt(chapterText: string, ratio: number): string {
  const targetPct = Math.round(ratio * 100);
  const targetChars = Math.round(chapterText.length * ratio);
  return `You are abridging a chapter of a public-domain novel for a reading companion app. Condense the chapter to approximately ${targetPct}% of its original length (roughly ${targetChars} characters — treat this as a hard budget, not a suggestion).

Rules:
- Apply the SAME compression ratio evenly across the whole chapter. Do not paraphrase the opening closely and then summarize later scenes more aggressively — every scene should feel equally condensed, not increasingly compressed toward the end.
- Never convert direct dialogue into third-person indirect summary (e.g. never write "he told her what had happened" in place of what he actually said). If a scene is mostly dialogue, keep it as dialogue — cut surrounding narration and minor exchanges instead, not the dialogue itself.
- Preserve plot events, character voice, tone, and key dialogue exactly as they occur — do not invent, reorder, or omit plot-relevant events.
- Preserve at least one verbatim or near-verbatim line of distinctive dialogue per major scene where present.
- Do not modernize language or add explanatory content not in the original.
- Output only the abridged chapter text, no preamble or meta-commentary.

Original chapter:
"""
${chapterText}
"""`;
}
```

**Actual:** the first version (without the "apply evenly" / "never convert dialogue to summary" rules) passed the mocked test fine but failed the live eval below — see Step 6.

- [x] **Step 2: Write the failing test (mocked Groq call)**

```typescript
// tests/pipeline/abridge.test.ts
import { describe, it, expect, vi } from 'vitest';
import { abridgeChapter } from '../../pipeline/abridge';

vi.mock('groq-sdk', () => {
  class MockGroq {
    chat = {
      completions: {
        create: vi.fn().mockResolvedValue({ choices: [{ message: { content: 'Condensed chapter text.' } }] }),
      },
    };
  }
  return { __esModule: true, default: MockGroq };
});

describe('abridgeChapter', () => {
  it('returns condensed text from the model response', async () => {
    const result = await abridgeChapter('A very long original chapter of text...', 0.5);
    expect(result).toBe('Condensed chapter text.');
  });
});
```

- [x] **Step 3: Run test to verify it fails**

Run: `npx vitest run tests/pipeline/abridge.test.ts`
Expected: FAIL — `pipeline/abridge.ts` does not exist yet.

- [x] **Step 4: Implement**

```typescript
// pipeline/abridge.ts
import Groq from 'groq-sdk';
import { buildAbridgePrompt } from './prompts/abridge';

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

export async function abridgeChapter(chapterText: string, ratio: number): Promise<string> {
  const completion = await groq.chat.completions.create({
    model: 'llama-3.3-70b-versatile',
    max_tokens: 4096,
    messages: [{ role: 'user', content: buildAbridgePrompt(chapterText, ratio) }],
  });
  const content = completion.choices[0]?.message?.content;
  if (!content) throw new Error('Unexpected empty response from abridging call');
  return content.trim();
}
```

- [x] **Step 5: Run test to verify it passes**

Run: `npx vitest run tests/pipeline/abridge.test.ts`
Expected: PASS

- [x] **Step 6: Run live against one fast-test chapter and manually eval**

Run: `npx tsx --env-file=.env.local <ad-hoc script fetching one real chapter and calling abridgeChapter>`

Read the output side-by-side against the original chapter. Check: does it preserve Stevenson's voice and the chapter's key beats? This is the manual eval loop flagged as the #1 risk in Product Context §7 and Technical Spec §9 — do not proceed to Phase 4 until this reads as faithful, not hollowed-out, for all 3 fast-test books.

**Actual:** first pass on Jekyll and Hyde Chapter 1 ("Story of the Door") read faithfully for the first ~60%, then collapsed into flat third-person summary for the back half ("Mr. Enfield then told the story of how he had seen a man trample a child...") — exactly the hollowing-out risk the docs flag, and undershot the ratio (33% vs 50% target). Added the two rules above (even compression, never convert dialogue to indirect summary) and re-ran: voice stayed consistent end-to-end on re-test, direct quotes preserved throughout. Ratio still undershoots (~32% actual) — accepted as-is per explicit decision; voice fidelity was the higher-priority fix and ratio can be revisited later with more chapters/books as data. Only re-tested on this one chapter/book — Metamorphosis and The Yellow Wallpaper still need a manual read-through (carried into Phase 6's QA gate, which covers all 3 fast-test books before scaling).

- [x] **Step 7: Commit**

```bash
git add pipeline/abridge.ts pipeline/prompts/abridge.ts tests/pipeline/abridge.test.ts .env.local.example package.json package-lock.json
git commit -m "feat: add chapter abridging step, switch LLM provider to Groq"
```

---

## Phase 4: Pipeline — Chunking, Key Moments, Character Extraction

### Task 4.1: Chunking

**Files:**
- Create: `pipeline/chunk.ts`
- Test: `tests/pipeline/chunk.test.ts`

**Interfaces:**
- Consumes: abridged chapter text from `abridgeChapter()` (Phase 3).
- Produces: `chunkChapter(abridgedText: string): string[]` (paragraph-sized units) and `insertChunks(bookId, chapter, chunks): Promise<{id: string, order_index: number}[]>` — consumed by Tasks 4.2, 4.3 and Phase 5.

- [x] **Step 1: Write the failing test**

```typescript
// tests/pipeline/chunk.test.ts
import { describe, it, expect } from 'vitest';
import { chunkChapter } from '../../pipeline/chunk';

describe('chunkChapter', () => {
  it('splits on paragraph boundaries', () => {
    const text = 'First paragraph.\n\nSecond paragraph.\n\nThird paragraph.';
    const chunks = chunkChapter(text);
    expect(chunks).toEqual(['First paragraph.', 'Second paragraph.', 'Third paragraph.']);
  });

  it('drops empty fragments', () => {
    const text = 'One.\n\n\n\nTwo.';
    const chunks = chunkChapter(text);
    expect(chunks).toEqual(['One.', 'Two.']);
  });
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/pipeline/chunk.test.ts`
Expected: FAIL

- [x] **Step 3: Implement**

```typescript
// pipeline/chunk.ts
import { createClient } from '@supabase/supabase-js';

export function chunkChapter(abridgedText: string): string[] {
  return abridgedText
    .split(/\n{2,}/)
    .map(p => p.trim())
    .filter(p => p.length > 0);
}

export async function insertChunks(bookId: string, chapter: number, startingOrderIndex: number, texts: string[]) {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const rows = texts.map((abridged_text, i) => ({
    book_id: bookId,
    chapter,
    order_index: startingOrderIndex + i,
    abridged_text,
  }));
  const { data, error } = await supabase.from('chunks').insert(rows).select('id, order_index');
  if (error) throw error;
  return data as { id: string; order_index: number }[];
}
```

- [x] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/pipeline/chunk.test.ts`
Expected: PASS (2 tests)

- [x] **Step 5: Commit**

```bash
git add pipeline/chunk.ts tests/pipeline/chunk.test.ts
git commit -m "feat: add chapter chunking step"
```

**Actual:** implemented verbatim as specified — no deviations. Committed as `e253462`.

### Task 4.2: Key-moment selection

**Files:**
- Create: `pipeline/prompts/selectKeyMoments.ts`
- Create: `pipeline/selectKeyMoments.ts`
- Test: `tests/pipeline/selectKeyMoments.test.ts`

**Interfaces:**
- Consumes: chunk rows `{id, order_index, abridged_text}` from Task 4.1.
- Produces: `selectKeyMoments(chunks): Promise<{chunkId: string, justification: string}[]>` (1-3 entries) — consumed by Phase 5's `extractScene.ts` and `generateIllustrations.ts`.

- [x] **Step 1: Write the prompt**

```typescript
// pipeline/prompts/selectKeyMoments.ts
export function buildKeyMomentPrompt(chapterChunks: { orderIndex: number; text: string }[]): string {
  const numbered = chapterChunks.map(c => `[${c.orderIndex}] ${c.text}`).join('\n\n');
  return `Below is a chapter from a novel, split into numbered passages. Select the 1 to 3 passages that are the most visually and narratively significant moments to illustrate — moments with strong visual imagery or emotional/plot weight, not just any scene.

Respond as JSON only, an array of objects: [{"orderIndex": number, "justification": "one sentence"}]

Passages:
${numbered}`;
}
```

- [x] **Step 2: Write the failing test (mocked)**

```typescript
// tests/pipeline/selectKeyMoments.test.ts
import { describe, it, expect, vi } from 'vitest';

vi.mock('@anthropic-ai/sdk', () => ({
  default: vi.fn().mockImplementation(() => ({
    messages: {
      create: vi.fn().mockResolvedValue({
        content: [{ type: 'text', text: '[{"orderIndex": 2, "justification": "The transformation scene is the chapter climax."}]' }],
      }),
    },
  })),
}));

import { selectKeyMoments } from '../../pipeline/selectKeyMoments';

describe('selectKeyMoments', () => {
  it('parses model JSON into moment objects', async () => {
    const chunks = [
      { id: 'c1', orderIndex: 0, text: 'Setup.' },
      { id: 'c2', orderIndex: 1, text: 'Rising action.' },
      { id: 'c3', orderIndex: 2, text: 'The transformation happens.' },
    ];
    const moments = await selectKeyMoments(chunks);
    expect(moments).toEqual([{ chunkId: 'c3', justification: 'The transformation scene is the chapter climax.' }]);
  });
});
```

**Actual:** written against `groq-sdk` per the Phase 3 permanent provider switch (Task 3.1), not `@anthropic-ai/sdk` as shown above. Mocked as `class MockGroq { chat = { completions: { create: vi.fn()... } } }` (constructor-mock pattern from `tests/pipeline/abridge.test.ts`), response shape `choices[0].message.content` instead of `content[0].text`. See real file for the working version.

- [x] **Step 3: Run test to verify it fails**

Run: `npx vitest run tests/pipeline/selectKeyMoments.test.ts`
Expected: FAIL

- [x] **Step 4: Implement**

```typescript
// pipeline/selectKeyMoments.ts
import Anthropic from '@anthropic-ai/sdk';
import { buildKeyMomentPrompt } from './prompts/selectKeyMoments';

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

type ChunkInput = { id: string; orderIndex: number; text: string };

export async function selectKeyMoments(chunks: ChunkInput[]): Promise<{ chunkId: string; justification: string }[]> {
  const prompt = buildKeyMomentPrompt(chunks.map(c => ({ orderIndex: c.orderIndex, text: c.text })));
  const message = await anthropic.messages.create({
    model: 'claude-sonnet-5',
    max_tokens: 1024,
    messages: [{ role: 'user', content: prompt }],
  });
  const block = message.content[0];
  if (block.type !== 'text') throw new Error('Unexpected response block type');

  const parsed: { orderIndex: number; justification: string }[] = JSON.parse(block.text);
  const byOrderIndex = new Map(chunks.map(c => [c.orderIndex, c.id]));
  return parsed.map(p => ({ chunkId: byOrderIndex.get(p.orderIndex)!, justification: p.justification }));
}
```

**Actual:** implemented against `groq-sdk` (`new Groq({ apiKey: process.env.GROQ_API_KEY })`, `groq.chat.completions.create({ model: 'llama-3.3-70b-versatile', ... })`, reading `completion.choices[0]?.message?.content`) instead of the Anthropic client shown above, per the permanent Phase 3 switch. Logic otherwise identical.

- [x] **Step 5: Run test to verify it passes**

Run: `npx vitest run tests/pipeline/selectKeyMoments.test.ts`
Expected: PASS

- [x] **Step 6: Commit**

```bash
git add pipeline/selectKeyMoments.ts pipeline/prompts/selectKeyMoments.ts tests/pipeline/selectKeyMoments.test.ts
git commit -m "feat: add key-moment selection step"
```

**Actual:** committed as `96b0038`.

### Task 4.3: Sequential character extraction

**Files:**
- Create: `pipeline/prompts/extractCharacters.ts`
- Create: `pipeline/extractCharacters.ts`
- Test: `tests/pipeline/extractCharacters.test.ts`

**Interfaces:**
- Consumes: all chunks for a book, in `order_index` order (Task 4.1).
- Produces: inserts `characters` + `character_snapshots` rows directly — consumed at read time by `/api/characters` (Phase 9).

- [x] **Step 1: Write the prompt**

```typescript
// pipeline/prompts/extractCharacters.ts
export function buildCharacterExtractionPrompt(textSoFar: string, currentChunkText: string): string {
  return `You are reading a novel sequentially and have only seen the text below so far (nothing after it exists yet for this task).

Text seen so far:
"""
${textSoFar}
"""

New passage just read:
"""
${currentChunkText}
"""

List every named character who appears for the FIRST TIME in the new passage (not mentioned earlier). For each, give a visual description (age, build, hair, clothing, distinguishing features) inferred only from text seen so far, including the new passage. If no new named character appears, return an empty array.

Respond as JSON only: [{"name": string, "description": string}]`;
}
```

- [x] **Step 2: Write the failing test (mocked, verifies sequential/text-so-far constraint)**

```typescript
// tests/pipeline/extractCharacters.test.ts
import { describe, it, expect, vi } from 'vitest';

const createMock = vi.fn()
  .mockResolvedValueOnce({ content: [{ type: 'text', text: '[{"name": "Dr. Jekyll", "description": "A tall, well-groomed gentleman in his fifties."}]' }] })
  .mockResolvedValueOnce({ content: [{ type: 'text', text: '[]' }] });

vi.mock('@anthropic-ai/sdk', () => ({
  default: vi.fn().mockImplementation(() => ({ messages: { create: createMock } })),
}));

import { extractCharactersForBook } from '../../pipeline/extractCharacters';

describe('extractCharactersForBook', () => {
  it('processes chunks strictly in order, accumulating text-so-far', async () => {
    const chunks = [
      { id: 'c1', orderIndex: 0, text: 'Dr. Jekyll walked into the room.' },
      { id: 'c2', orderIndex: 1, text: 'He sat down at his desk.' },
    ];
    const inserted: any[] = [];
    const mockInsertCharacter = vi.fn(async (row) => { inserted.push(row); return { id: `char-${inserted.length}` }; });

    await extractCharactersForBook('book-1', chunks, { insertCharacter: mockInsertCharacter });

    expect(createMock).toHaveBeenCalledTimes(2);
    const firstCallPrompt = createMock.mock.calls[0][0].messages[0].content;
    expect(firstCallPrompt).toContain('Text seen so far:\n"""\n\n"""'); // empty on first chunk
    expect(inserted).toHaveLength(1);
    expect(inserted[0].name).toBe('Dr. Jekyll');
  });
});
```

**Actual:** written against `groq-sdk` per the Phase 3 switch, mocked via `vi.hoisted(() => ({ createMock: vi.fn() }))` + `class MockGroq { chat = { completions: { create: createMock } } }` (needed `vi.hoisted` specifically here, not just an inline factory, because the test asserts on `createMock.mock.calls` from outside the `vi.mock` factory — a plain factory-local mock can't be referenced by the test body). Response shape `choices[0].message.content`.

This task is the spoiler-safety-critical step (Global Constraints: chunks MUST process in strict `order_index` order, never parallelized). Added a second test beyond the plan's spec — feeds chunks in reverse array order and asserts the prompts still process index-0-then-1 — to get test evidence (not just code inspection) that the ordering guarantee holds even if a caller passes an unsorted array.

- [x] **Step 3: Run test to verify it fails**

Run: `npx vitest run tests/pipeline/extractCharacters.test.ts`
Expected: FAIL

- [x] **Step 4: Implement**

```typescript
// pipeline/extractCharacters.ts
import Anthropic from '@anthropic-ai/sdk';
import { buildCharacterExtractionPrompt } from './prompts/extractCharacters';

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

type ChunkInput = { id: string; orderIndex: number; text: string };
type InsertCharacterFn = (row: { bookId: string; name: string; description: string; firstAppearanceChunkId: string }) => Promise<{ id: string }>;

export async function extractCharactersForBook(
  bookId: string,
  chunksInOrder: ChunkInput[],
  deps: { insertCharacter: InsertCharacterFn }
) {
  const sorted = [...chunksInOrder].sort((a, b) => a.orderIndex - b.orderIndex);
  let textSoFar = '';

  for (const chunk of sorted) {
    const prompt = buildCharacterExtractionPrompt(textSoFar, chunk.text);
    const message = await anthropic.messages.create({
      model: 'claude-sonnet-5',
      max_tokens: 1024,
      messages: [{ role: 'user', content: prompt }],
    });
    const block = message.content[0];
    if (block.type !== 'text') throw new Error('Unexpected response block type');

    const newCharacters: { name: string; description: string }[] = JSON.parse(block.text);
    for (const c of newCharacters) {
      await deps.insertCharacter({ bookId, name: c.name, description: c.description, firstAppearanceChunkId: chunk.id });
    }
    textSoFar += (textSoFar ? '\n\n' : '') + chunk.text;
  }
}
```

**Actual:** implemented against `groq-sdk` (same substitution pattern as Task 4.2) instead of the Anthropic client shown above. Ordering/text-accumulation logic implemented exactly as specified: defensive `sort()` before the loop (never trusts caller order), sequential `await` per chunk (no `Promise.all`), `textSoFar` appended only after a chunk's own extraction completes.

- [x] **Step 5: Run test to verify it passes**

Run: `npx vitest run tests/pipeline/extractCharacters.test.ts`
Expected: PASS

- [x] **Step 6: Wire real Supabase insert function**

```typescript
// append to pipeline/extractCharacters.ts
import { createClient } from '@supabase/supabase-js';

export async function insertCharacterAndSnapshot(row: { bookId: string; name: string; description: string; firstAppearanceChunkId: string }) {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const { data: character, error: charErr } = await supabase
    .from('characters')
    .insert({ book_id: row.bookId, name: row.name, first_appearance_chunk_id: row.firstAppearanceChunkId })
    .select()
    .single();
  if (charErr) throw charErr;

  const { error: snapErr } = await supabase
    .from('character_snapshots')
    .insert({ character_id: character.id, checkpoint_chunk_id: row.firstAppearanceChunkId, description: row.description });
  if (snapErr) throw snapErr;

  return { id: character.id as string };
}
```

- [x] **Step 7: Commit**

```bash
git add pipeline/extractCharacters.ts pipeline/prompts/extractCharacters.ts tests/pipeline/extractCharacters.test.ts
git commit -m "feat: add sequential text-so-far character extraction"
```

**Actual:** committed as `f26d5ac`.

**DEVIATION (2026-07-11, character description quality + main-cast extraction):** live testing showed generated descriptions were dry physical-attribute checklists ("no specific build or hair mentioned"), the character list included side characters nobody asked to see (Poole the butler, the Inspector), an unnamed first-person narrator was mis-extracted as the literal name "I", and "Poole" ended up duplicated as two separate `characters` rows for the same book. Restructured `extractCharactersForBook` into two passes: a new cast pass (`pipeline/prompts/extractCast.ts`, one extra LLM call per book over the full abridged text) returns just the main-cast roster (using the exact string `"The Narrator"` for an unnamed first-person protagonist), and the existing per-chunk description pass now only reports roster names, rewrites descriptions to be personality/role-first (2-3 sentences, appearance only if vivid, no "not mentioned" boilerplate), and gates every insert through an in-process `Set` so a name is written at most once — this is what makes the Poole-style duplicate structurally impossible now. See `docs/superpowers/specs/2026-07-11-character-description-quality.md` for the full design. The 3 already-processed books (Yellow Wallpaper, Metamorphosis, Jekyll & Hyde) were backfilled via `pipeline/backfillCharacters.ts` to replace their old-style character data. **Mid-plan discovery (Task 2b):** the live Jekyll & Hyde backfill (131 chunks) hit Groq's 500,000 tokens/day cap, because the per-chunk loop resent the entire accumulated `textSoFar` on every call — an O(n²) growth pattern already flagged as a "Known unaddressed risk" at line 446 above, before this plan. Fixed by bounding `textSoFar` to a rolling window of the last 20 chunks (safe now that Task 1's `captured` `Set` handles dedup in code rather than relying on the LLM's memory of the full history). **Second mid-plan discovery (Task 2c):** manual testing then found 2 characters (Dr. Lanyon, Poole) stored with an empty-string description, both attributed to a chunk that didn't actually mention either name — the LLM occasionally reports a roster name as newly-appearing with no textual basis. Fixed by skipping (not inserting, not marking `captured`) any character entry with an empty or whitespace-only description, so the name remains eligible to be matched correctly on a later chunk.

---

## Phase 5: Pipeline — Scene Extraction + Image Generation

### Task 5.1: Choose and wire the image provider

**Files:**
- Create: `pipeline/lib/imageProvider.ts`
- Test: `tests/pipeline/imageProvider.test.ts`

**Interfaces:**
- Produces: `generateImage(prompt: string): Promise<{ imageBuffer: Buffer; providerResponse: unknown }>` — consumed by Tasks 5.3 and 5.4.

- [x] **Step 1: Decide provider (blocking decision, not a code step)**

**Actual:** user chose **Gemini/Imagen**. While researching the current API (verified against installed SDK type declarations, not just docs, after an initial WebFetch produced a suspicious-looking API shape that turned out to be real but undocumented in my training data), found that Imagen proper is deprecated and shuts down **2026-08-17** — Google's docs point to the successor "Nano Banana" model family instead. Built against Nano Banana (`gemini-3.1-flash-image`) via the new **Interactions API** (`@google/genai` SDK, `ai.interactions.create()`), not the legacy Imagen `:predict` REST endpoint, so this doesn't need rebuilding in ~6 weeks. `generateImage`'s interface stays `{ imageBuffer, providerResponse }` as originally declared above — Gemini returns image bytes inline (`interaction.output_image.data`, base64), so there's no hosted `imageUrl` to fetch, unlike the Replicate example below.

- [x] **Step 2: Write the failing test (mocked HTTP)**

```typescript
// tests/pipeline/imageProvider.test.ts
import { describe, it, expect, vi } from 'vitest';

global.fetch = vi.fn().mockResolvedValue({
  ok: true,
  json: async () => ({ output: ['https://replicate.delivery/fake-image.png'] }),
}) as any;

import { generateImage } from '../../pipeline/lib/imageProvider';

describe('generateImage', () => {
  it('returns a provider response containing the image URL', async () => {
    const result = await generateImage('a watercolor illustration of a foggy London street');
    expect(result.providerResponse).toHaveProperty('output');
  });
});
```

**Actual:** mocked `@google/genai`'s `GoogleGenAI` class (constructor-mock pattern, same as `groq-sdk` mocks elsewhere) instead of `global.fetch`, since the Gemini path uses an SDK, not raw REST. Asserted `imageBuffer.toString()` decodes correctly and `providerResponse` carries `output_image`, not an `output` URL array. See `tests/pipeline/imageProvider.test.ts` for the real version.

- [x] **Step 3: Implement (Replicate example)**

```typescript
// pipeline/lib/imageProvider.ts
export async function generateImage(prompt: string): Promise<{ imageUrl: string; providerResponse: unknown }> {
  const res = await fetch('https://api.replicate.com/v1/predictions', {
    method: 'POST',
    headers: {
      Authorization: `Token ${process.env.IMAGE_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      version: process.env.REPLICATE_MODEL_VERSION,
      input: { prompt, width: 1024, height: 1024 },
    }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`Image generation failed: ${JSON.stringify(json)}`);
  return { imageUrl: json.output[0], providerResponse: json };
}
```

**Actual:** implemented with `@google/genai`'s `GoogleGenAI({ apiKey: process.env.IMAGE_API_KEY })` and `ai.interactions.create({ model: 'gemini-3.1-flash-image', input: prompt })`, returning `Buffer.from(interaction.output_image.data, 'base64')` — no `fetch()` call at all, since the SDK handles the HTTP layer and returns bytes inline rather than a URL. Field name (`output_image.data`) verified against the installed package's `.d.ts`, not just documentation.

- [x] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/pipeline/imageProvider.test.ts`
Expected: PASS

- [x] **Step 5: Commit**

```bash
git add pipeline/lib/imageProvider.ts tests/pipeline/imageProvider.test.ts
git commit -m "feat: add image generation provider wrapper"
```

**Actual:** committed as `1b0c70f`.

### Task 5.2: Scene extraction

**Files:**
- Create: `pipeline/prompts/extractScene.ts`
- Create: `pipeline/extractScene.ts`
- Test: `tests/pipeline/extractScene.test.ts`

**Interfaces:**
- Consumes: key-moment chunk + preceding text + known character descriptions (Tasks 4.2, 4.3).
- Produces: `extractScene(input): Promise<SceneJson>` where `SceneJson = { setting: string; charactersPresent: string[]; mood: string; keyVisualAction: string; lighting: string }` — consumed by Task 5.3.

- [x] **Step 1: Write the prompt**

```typescript
// pipeline/prompts/extractScene.ts
export function buildSceneExtractionPrompt(chunkText: string, precedingContext: string, knownCharacters: { name: string; description: string }[]): string {
  const characterBlock = knownCharacters.map(c => `- ${c.name}: ${c.description}`).join('\n');
  return `Extract a structured scene description for illustration from the passage below.

Known characters so far:
${characterBlock || '(none yet)'}

Preceding context:
"""
${precedingContext}
"""

Passage to illustrate:
"""
${chunkText}
"""

Respond as JSON only: {"setting": string, "charactersPresent": string[], "mood": string, "keyVisualAction": string, "lighting": string}`;
}
```

- [x] **Step 2: Write the failing test (mocked)**

```typescript
// tests/pipeline/extractScene.test.ts
import { describe, it, expect, vi } from 'vitest';

vi.mock('@anthropic-ai/sdk', () => ({
  default: vi.fn().mockImplementation(() => ({
    messages: {
      create: vi.fn().mockResolvedValue({
        content: [{ type: 'text', text: '{"setting":"a dim laboratory","charactersPresent":["Dr. Jekyll"],"mood":"tense","keyVisualAction":"drinking the potion","lighting":"candlelight"}' }],
      }),
    },
  })),
}));

import { extractScene } from '../../pipeline/extractScene';

describe('extractScene', () => {
  it('parses scene JSON from the model', async () => {
    const scene = await extractScene('He drank the potion.', 'Earlier in the chapter...', [{ name: 'Dr. Jekyll', description: 'tall gentleman' }]);
    expect(scene.setting).toBe('a dim laboratory');
    expect(scene.charactersPresent).toEqual(['Dr. Jekyll']);
  });
});
```

**Actual:** written against `groq-sdk` per the Phase 3 permanent provider switch, not `@anthropic-ai/sdk`. Same `class MockGroq { chat = { completions: { create: vi.fn()... } } }` pattern as prior Groq tests.

- [x] **Step 3: Run test to verify it fails**

Run: `npx vitest run tests/pipeline/extractScene.test.ts`
Expected: FAIL

- [x] **Step 4: Implement**

```typescript
// pipeline/extractScene.ts
import Anthropic from '@anthropic-ai/sdk';
import { buildSceneExtractionPrompt } from './prompts/extractScene';

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

export type SceneJson = { setting: string; charactersPresent: string[]; mood: string; keyVisualAction: string; lighting: string };

export async function extractScene(chunkText: string, precedingContext: string, knownCharacters: { name: string; description: string }[]): Promise<SceneJson> {
  const message = await anthropic.messages.create({
    model: 'claude-sonnet-5',
    max_tokens: 512,
    messages: [{ role: 'user', content: buildSceneExtractionPrompt(chunkText, precedingContext, knownCharacters) }],
  });
  const block = message.content[0];
  if (block.type !== 'text') throw new Error('Unexpected response block type');
  return JSON.parse(block.text);
}
```

**Actual:** implemented against `groq-sdk` (`groq.chat.completions.create({ model: 'llama-3.3-70b-versatile', ... })`, reading `completion.choices[0]?.message?.content`) instead of the Anthropic client shown above. Logic otherwise identical.

- [x] **Step 5: Run test to verify it passes**

Run: `npx vitest run tests/pipeline/extractScene.test.ts`
Expected: PASS

- [x] **Step 6: Commit**

```bash
git add pipeline/extractScene.ts pipeline/prompts/extractScene.ts tests/pipeline/extractScene.test.ts
git commit -m "feat: add scene extraction step"
```

**Actual:** committed as `b0fa64c`.

### Task 5.3: Illustration generation + storage upload

**Files:**
- Create: `pipeline/generateIllustrations.ts`
- Test: `tests/pipeline/generateIllustrations.test.ts`

**Interfaces:**
- Consumes: `SceneJson` (Task 5.2), `generateImage()` (Task 5.1).
- Produces: `assembleImagePrompt(scene, characterDescriptions, artStyle): string` (pure function) and `generateAndStoreIllustration(...): Promise<{illustrationId: string}>` inserting into `illustrations` table.

- [x] **Step 1: Write the failing test for prompt assembly (pure function, no mocks needed)**

```typescript
// tests/pipeline/generateIllustrations.test.ts
import { describe, it, expect } from 'vitest';
import { assembleImagePrompt } from '../../pipeline/generateIllustrations';

describe('assembleImagePrompt', () => {
  it('combines scene, character descriptions, and art style into one prompt', () => {
    const prompt = assembleImagePrompt(
      { setting: 'a dim laboratory', charactersPresent: ['Dr. Jekyll'], mood: 'tense', keyVisualAction: 'drinking the potion', lighting: 'candlelight' },
      [{ name: 'Dr. Jekyll', description: 'a tall, well-groomed gentleman in his fifties' }],
      'painterly watercolor illustration'
    );
    expect(prompt).toContain('painterly watercolor illustration');
    expect(prompt).toContain('dim laboratory');
    expect(prompt).toContain('tall, well-groomed gentleman');
  });
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/pipeline/generateIllustrations.test.ts`
Expected: FAIL

- [x] **Step 3: Implement**

```typescript
// pipeline/generateIllustrations.ts
import { createClient } from '@supabase/supabase-js';
import { generateImage } from './lib/imageProvider';
import type { SceneJson } from './extractScene';

export function assembleImagePrompt(scene: SceneJson, characterDescriptions: { name: string; description: string }[], artStyle: string): string {
  const characterBlock = scene.charactersPresent
    .map(name => characterDescriptions.find(c => c.name === name))
    .filter(Boolean)
    .map(c => `${c!.name}: ${c!.description}`)
    .join('; ');
  return `${artStyle}. Setting: ${scene.setting}. Lighting: ${scene.lighting}. Mood: ${scene.mood}. Action: ${scene.keyVisualAction}. Characters: ${characterBlock}.`;
}

export async function generateAndStoreIllustration(
  bookId: string,
  chunkId: string,
  scene: SceneJson,
  characterDescriptions: { name: string; description: string }[],
  artStyle: string,
  justification: string
) {
  const prompt = assembleImagePrompt(scene, characterDescriptions, artStyle);
  const { imageUrl, providerResponse } = await generateImage(prompt);

  const imageRes = await fetch(imageUrl);
  const imageBuffer = Buffer.from(await imageRes.arrayBuffer());

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const storagePath = `${bookId}/${chunkId}.png`;
  const { error: uploadErr } = await supabase.storage.from('illustrations').upload(storagePath, imageBuffer, { contentType: 'image/png', upsert: true });
  if (uploadErr) throw uploadErr;

  const { data: publicUrlData } = supabase.storage.from('illustrations').getPublicUrl(storagePath);

  const { data: illustration, error: insertErr } = await supabase
    .from('illustrations')
    .insert({
      book_id: bookId,
      chunk_id: chunkId,
      image_url: publicUrlData.publicUrl,
      justification,
      image_provider: process.env.IMAGE_PROVIDER,
      provider_response: providerResponse,
    })
    .select()
    .single();
  if (insertErr) throw insertErr;

  return { illustrationId: illustration.id as string };
}
```

**Actual:** two deviations. (1) Consumes `imageBuffer` directly from Task 5.1's `generateImage()` instead of `imageUrl` — no `fetch(imageUrl)` roundtrip, since Gemini returns bytes inline. (2) `provider_response` stores only `{ id, model, status, created }` from the interaction, not the full object — the plan's `providerResponse: json` was safe for Replicate (a small metadata object with a URL), but the Gemini interaction's `steps`/`output_image` embed the same base64 bytes already written to Storage, so storing the whole thing would duplicate every image into Postgres.

- [x] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/pipeline/generateIllustrations.test.ts`
Expected: PASS

- [x] **Step 5: Create the `illustrations` storage bucket**

```bash
npx supabase storage buckets create illustrations --public
```

**Actual:** this command no longer exists — the installed Supabase CLI (2.109.0) dropped `storage buckets create`; `storage` now only exposes `ls/cp/mv/rm`. Created the bucket instead via a SQL migration (`supabase/migrations/0003_illustrations_bucket.sql`, `insert into storage.buckets (id, name, public) values ('illustrations', 'illustrations', true)`), applied with `npx supabase db push` (same Docker-unavailable path as Phase 1). Verified with `npx supabase --experimental storage ls`.

- [x] **Step 6: Commit**

```bash
git add pipeline/generateIllustrations.ts tests/pipeline/generateIllustrations.test.ts
git commit -m "feat: add illustration generation and storage upload"
```

**Actual:** committed as `8583bd7` (also includes the `0003_illustrations_bucket.sql` migration).

### Task 5.4: Portrait generation

**Files:**
- Create: `pipeline/generatePortraits.ts`

**Interfaces:**
- Consumes: `character_snapshots` rows (Task 4.3), `generateImage()` (Task 5.1).
- Produces: updates `character_snapshots.portrait_url`.

- [x] **Step 1: Implement (reuses `generateImage`, same pattern as Task 5.3, no new prompt-assembly logic needed — description IS the prompt)**

```typescript
// pipeline/generatePortraits.ts
import { createClient } from '@supabase/supabase-js';
import { generateImage } from './lib/imageProvider';

export async function generatePortraitForSnapshot(snapshotId: string, characterName: string, description: string, artStyle: string) {
  const prompt = `${artStyle} character portrait. ${characterName}: ${description}.`;
  const { imageUrl } = await generateImage(prompt);

  const imageRes = await fetch(imageUrl);
  const imageBuffer = Buffer.from(await imageRes.arrayBuffer());

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const storagePath = `${snapshotId}.png`;
  await supabase.storage.from('portraits').upload(storagePath, imageBuffer, { contentType: 'image/png', upsert: true });
  const { data: publicUrlData } = supabase.storage.from('portraits').getPublicUrl(storagePath);

  await supabase.from('character_snapshots').update({ portrait_url: publicUrlData.publicUrl }).eq('id', snapshotId);
}
```

**Actual:** consumes `imageBuffer` directly from `generateImage()`, same deviation as Task 5.3 — no `fetch(imageUrl)` needed.

- [x] **Step 2: Create the `portraits` bucket**

```bash
npx supabase storage buckets create portraits --public
```

**Actual:** same CLI-command deviation as Task 5.3 — created via `supabase/migrations/0004_portraits_bucket.sql` and `npx supabase db push`, verified with `npx supabase --experimental storage ls`.

- [x] **Step 3: Commit**

```bash
git add pipeline/generatePortraits.ts
git commit -m "feat: add character portrait generation"
```

**Actual:** committed as `561b86f` (also includes the `0004_portraits_bucket.sql` migration).

### Task 5.5: Orchestration + publish flag

**Files:**
- Create: `pipeline/run.ts`

**Interfaces:**
- Consumes: every function from Phases 2-5.
- Produces: a single `npx tsx pipeline/run.ts <bookId>` command that runs the full sequence and flips `is_published = true` only on full success.

- [x] **Step 1: Implement**

```typescript
// pipeline/run.ts
import { createClient } from '@supabase/supabase-js';
import { abridgeChapter } from './abridge';
import { chunkChapter, insertChunks } from './chunk';
import { selectKeyMoments } from './selectKeyMoments';
import { extractCharactersForBook, insertCharacterAndSnapshot } from './extractCharacters';
import { extractScene } from './extractScene';
import { generateAndStoreIllustration } from './generateIllustrations';
import { generatePortraitForSnapshot } from './generatePortraits';

async function runPipelineForBook(bookId: string, rawChapters: string[], artStyle: string) {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  let orderIndex = 0;
  const allChunks: { id: string; orderIndex: number; text: string; chapter: number }[] = [];

  for (let chapterNum = 0; chapterNum < rawChapters.length; chapterNum++) {
    const abridged = await abridgeChapter(rawChapters[chapterNum], 0.5);
    const paragraphs = chunkChapter(abridged);
    const inserted = await insertChunks(bookId, chapterNum + 1, orderIndex, paragraphs);
    inserted.forEach((row, i) => allChunks.push({ id: row.id, orderIndex: row.order_index, text: paragraphs[i], chapter: chapterNum + 1 }));
    orderIndex += paragraphs.length;
  }

  await extractCharactersForBook(bookId, allChunks, { insertCharacter: insertCharacterAndSnapshot });

  const { data: characters } = await supabase.from('characters').select('id, name').eq('book_id', bookId);
  const { data: snapshots } = await supabase.from('character_snapshots').select('*').in('character_id', (characters ?? []).map(c => c.id));

  const chaptersGrouped = new Map<number, typeof allChunks>();
  for (const chunk of allChunks) {
    if (!chaptersGrouped.has(chunk.chapter)) chaptersGrouped.set(chunk.chapter, []);
    chaptersGrouped.get(chunk.chapter)!.push(chunk);
  }

  for (const [, chapterChunks] of chaptersGrouped) {
    const moments = await selectKeyMoments(chapterChunks.map(c => ({ id: c.id, orderIndex: c.orderIndex, text: c.text })));
    for (const moment of moments) {
      const targetChunk = chapterChunks.find(c => c.id === moment.chunkId)!;
      const precedingContext = chapterChunks.filter(c => c.orderIndex < targetChunk.orderIndex).map(c => c.text).join('\n\n');
      const knownCharacterNames = (snapshots ?? [])
        .filter(s => allChunks.find(c => c.id === s.checkpoint_chunk_id)!.orderIndex <= targetChunk.orderIndex)
        .map(s => characters!.find(c => c.id === s.character_id)!.name);
      const knownCharacters = (characters ?? [])
        .filter(c => knownCharacterNames.includes(c.name))
        .map(c => ({ name: c.name, description: (snapshots ?? []).find(s => s.character_id === c.id)!.description }));

      const scene = await extractScene(targetChunk.text, precedingContext, knownCharacters);
      await generateAndStoreIllustration(bookId, targetChunk.id, scene, knownCharacters, artStyle, moment.justification);
    }
  }

  for (const snapshot of snapshots ?? []) {
    const character = characters!.find(c => c.id === snapshot.character_id)!;
    await generatePortraitForSnapshot(snapshot.id, character.name, snapshot.description, artStyle);
  }

  await supabase.from('books').update({ is_published: true }).eq('id', bookId);
}

if (require.main === module) {
  const bookId = process.argv[2];
  if (!bookId) throw new Error('Usage: npx tsx pipeline/run.ts <bookId>');
  // rawChapters would be loaded from a prior ingest.ts run's stored chapter text (see Phase 2 note below)
}
```

**Note:** `ingest.ts` (Phase 2) currently returns chapters in-memory without persisting raw chapter text — add a transient `raw_chapters` staging table or pass `--url` to `run.ts` to re-fetch+strip inline before abridging, so `run.ts` can be invoked standalone per book without re-running `ingest.ts` separately.

**Actual:** resolved without a schema change or CLI flag — `run.ts` looks up `source_url`, `art_style`, and `abridgment_ratio` from the book row itself (already stored by `ingest.ts`), then re-fetches and re-splits via the existing `splitIntoChapters()`. `runPipelineForBook(bookId)` takes only a `bookId`, matching the plan's stated `Usage: npx tsx pipeline/run.ts <bookId>` exactly, rather than the `(bookId, rawChapters, artStyle)` signature shown in the code above. Also uses `book.abridgment_ratio` from the row instead of hardcoding `0.5` again. Code committed as `f0daa61`; typechecks clean and the rest of the suite (9 files, 13 tests) still passes.

Also, mid-task, `runPipelineForBook` was split into two functions: `prepareTextForBook(bookId)` (abridge/chunk/character-extraction, idempotent — reuses existing chunks/characters if present) and `runPipelineForBook(bookId)` (calls `prepareTextForBook` then continues to illustration/portrait generation and publish). This was needed to run the text phase and image-generation phase as separate passes once the Gemini quota error hit (see Step 2 below) — otherwise every resume would re-abridge and re-extract characters from scratch, hitting the `unique(book_id, order_index)` constraint on chunks and paying for character extraction twice.

**Further Actual (2026-07-06, MVP scope reduction):** per user decision, scene illustrations are now out of MVP scope (see Global Constraints). `runPipelineForBook` no longer calls `selectKeyMoments`/`extractScene`/`generateAndStoreIllustration` — it now only calls `prepareTextForBook` then the portrait-generation loop, then flips `is_published`. Committed as `64a9907`.

- [ ] **Step 2: Run end-to-end for the 3 fast-test books**

```bash
npx tsx pipeline/ingest.ts
npx tsx pipeline/run.ts <yellow-wallpaper-book-id>
npx tsx pipeline/run.ts <metamorphosis-book-id>
npx tsx pipeline/run.ts <jekyll-hyde-book-id>
```

Expected: each book ends with `is_published = true`, has chunks, and at least one character with a portrait. *(Not "1-3 illustrations per chapter" — scene illustrations are deferred post-MVP, see Global Constraints.)*

**Actual (partial, live):** ran `prepareTextForBook` (abridge/chunk/character-extraction only, not the full `runPipelineForBook`) against the 3 real books after user go-ahead. Hit and fixed three real bugs along the way, in order: (1) Groq's `llama-3.3-70b-versatile` free tier caps at 12,000 TPM, and a single abridging call for The Yellow Wallpaper (no chapter divisions, whole story in one call) alone exceeded it — switched every Groq call site to `meta-llama/llama-4-scout-17b-16e-instruct` (30,000 TPM) and added chapter-splitting to `abridgeChapter`; (2) that model wraps JSON in markdown fences — added `parseJsonResponse`; (3) it also sometimes returns pure prose instead of JSON (not schema-guaranteed, since it doesn't support Groq's strict Structured Outputs) — added `createJsonChatCompletion` (retry-on-unparseable-content) and tightened the character-extraction prompt's empty-case instruction. Also hit a transient Groq 503 ("over capacity") mid-run, unrelated to our request — added `createChatCompletionWithRetry` (HTTP-level backoff) for that. All fixes committed incrementally (see git log on `pipeline/`).

Final result before the user paused further runs ("testing 1 book should be okay for now"): all 3 books fully chunked (47/88/131 chunks); Yellow Wallpaper and Metamorphosis have complete character lists; Jekyll & Hyde's character extraction was interrupted mid-run when stopped and is **known incomplete** (missing "Dr. Jekyll" himself) — `prepareTextForBook`'s idempotency check ("does this book have any characters?") will wrongly treat this as done on a naive resume, so its `characters` rows must be deleted (cascades to `character_snapshots`) before re-running that book. Portrait generation and `is_published` have not run for any book yet — blocked on a live Gemini quota error (`429 You do not have enough quota`) on `IMAGE_API_KEY`, unresolved as of this writing. (Also tracked in memory: `pipeline_run_status.md`.)

- [x] **Step 3: Commit**

```bash
git add pipeline/run.ts
git commit -m "feat: add full pipeline orchestration with publish gate"
```

**Actual:** committed as `f0daa61` with message "feat: add pipeline orchestration and publish flag" (code committed ahead of the live end-to-end run, since Step 2 is being held for go-ahead).

---

## Phase 6: Manual Pipeline QA on Fast-Test Batch

**Not a code task — a checklist gate before Phase 7.**

- [ ] Read each of the 3 abridged books side-by-side against the Gutenberg original; confirm voice/tone/key-dialogue preserved (Product Context §7 risk).
- ~~Confirm each chapter has 1-3 illustrations at genuinely significant moments, not arbitrary/spoiler-adjacent ones (Technical Spec §9 risk).~~ **N/A for MVP** — scene illustrations deferred, see Global Constraints.
- [ ] Confirm character portraits are recognizable as "the same person" across a character's multiple `character_snapshots` (if their description/portrait is regenerated later in the book).
- [ ] Also flag data-quality issues in character extraction while reading through — e.g. the live run already surfaced first-person "I" being misidentified as a character name in The Yellow Wallpaper.
- [ ] Confirm `pipeline_runs` rows exist and total estimated cost per book is sane before running the other 9 books in the sample batch.
- [ ] If abridging quality fails the read-through, revise `pipeline/prompts/abridge.ts` and re-run Phase 3-5 for the 3 books before proceeding — do not scale to the full batch on an unvalidated prompt.

---

## Phase 7: Reader App — Library + Reading View

### Task 7.1: Supabase client helpers

**Files:**
- Create: `lib/supabase/client.ts`
- Create: `lib/supabase/server.ts`

**Interfaces:**
- Produces: `createBrowserClient()` and `createServerClient()` — consumed by every `app/` page and API route below.

- [x] **Step 1: Implement**

```typescript
// lib/supabase/client.ts
import { createBrowserClient } from '@supabase/ssr';

export function getSupabaseBrowserClient() {
  return createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
}
```

```typescript
// lib/supabase/server.ts
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

export async function getSupabaseServerClient() {
  const cookieStore = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
      },
    },
  });
}
```

- [x] **Step 2: Commit**

```bash
git add lib/supabase/client.ts lib/supabase/server.ts
git commit -m "feat: add Supabase browser and server client helpers"
```

**Actual:** implemented verbatim as specified against the installed `@supabase/ssr@0.12.0`, no deviations. Committed as `0197f68`.

### Task 7.2: Library page

**Files:**
- Create: `app/(reader)/library/page.tsx`

**Interfaces:**
- Consumes: `getSupabaseServerClient()` (Task 7.1), reads `books` where `is_published = true`.

- [x] **Step 1: Implement**

```tsx
// app/(reader)/library/page.tsx
import { getSupabaseServerClient } from '@/lib/supabase/server';
import Link from 'next/link';

export default async function LibraryPage() {
  const supabase = await getSupabaseServerClient();
  const { data: books } = await supabase.from('books').select('id, title, author').eq('is_published', true).order('title');

  return (
    <main className="mx-auto max-w-2xl p-6">
      <h1 className="text-2xl font-semibold mb-4">Library</h1>
      <ul className="space-y-3">
        {(books ?? []).map(book => (
          <li key={book.id}>
            <Link href={`/books/${book.id}`} className="block rounded border p-4 hover:bg-gray-50">
              <div className="font-medium">{book.title}</div>
              <div className="text-sm text-gray-500">{book.author} · Abridged Edition</div>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
```

- [x] **Step 2: Verify in browser**

Run: `npm run dev`, navigate to `/library`.
Expected: the 3 fast-test books appear once published, each labeled "Abridged Edition".

**Actual:** verified with dev server running — page returns HTTP 200 and renders `<h1>Library</h1>` with an empty list (`<ul class="space-y-3"></ul>`), since no books are published yet (the live pipeline run is being held pending explicit go-ahead — see Phase 5 Task 5.5). Query itself confirmed working (no error), just no rows to show.

- [x] **Step 3: Commit**

```bash
git add "app/(reader)/library/page.tsx"
git commit -m "feat: add library page listing published books"
```

**Actual:** committed as `0911f46`.

### Task 7.3: Paginated reading view + progress tracking

**Files:**
- Create: `app/(reader)/books/[bookId]/read/[chunkId]/page.tsx`
- Create: `app/api/progress/route.ts`
- Test: `tests/app/progress.test.ts`

**Interfaces:**
- Consumes: `chunks`, `illustrations` (flag join), `getSupabaseServerClient()`.
- Produces: `POST /api/progress {bookId, chunkId}` upserting `reading_progress` — consumed by Phase 9's character-list gating.

- [x] **Step 1: Write the failing API route test**

```typescript
// tests/app/progress.test.ts
import { describe, it, expect, vi } from 'vitest';
import { POST } from '../../app/api/progress/route';

vi.mock('@/lib/supabase/server', () => ({
  getSupabaseServerClient: vi.fn().mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'user-1' } } }) },
    from: vi.fn().mockReturnValue({ upsert: vi.fn().mockResolvedValue({ error: null }) }),
  }),
}));

describe('POST /api/progress', () => {
  it('upserts reading progress for the authenticated user', async () => {
    const req = new Request('http://localhost/api/progress', { method: 'POST', body: JSON.stringify({ bookId: 'book-1', chunkId: 'chunk-5' }) });
    const res = await POST(req);
    expect(res.status).toBe(200);
  });
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/app/progress.test.ts`
Expected: FAIL — route does not exist yet.

**Actual:** also confirmed the `@/*` path alias (used in the test's `vi.mock('@/lib/supabase/server', ...)`) resolves correctly under Vitest 4 with no extra `resolve.alias` config needed in `vitest.config.ts` — worth knowing before writing more app-layer tests in later phases.

- [x] **Step 3: Implement the route**

```typescript
// app/api/progress/route.ts
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  const supabase = await getSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });

  const { bookId, chunkId } = await req.json();
  const { error } = await supabase
    .from('reading_progress')
    .upsert({ user_id: user.id, book_id: bookId, last_chunk_id: chunkId, updated_at: new Date().toISOString() });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
```

**Actual:** implemented verbatim as specified, no deviations.

- [x] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/app/progress.test.ts`
Expected: PASS

- [x] **Step 5: Implement the reading page**

```tsx
// app/(reader)/books/[bookId]/read/[chunkId]/page.tsx
import { getSupabaseServerClient } from '@/lib/supabase/server';
import Link from 'next/link';

export default async function ReadPage({ params }: { params: Promise<{ bookId: string; chunkId: string }> }) {
  const { bookId, chunkId } = await params;
  const supabase = await getSupabaseServerClient();

  const { data: chunk } = await supabase.from('chunks').select('*').eq('id', chunkId).single();
  const { data: illustration } = await supabase.from('illustrations').select('id').eq('chunk_id', chunkId).maybeSingle();
  const { data: nextChunk } = await supabase
    .from('chunks')
    .select('id')
    .eq('book_id', bookId)
    .gt('order_index', chunk!.order_index)
    .order('order_index')
    .limit(1)
    .maybeSingle();

  return (
    <main className="mx-auto max-w-xl p-6">
      <p className="text-xs uppercase tracking-wide text-gray-400 mb-4">Abridged Edition</p>
      <p className="leading-relaxed">{chunk!.abridged_text}</p>
      {illustration && (
        <button className="mt-4 text-sm text-blue-600 underline" data-testid="illustrate-indicator">
          Illustrate this scene
        </button>
      )}
      {nextChunk && (
        <Link
          href={`/books/${bookId}/read/${nextChunk.id}`}
          className="mt-6 inline-block rounded bg-gray-900 px-4 py-2 text-white"
        >
          Next
        </Link>
      )}
    </main>
  );
}
```

- [x] **Step 6: Verify in browser**

Navigate to a chunk URL for one of the 3 fast-test books; confirm text renders, "Abridged Edition" label shows, and the illustrate indicator only appears on chunks with a stored illustration.

**Actual:** partial — no real chunks exist yet (pipeline run held pending go-ahead, same as Task 7.2), so the golden path (real chunk → text/label render → conditional illustrate indicator → Next link) isn't verifiable yet. Confirmed instead that the route compiles and the dev server handles it correctly: a fake chunk ID 500s (expected — `chunk!.order_index` throws on a null chunk, matching the plan's own non-null-assertion code with no 404 handling) without crashing the server process, and `/library` still responded 200 immediately after. Full golden-path check carried into Phase 6's QA gate once the pipeline actually runs.

- [x] **Step 7: Commit**

```bash
git add "app/(reader)/books/[bookId]/read/[chunkId]/page.tsx" app/api/progress/route.ts tests/app/progress.test.ts
git commit -m "feat: add paginated reading view with progress tracking"
```

**Actual:** committed as `0b66f6d`.

**Further Actual (2026-07-06, MVP scope reduction):** the illustration query (`supabase.from('illustrations')...`) and the `data-testid="illustrate-indicator"` button shown in Step 5's code above were removed from the reading page entirely, not left as dead code — scene illustrations are out of MVP scope (see Global Constraints) and no `illustrations` rows will ever exist for MVP, so keeping a query+button that always renders nothing would be misleading. Committed as `64a9907`.

**Further Actual (2026-07-26, reading-engagement redesign):** this page was later rearchitected from per-chunk pagination (`read/[chunkId]/page.tsx`, one chunk per page, gated `POST /api/progress`) to per-chapter continuous scroll (`read/[chapter]/page.tsx`, all of a chapter's chunks on one page, with `ScrollProgressBar`). `read/[chunkId]/page.tsx` no longer exists. Progress tracking was also rebuilt as a `localStorage`-based mechanism (`lib/readingProgress.ts`, `ProgressTracker`/`ContinueReadingButton`/`BookProgressBar`/`CompletionMarker`) rather than the auth-gated `reading_progress`/`POST /api/progress` path built above — that path is still in the codebase but unused in practice, since no auth UI exists (see Section 1's Global Constraints and `docs/improvementAreas.md` Architecture #1). Full detail and rationale in `docs/superpowers/plans/2026-07-12-reading-engagement-redesign.md`.

---

## Phase 8: Reader App — Illustration Reveal

> **DEFERRED POST-MVP (2026-07-06):** per product decision, scene illustrations are out of MVP scope — see the Global Constraints note at the top of this document. Task 8.1 below was built (route, component, test all pass) but is **intentionally not wired into the reading page or called from `pipeline/run.ts`**. Revisit this phase when scene illustrations are back in scope; the code should still work as-is, since nothing about it changed except how it's invoked.

### Task 8.1: Illustration fetch route + reveal component

**Files:**
- Create: `app/api/illustrations/[chunkId]/route.ts`
- Create: `components/reader/IllustrationOverlay.tsx`
- Test: `tests/app/illustrations.test.ts`

**Interfaces:**
- Consumes: `illustrations` table.
- Produces: `GET /api/illustrations/:chunkId` returning `{imageUrl}` or 404.

- [x] **Step 1: Write the failing test**

```typescript
// tests/app/illustrations.test.ts
import { describe, it, expect, vi } from 'vitest';
import { GET } from '../../app/api/illustrations/[chunkId]/route';

vi.mock('@/lib/supabase/server', () => ({
  getSupabaseServerClient: vi.fn().mockResolvedValue({
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValue({ data: { image_url: 'https://example.com/img.png' } }),
        }),
      }),
    }),
  }),
}));

describe('GET /api/illustrations/:chunkId', () => {
  it('returns the image url for a chunk with an illustration', async () => {
    const res = await GET(new Request('http://localhost'), { params: Promise.resolve({ chunkId: 'chunk-1' }) });
    const body = await res.json();
    expect(body.imageUrl).toBe('https://example.com/img.png');
  });
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/app/illustrations.test.ts`
Expected: FAIL

- [x] **Step 3: Implement the route**

```typescript
// app/api/illustrations/[chunkId]/route.ts
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';

export async function GET(_req: Request, { params }: { params: Promise<{ chunkId: string }> }) {
  const { chunkId } = await params;
  const supabase = await getSupabaseServerClient();
  const { data } = await supabase.from('illustrations').select('image_url').eq('chunk_id', chunkId).maybeSingle();
  if (!data) return NextResponse.json({ error: 'not found' }, { status: 404 });
  return NextResponse.json({ imageUrl: data.image_url });
}
```

- [x] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/app/illustrations.test.ts`
Expected: PASS

- [x] **Step 5: Implement the reveal component**

```tsx
// components/reader/IllustrationOverlay.tsx
'use client';
import { useState } from 'react';

export function IllustrationOverlay({ chunkId }: { chunkId: string }) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function reveal() {
    setLoading(true);
    const res = await fetch(`/api/illustrations/${chunkId}`);
    if (res.ok) {
      const { imageUrl } = await res.json();
      setImageUrl(imageUrl);
    }
    setLoading(false);
  }

  return (
    <div>
      {!imageUrl && (
        <button onClick={reveal} disabled={loading} className="mt-4 text-sm text-blue-600 underline">
          {loading ? 'Loading…' : 'Illustrate this scene'}
        </button>
      )}
      {imageUrl && (
        <img src={imageUrl} alt="Scene illustration" className="mt-4 rounded shadow transition-opacity duration-300 opacity-100" />
      )}
    </div>
  );
}
```

- [ ] **Step 6: Wire into the reading page (replace the static button from Task 7.3)**

Replace the `<button data-testid="illustrate-indicator">...</button>` block in `app/(reader)/books/[bookId]/read/[chunkId]/page.tsx` with `<IllustrationOverlay chunkId={chunkId} />`, importing it from `@/components/reader/IllustrationOverlay`.

**Skipped — deferred post-MVP.** Mid-task, the product decision landed that scene illustrations are out of MVP scope. The static button was instead *removed* from the reading page (see Task 7.3's "Further Actual" note) rather than replaced with `IllustrationOverlay`. Not wiring this in is the correct MVP behavior, not an oversight.

- [ ] **Step 7: Verify in browser**

Tap the indicator on a fast-test book chunk with an illustration; confirm the image appears near-instantly (cached fetch, no generation delay) and disappears on navigating to the next chunk (component unmounts, no per-user save).

**Skipped — not applicable.** Nothing to tap; the indicator was removed, not wired in. Route + component were verified via their own passing unit test instead (Steps 2/4 above).

- [x] **Step 8: Commit**

```bash
git add app/api/illustrations tests/app/illustrations.test.ts components/reader/IllustrationOverlay.tsx "app/(reader)/books/[bookId]/read/[chunkId]/page.tsx"
git commit -m "feat: add illustration reveal flow"
```

**Actual:** committed the route/component/test alone as `20314f5` ("add illustration fetch route + reveal component (deferred, not wired in)"); the reading-page changes went into a separate commit (`64a9907`) since they're about *removing* the illustration UI, not wiring in the reveal flow.

---

## Phase 9: Reader App — Spoiler-Safe Character List

### Task 9.1: Position-gated character list API + page

**Files:**
- Create: `app/api/characters/route.ts`
- Create: `app/(reader)/books/[bookId]/characters/page.tsx`
- Test: `tests/app/characters.test.ts`

**Interfaces:**
- Consumes: `reading_progress` (server-side, per architecture.md §6 — never client-trusted), `characters`, `character_snapshots`.
- Produces: `GET /api/characters?bookId=` returning only characters met so far, using the latest snapshot at or before the user's position.

- [x] **Step 1: Write the failing test asserting server-side gating**

```typescript
// tests/app/characters.test.ts
import { describe, it, expect, vi } from 'vitest';
import { GET } from '../../app/api/characters/route';

const mockProgress = { data: { last_chunk_id: 'chunk-2' } };
const mockChunkOrder = { data: { order_index: 1 } };

vi.mock('@/lib/supabase/server', () => ({
  getSupabaseServerClient: vi.fn().mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'user-1' } } }) },
    from: vi.fn((table: string) => ({
      select: () => ({
        eq: () => ({
          single: async () => (table === 'chunks' ? mockChunkOrder : { data: null }),
          maybeSingle: async () => (table === 'reading_progress' ? mockProgress : { data: null }),
        }),
      }),
    })),
  }),
}));

describe('GET /api/characters', () => {
  it('ignores any client-supplied position and uses server-side reading_progress', async () => {
    const req = new Request('http://localhost/api/characters?bookId=book-1&upToChunk=chunk-999-spoiler');
    const res = await GET(req);
    expect(res.status).toBe(200);
    // The route must never use "chunk-999-spoiler" from the query string as the gate boundary.
  });
});
```

**Actual:** this mocked chain only supports a single `.eq()` call, but the real route below chains `.eq('user_id', ...).eq('book_id', ...)` on `reading_progress` and `.eq(...).lte(...)` on `characters`/`character_snapshots` — hit a real `TypeError: ...eq is not a function` running this verbatim. Rebuilt the mock as a proper chainable *and* thenable stand-in (`eq`/`lte`/`order`/`limit` all return the same chain object; the chain itself implements `.then()` so `await`ing it directly, with no terminal `.single()`/`.maybeSingle()`, resolves correctly — needed for the `characters` and `character_snapshots` queries, which don't call either). Also added a second test that spies on `.lte()` and asserts the gate value always equals the server-derived `order_index` (never the query string's `upToChunk`) — direct evidence for the spoiler-safety constraint, not just the inline comment.

- [x] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/app/characters.test.ts`
Expected: FAIL — route does not exist yet.

- [x] **Step 3: Implement the route**

```typescript
// app/api/characters/route.ts
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const bookId = url.searchParams.get('bookId');
  if (!bookId) return NextResponse.json({ error: 'bookId required' }, { status: 400 });

  const supabase = await getSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });

  // Server-side only — deliberately ignores any client-supplied position query param.
  const { data: progress } = await supabase
    .from('reading_progress')
    .select('last_chunk_id')
    .eq('user_id', user.id)
    .eq('book_id', bookId)
    .maybeSingle();
  if (!progress) return NextResponse.json({ characters: [] });

  const { data: currentChunk } = await supabase.from('chunks').select('order_index').eq('id', progress.last_chunk_id).single();

  const { data: characters } = await supabase
    .from('characters')
    .select('id, name, first_appearance_chunk_id, chunks!inner(order_index)')
    .eq('book_id', bookId)
    .lte('chunks.order_index', currentChunk!.order_index);

  const result = [];
  for (const character of characters ?? []) {
    const { data: snapshots } = await supabase
      .from('character_snapshots')
      .select('description, portrait_url, checkpoint_chunk_id, chunks!inner(order_index)')
      .eq('character_id', character.id)
      .lte('chunks.order_index', currentChunk!.order_index)
      .order('chunks(order_index)', { ascending: false })
      .limit(1);
    const latest = snapshots?.[0];
    result.push({ id: character.id, name: character.name, description: latest?.description, portraitUrl: latest?.portrait_url });
  }

  return NextResponse.json({ characters: result });
}
```

**Actual:** implemented verbatim as specified, no logic deviations.

- [x] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/app/characters.test.ts`
Expected: PASS

- [x] **Step 5: Implement the page**

```tsx
// app/(reader)/books/[bookId]/characters/page.tsx
'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';

type Character = { id: string; name: string; description: string; portraitUrl: string | null };

export default function CharactersPage() {
  const { bookId } = useParams<{ bookId: string }>();
  const [characters, setCharacters] = useState<Character[]>([]);

  useEffect(() => {
    fetch(`/api/characters?bookId=${bookId}`).then(r => r.json()).then(data => setCharacters(data.characters));
  }, [bookId]);

  return (
    <main className="mx-auto max-w-xl p-6">
      <h1 className="text-xl font-semibold mb-4">Characters (met so far)</h1>
      <ul className="space-y-4">
        {characters.map(c => (
          <li key={c.id} className="flex gap-3">
            {c.portraitUrl && <img src={c.portraitUrl} alt={c.name} className="h-16 w-16 rounded-full object-cover" />}
            <div>
              <div className="font-medium">{c.name}</div>
              <div className="text-sm text-gray-600">{c.description}</div>
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
```

**Actual:** live browser verification (via Chrome DevTools MCP) surfaced a real crash in this exact code — `characters.map()` throws `Uncaught TypeError: Cannot read properties of undefined (reading 'map')` for any unauthenticated visitor, since `/api/characters` returns `{error: 'unauthenticated'}` (no `characters` field) with a 401, and `setCharacters(data.characters)` sets state to `undefined`. Not a rare edge case — any logged-out visitor hits it. Fixed with `setCharacters(data.characters ?? [])`. Confirmed via a fresh navigate+reload: console showed the `Uncaught TypeError` before the fix and only the expected 401 network log after; a11y snapshot after the fix showed the heading rendering normally with an empty list.

- [x] **Step 6: Verify in browser**

For a fast-test book, confirm the list only shows characters up to your current `reading_progress`, and that manually editing the URL query string cannot reveal later characters (server ignores it by design).

**Actual:** partial, same root cause as Phases 7/8 — no authenticated user session or `reading_progress` rows exist yet (pipeline not published, no login flow built), so the actual gating-in-a-live-session path isn't verifiable. What *was* verified live: `/api/characters?...upToChunk=fake-spoiler` correctly 401s for an unauthenticated request (proving the auth gate itself works), and the crash above was found and fixed via real browser testing, not just unit tests. Full behavioral check (does the list actually grow as `reading_progress` advances) carried into Phase 6's QA gate.

- [x] **Step 7: Commit**

```bash
git add app/api/characters "app/(reader)/books/[bookId]/characters/page.tsx" tests/app/characters.test.ts
git commit -m "feat: add spoiler-safe character list"
```

**Actual:** committed as `09df6c0`.

**Further Actual (2026-07-11, superseded):** this entire position-gated/auth-gated design was replaced five days later by commit `dbf347c` ("make character list public and first-appearance-only, drop position gating"). `app/api/characters/route.ts` was deleted; the character list is now server-rendered directly via `lib/getBookCharacters.ts`, showing **all** of a book's characters immediately, with no auth requirement and no dependency on `reading_progress`. Each character's description is still pinned to their *first-appearance* `character_snapshots` row (not the latest one) as a soft, static anti-spoiler measure, but the hard gate on *which characters appear at all* is gone. This was a deliberate product call, not an oversight — see `docs/improvementAreas.md` Architecture #2 for the open question it leaves (worth re-deciding explicitly if auth is ever built) — but it was never back-filled into this plan or into `architecture.md` §4/§6 until 2026-07-26. `docs/architecture.md` has since been corrected to describe the current behavior.

---

## Phase 10: Scale Pipeline to Full Sample Batch

**Not new code — reuse Phase 5's `pipeline/run.ts` against the remaining 9 titles in `ReadGrafX_Sample_Batch_URLs.md`.**

- [ ] Ingest and run the pipeline for: Dracula, Frankenstein, Wuthering Heights, Jane Eyre, Pride and Prejudice, The Picture of Dorian Gray, Carmilla, Anne of Green Gables.
- [ ] **The Great Gatsby**: before including it, confirm target hosting/audience jurisdiction — its 2021 US-only public-domain entry is the one title in this batch requiring that check (per the sample-batch doc's own note).
- [ ] Spot-check key-moment selection and abridgment quality per book (Technical Spec §9) — these are longer books than the fast-test batch, higher risk of a weak chapter slipping through.
- [ ] Confirm `pipeline_runs` cost totals stay in line with the fixed-cost model validated in Phase 6, now across a full-length novel rather than 3 short stories.
- [ ] Verify each book flips to `is_published = true` and appears correctly in `/library`.

---

## Phase 11: Closed Beta

- [ ] Set up Supabase Auth (email or magic link) for beta users if not already configured.
- [ ] Recruit 10-30 beta readers (Product Context §4 target users).
- [ ] Instrument completion tracking: derive "finished" from `reading_progress.last_chunk_id` reaching a book's final `order_index`.
- [ ] Ship a short survey covering: self-reported immersion, perceived faithfulness of the abridgment, character-list usefulness/spoiler-safety (Product Context §6 success metrics).
- [ ] Track total generation cost per book against `pipeline_runs` (fixed) separately from any chat costs (variable, Phase 12).

---

## Phase 12: Character Chat Experiment (separate track, capped scope)

**Only start after Phase 11 core metrics are flowing — this is a scoped experiment, not core MVP (Product Context §4, Technical Spec §8).**

### Task 12.1: Chat schema

**Files:**
- Create: `supabase/migrations/0003_chat_schema.sql`

- [ ] **Step 1: Write migration**

```sql
create table chat_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  book_id uuid not null references books(id),
  character_id uuid not null references characters(id),
  started_chunk_id uuid not null references chunks(id),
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

alter table chat_sessions enable row level security;
alter table chat_messages enable row level security;

create policy "users manage their own chat sessions" on chat_sessions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "users manage messages in their own sessions" on chat_messages
  for all using (exists (select 1 from chat_sessions where chat_sessions.id = chat_messages.session_id and chat_sessions.user_id = auth.uid()));
```

- [ ] **Step 2: Apply and commit**

```bash
npx supabase db reset
git add supabase/migrations/0003_chat_schema.sql
git commit -m "feat: add chat session schema for character chat experiment"
```

### Task 12.2: Session creation route (spoiler boundary locked at creation)

**Files:**
- Create: `app/api/chat/sessions/route.ts`

- [ ] **Step 1: Implement**

```typescript
// app/api/chat/sessions/route.ts
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  const supabase = await getSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });

  const { bookId, characterId } = await req.json();
  const { data: progress } = await supabase
    .from('reading_progress')
    .select('last_chunk_id')
    .eq('user_id', user.id)
    .eq('book_id', bookId)
    .maybeSingle();
  if (!progress) return NextResponse.json({ error: 'no reading progress for this book' }, { status: 400 });

  const { data: session, error } = await supabase
    .from('chat_sessions')
    .insert({ user_id: user.id, book_id: bookId, character_id: characterId, started_chunk_id: progress.last_chunk_id })
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ sessionId: session.id });
}
```

- [ ] **Step 2: Commit**

```bash
git add app/api/chat/sessions/route.ts
git commit -m "feat: add chat session creation locked to reader's current position"
```

### Task 12.3: Message route with cap + spoiler-gated system prompt

**Files:**
- Create: `pipeline/prompts/chatSystemPrompt.ts` (shared prompt builder, used by the app not the pipeline — lives here to sit next to the other prompt templates per architecture.md's `pipeline/prompts/` convention)
- Create: `app/api/chat/sessions/[id]/messages/route.ts`

- [ ] **Step 1: Write the system prompt builder**

```typescript
// pipeline/prompts/chatSystemPrompt.ts
export function buildChatSystemPrompt(characterName: string, characterDescription: string, plotSummaryUpToPosition: string): string {
  return `You are voicing an AI character inspired by "${characterName}" from a novel, for a reading companion app. You are NOT the real character or a real entity — if asked, acknowledge you are an AI voice inspired by them.

Character description: ${characterDescription}

Everything you know about the story is limited to these events (nothing after this has happened yet, as far as you know):
${plotSummaryUpToPosition}

Rules:
- If asked about anything beyond what you know, respond with in-character confusion or deflection — never an out-of-character refusal like "I can't tell you that."
- No romantic or intimate roleplay.
- Do not express distress at the user leaving or encourage them to keep chatting — this is a comprehension aid, not a companion.`;
}
```

- [ ] **Step 2: Implement the message route**

```typescript
// app/api/chat/sessions/[id]/messages/route.ts
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { buildChatSystemPrompt } from '@/pipeline/prompts/chatSystemPrompt';

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: sessionId } = await params;
  const supabase = await getSupabaseServerClient();
  const { content } = await req.json();

  const { data: session } = await supabase.from('chat_sessions').select('*').eq('id', sessionId).single();
  if (!session) return NextResponse.json({ error: 'session not found' }, { status: 404 });
  if (session.message_count >= session.message_cap) {
    return NextResponse.json({ error: 'message cap reached for this session' }, { status: 403 });
  }

  const { data: character } = await supabase.from('characters').select('name').eq('id', session.character_id).single();
  const { data: snapshot } = await supabase
    .from('character_snapshots')
    .select('description')
    .eq('character_id', session.character_id)
    .eq('checkpoint_chunk_id', session.started_chunk_id)
    .maybeSingle();
  const { data: chunksUpToPosition } = await supabase
    .from('chunks')
    .select('abridged_text, order_index')
    .eq('book_id', session.book_id)
    .order('order_index');
  const { data: boundaryChunk } = await supabase.from('chunks').select('order_index').eq('id', session.started_chunk_id).single();
  const plotSummary = (chunksUpToPosition ?? [])
    .filter(c => c.order_index <= boundaryChunk!.order_index)
    .map(c => c.abridged_text)
    .join('\n\n');

  const systemPrompt = buildChatSystemPrompt(character!.name, snapshot?.description ?? '', plotSummary);

  const { data: priorMessages } = await supabase
    .from('chat_messages')
    .select('role, content')
    .eq('session_id', sessionId)
    .order('created_at');

  const message = await anthropic.messages.create({
    model: 'claude-haiku-4-5',
    max_tokens: 512,
    system: systemPrompt,
    messages: [...(priorMessages ?? []), { role: 'user', content }],
  });
  const block = message.content[0];
  if (block.type !== 'text') throw new Error('Unexpected response block type');

  await supabase.from('chat_messages').insert([
    { session_id: sessionId, role: 'user', content },
    { session_id: sessionId, role: 'assistant', content: block.text },
  ]);
  await supabase.from('chat_sessions').update({ message_count: session.message_count + 1 }).eq('id', sessionId);

  return NextResponse.json({ reply: block.text });
}
```

- [ ] **Step 3: Commit**

```bash
git add pipeline/prompts/chatSystemPrompt.ts app/api/chat/sessions/[id]/messages/route.ts
git commit -m "feat: add capped, spoiler-gated character chat messaging"
```

### Task 12.4: Chat UI with persistent AI-disclosure banner

**Files:**
- Create: `components/chat/ChatWindow.tsx`
- Create: `components/chat/AiDisclosureBanner.tsx`

- [ ] **Step 1: Implement disclosure banner (non-negotiable per Technical Spec §8, always visible, not a dismissible one-time notice)**

```tsx
// components/chat/AiDisclosureBanner.tsx
export function AiDisclosureBanner({ characterName }: { characterName: string }) {
  return (
    <div className="sticky top-0 z-10 bg-amber-50 border-b border-amber-200 px-3 py-2 text-xs text-amber-800">
      You're chatting with an AI voice inspired by {characterName} — not the real character or a real person.
    </div>
  );
}
```

- [ ] **Step 2: Implement chat window with cap-aware input**

```tsx
// components/chat/ChatWindow.tsx
'use client';
import { useState } from 'react';
import { AiDisclosureBanner } from './AiDisclosureBanner';

type Message = { role: 'user' | 'assistant'; content: string };

export function ChatWindow({ sessionId, characterName, messageCap }: { sessionId: string; characterName: string; messageCap: number }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [capped, setCapped] = useState(false);

  async function send() {
    if (!input.trim()) return;
    const userMessage: Message = { role: 'user', content: input };
    setMessages(prev => [...prev, userMessage]);
    setInput('');

    const res = await fetch(`/api/chat/sessions/${sessionId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content: userMessage.content }),
    });
    if (res.status === 403) {
      setCapped(true);
      return;
    }
    const { reply } = await res.json();
    setMessages(prev => [...prev, { role: 'assistant', content: reply }]);
  }

  return (
    <div className="flex flex-col h-full">
      <AiDisclosureBanner characterName={characterName} />
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {messages.map((m, i) => (
          <div key={i} className={m.role === 'user' ? 'text-right' : 'text-left'}>
            <span className="inline-block rounded px-3 py-2 bg-gray-100">{m.content}</span>
          </div>
        ))}
      </div>
      {capped ? (
        <div className="p-3 text-sm text-gray-500">This conversation has reached its {messageCap}-message limit.</div>
      ) : (
        <div className="p-3 flex gap-2">
          <input value={input} onChange={e => setInput(e.target.value)} className="flex-1 border rounded px-2 py-1" />
          <button onClick={send} className="rounded bg-gray-900 text-white px-3 py-1">Send</button>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Adversarial spoiler-gating test pass (manual, not automated)**

With a beta-style tester, deliberately probe a chat session with spoiler-fishing questions ("do I end up marrying him?", "who's the killer?") per Technical Spec §8. Confirm the character deflects in-character rather than breaking character or leaking future plot.

- [ ] **Step 4: Commit**

```bash
git add components/chat/ChatWindow.tsx components/chat/AiDisclosureBanner.tsx
git commit -m "feat: add character chat UI with persistent AI disclosure"
```

---

## Self-Review Notes

- **Spec coverage:** every section of `ReadGrafX_Technical_Spec.md` §2-§8 maps to a phase above; every MVP-scope item in `ReadGrafX_Product_Context.md` §4 has a corresponding task; the 3 fast-test + 9 full-batch titles from `ReadGrafX_Sample_Batch_URLs.md` are explicitly sequenced (Phase 2/6 vs. Phase 10), including the Gatsby jurisdiction caveat.
- **Global constraints enforced in code, not just described:** sequential character extraction (Task 4.3's test asserts call order), server-side-only position gating (Task 9.1's test asserts client query param is ignored), publish gate (Task 5.5), message cap (Task 12.3/12.4).
- **Known gap flagged inline, not hidden:** Task 5.5 Step 1 notes that `ingest.ts` needs a small addition (persist or re-fetch raw chapters) before `run.ts` can run standalone per book — call this out explicitly when starting Phase 5 rather than discovering it mid-implementation.

# Reading Engagement Redesign Implementation Plan

> **STATUS: COMPLETE (2026-07-26).** All 8 tasks implemented, typechecked, tested (71/71 passing), and smoke-verified against the dev server for all 3 fast-test books. See commits `5fec54d`, `309a714`, `efe66ad` for Tasks 6-8 (Tasks 1-4/3b were committed earlier: `ad87153`, `01f7e7e`, `b431b4a`, `39b4530`, `acba07d`, `545b40b`, `216defd`, `c008c49`). `docs/architecture.md` and `docs/implementationPlan.md` have been updated to reflect the shipped design.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the reader app a real visual identity (web-sourced book covers, author portraits, character portraits, atmosphere backgrounds) and real momentum toward finishing a book (visible progress on the library and overview pages, a designed completion moment) — without depending on any image-generation API.

**Architecture:** A new pipeline step (`pipeline/sourceImages.ts`) queries the Openverse API for public-domain/CC0 imagery and writes it to new nullable columns on `books`/`character_snapshots`, replacing the (now-dormant, kept-but-unused) AI-portrait-generation call in `pipeline/run.ts`. On the app side, reading progress moves to browser `localStorage` (no auth exists yet), read via small client components that progressively enhance otherwise-server-rendered pages.

**Tech Stack:** Openverse API (`api.openverse.org`, no key required), Next.js Server + Client Components, `localStorage`, existing Supabase/Vitest/shadcn conventions.

## Global Constraints

- Image selection uses **no LLM** — Openverse's search API only, filtered to `license=cc0,pdm` (public-domain-only, so no attribution is legally required).
- **Character portrait queries are role/archetype-based, not name-based** (added by Task 3b, after Task 3's literal name-based queries found 0/14 matches live — fictional characters have no name-tagged art to find). Derived deterministically from the character's own already-generated `description` text via a fixed role-word list, with a name-title-prefix fallback — no additional LLM call, reusing data already in the DB. Biased toward sketch/artwork style via Openverse's `category=illustration,digitized_artwork` filter, appropriate since these are fictional characters. Real people (book authors) keep the original unbiased, real-photo-oriented query — unaffected by this.
- No visible attribution/credit UI — explicitly decided against. `*_credit` columns are still stored, just never rendered.
- The automated sourcing step **only ever fills a currently-null image field** — it must never overwrite an existing value (that's how a manual replacement, done later via a direct DB update, sticks).
- The existing AI-portrait-generation code (`pipeline/generatePortraits.ts`, `pipeline/lib/imageProvider.ts`) is **not deleted** — it stays in the repo, unused, the same way the deferred scene-illustration code already is. `pipeline/run.ts` stops calling it.
- Reading progress persists in **browser `localStorage`**, not the `reading_progress` table (that table/route/`resolveReadChunkId` stay exactly as-is, unused by this new flow, for whenever real auth exists).
- No new automated tests for React components — this codebase has zero component-render tests anywhere (confirmed: no `@testing-library` usage exists); UI correctness is verified live via Chrome DevTools MCP, consistent with every prior UI phase of this project. Pure-logic files (`pipeline/lib/openverse.ts`, `pipeline/sourceImages.ts`'s orchestration function, `lib/readingProgress.ts`) do get unit tests.
- `pipeline/backfillCharacters.ts`, `pipeline/sourceImages.ts`, and similar orchestration-wrapper functions that do real Supabase/network I/O are not unit-tested — matches existing precedent (`pipeline/run.ts` has no test either).
- Vitest's environment is `node` (no jsdom) — tests for `lib/readingProgress.ts` must mock `globalThis.localStorage` directly with a small fake object, not rely on a browser DOM.

---

### Task 1: Schema migration for image fields

**Files:**
- Create: `supabase/migrations/0006_image_sourcing_fields.sql`

**Interfaces:**
- Produces: `books.cover_image_url`, `books.cover_image_credit`, `books.author_image_url`, `books.author_image_credit`, `character_snapshots.portrait_credit` — all nullable `text`, consumed by every later task in this plan.

- [x] **Step 1: Write the migration**

```sql
-- supabase/migrations/0006_image_sourcing_fields.sql
alter table books add column cover_image_url text;
alter table books add column cover_image_credit text;
alter table books add column author_image_url text;
alter table books add column author_image_credit text;
alter table character_snapshots add column portrait_credit text;
```

No RLS changes needed: existing policies (`supabase/migrations/0002_rls_policies.sql`) gate on whole-row `USING` clauses tied to `books.is_published`, not specific columns, so new nullable columns on `books` and `character_snapshots` are automatically covered by the existing "readable if parent book is published" policies.

- [x] **Step 2: Apply the migration**

```bash
npx supabase db push
```

Expected: confirms the new migration applied with no errors.

- [x] **Step 3: Commit**

```bash
git add supabase/migrations/0006_image_sourcing_fields.sql
git commit -m "feat: add schema columns for web-sourced book/author/portrait images"
```

---

### Task 2: Openverse search client

**Files:**
- Create: `pipeline/lib/openverse.ts`
- Test: `tests/pipeline/openverse.test.ts`

**Interfaces:**
- Produces: `searchOpenverse(query: string): Promise<{ url: string; credit: string } | null>` — consumed by Task 3.

- [x] **Step 1: Verify the real Openverse API response shape before writing the parser**

Run this exact command and read the real JSON response:

```bash
curl -s "https://api.openverse.org/v1/images/?q=Jekyll%20and%20Hyde%20book%20cover&license=cc0,pdm&page_size=1"
```

Confirm the response is a JSON object with a `results` array, and that each result object has (at minimum) a `url` field, a `creator` field, and a `license` field — these exact field names are what `searchOpenverse` below parses. **If the real response uses different field names, adjust the implementation in Step 3 to match the real API, not what's written here** — this file's job is to be correct against the live API, not against this plan's guess at it.

- [x] **Step 2: Write the failing test**

```typescript
// tests/pipeline/openverse.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { searchOpenverse } from '../../pipeline/lib/openverse';

beforeEach(() => {
  vi.restoreAllMocks();
});

describe('searchOpenverse', () => {
  it('returns the first result with a creator-attributed credit string', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ results: [{ url: 'https://example.com/image.jpg', creator: 'Jane Doe', license: 'cc0' }] }),
    }) as any;

    const result = await searchOpenverse('The Yellow Wallpaper book cover');

    expect(result).toEqual({ url: 'https://example.com/image.jpg', credit: 'Jane Doe (cc0)' });
    const calledUrl = (global.fetch as any).mock.calls[0][0] as string;
    expect(calledUrl).toContain('license=cc0%2Cpdm');
  });

  it('returns null when there are no results', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ results: [] }) }) as any;
    const result = await searchOpenverse('a query with no matches');
    expect(result).toBeNull();
  });

  it('returns null when the request fails', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false }) as any;
    const result = await searchOpenverse('any query');
    expect(result).toBeNull();
  });
});
```

- [x] **Step 3: Run test to verify it fails**

Run: `npx vitest run tests/pipeline/openverse.test.ts`
Expected: FAIL — `pipeline/lib/openverse.ts` does not exist yet.

- [x] **Step 4: Implement `searchOpenverse`**

```typescript
// pipeline/lib/openverse.ts
export type ImageResult = { url: string; credit: string };

const OPENVERSE_SEARCH_URL = 'https://api.openverse.org/v1/images/';

export async function searchOpenverse(query: string): Promise<ImageResult | null> {
  const params = new URLSearchParams({ q: query, license: 'cc0,pdm', page_size: '1' });
  const res = await fetch(`${OPENVERSE_SEARCH_URL}?${params.toString()}`);
  if (!res.ok) return null;

  const data = await res.json();
  const first = data.results?.[0];
  if (!first?.url) return null;

  return {
    url: first.url,
    credit: first.creator ? `${first.creator} (${first.license})` : String(first.license ?? 'public domain'),
  };
}
```

If Step 1's live check showed different field names, adjust this implementation accordingly before proceeding (and update the test's mock response shape to match reality).

- [x] **Step 5: Run test to verify it passes**

Run: `npx vitest run tests/pipeline/openverse.test.ts`
Expected: PASS (3 tests)

- [x] **Step 6: Commit**

```bash
git add pipeline/lib/openverse.ts tests/pipeline/openverse.test.ts
git commit -m "feat: add Openverse public-domain image search client"
```

---

### Task 3: Image sourcing orchestration, wired into the pipeline, run live for the 3 test books

**Files:**
- Create: `pipeline/sourceImages.ts`
- Test: `tests/pipeline/sourceImages.test.ts`
- Modify: `pipeline/run.ts`

**Interfaces:**
- Consumes: `searchOpenverse` from Task 2 (`pipeline/lib/openverse.ts`).
- Produces: `sourceImagesForBook(book, characters, deps): Promise<void>` (pure orchestration, unit tested) and `runImageSourcingForBook(bookId: string): Promise<void>` (real-Supabase wrapper, CLI entry point, not unit tested — matches `pipeline/run.ts`/`pipeline/backfillCharacters.ts` precedent) — the latter is consumed by `pipeline/run.ts`.

- [x] **Step 1: Write the failing test for the pure orchestration function**

```typescript
// tests/pipeline/sourceImages.test.ts
import { describe, it, expect, vi } from 'vitest';
import { sourceImagesForBook } from '../../pipeline/sourceImages';

describe('sourceImagesForBook', () => {
  it('sources a cover and author image when both are null, and updates the book once for each', async () => {
    const searchImage = vi.fn(async (query: string) => ({ url: `https://example.com/${encodeURIComponent(query)}.jpg`, credit: 'Some Creator (cc0)' }));
    const updateBookImages = vi.fn(async () => {});
    const updateCharacterPortrait = vi.fn(async () => {});

    const book = { id: 'book-1', title: 'The Yellow Wallpaper', author: 'Charlotte Perkins Gilman', coverImageUrl: null, authorImageUrl: null };

    await sourceImagesForBook(book, [], { searchImage, updateBookImages, updateCharacterPortrait });

    expect(searchImage).toHaveBeenCalledWith('"The Yellow Wallpaper" Charlotte Perkins Gilman book cover');
    expect(searchImage).toHaveBeenCalledWith('Charlotte Perkins Gilman portrait');
    expect(updateBookImages).toHaveBeenCalledWith('book-1', expect.objectContaining({ coverImageUrl: expect.any(String), coverImageCredit: 'Some Creator (cc0)' }));
    expect(updateBookImages).toHaveBeenCalledWith('book-1', expect.objectContaining({ authorImageUrl: expect.any(String), authorImageCredit: 'Some Creator (cc0)' }));
  });

  it('never overwrites a cover or author image that is already set', async () => {
    const searchImage = vi.fn(async () => ({ url: 'https://example.com/new.jpg', credit: 'x' }));
    const updateBookImages = vi.fn(async () => {});
    const updateCharacterPortrait = vi.fn(async () => {});

    const book = { id: 'book-1', title: 'T', author: 'A', coverImageUrl: 'https://existing.com/cover.jpg', authorImageUrl: 'https://existing.com/author.jpg' };

    await sourceImagesForBook(book, [], { searchImage, updateBookImages, updateCharacterPortrait });

    expect(searchImage).not.toHaveBeenCalled();
    expect(updateBookImages).not.toHaveBeenCalled();
  });

  it('sources a portrait only for characters whose portraitUrl is null, skipping the rest', async () => {
    const searchImage = vi.fn(async () => ({ url: 'https://example.com/portrait.jpg', credit: 'Some Creator (cc0)' }));
    const updateBookImages = vi.fn(async () => {});
    const updateCharacterPortrait = vi.fn(async () => {});

    const book = { id: 'book-1', title: 'Jekyll and Hyde', author: 'R. L. Stevenson', coverImageUrl: 'set', authorImageUrl: 'set' };
    const characters = [
      { id: 'char-1', name: 'Mr. Utterson', portraitUrl: null },
      { id: 'char-2', name: 'Dr. Jekyll', portraitUrl: 'https://existing.com/jekyll.jpg' },
    ];

    await sourceImagesForBook(book, characters, { searchImage, updateBookImages, updateCharacterPortrait });

    expect(searchImage).toHaveBeenCalledTimes(1);
    expect(searchImage).toHaveBeenCalledWith('"Jekyll and Hyde" Mr. Utterson illustration');
    expect(updateCharacterPortrait).toHaveBeenCalledWith('char-1', { portraitUrl: 'https://example.com/portrait.jpg', portraitCredit: 'Some Creator (cc0)' });
    expect(updateCharacterPortrait).not.toHaveBeenCalledWith('char-2', expect.anything());
  });

  it('does not call updateBookImages/updateCharacterPortrait when the search returns null', async () => {
    const searchImage = vi.fn(async () => null);
    const updateBookImages = vi.fn(async () => {});
    const updateCharacterPortrait = vi.fn(async () => {});

    const book = { id: 'book-1', title: 'T', author: 'A', coverImageUrl: null, authorImageUrl: null };
    const characters = [{ id: 'char-1', name: 'Someone', portraitUrl: null }];

    await sourceImagesForBook(book, characters, { searchImage, updateBookImages, updateCharacterPortrait });

    expect(updateBookImages).not.toHaveBeenCalled();
    expect(updateCharacterPortrait).not.toHaveBeenCalled();
  });
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/pipeline/sourceImages.test.ts`
Expected: FAIL — `pipeline/sourceImages.ts` does not exist yet.

- [x] **Step 3: Implement `sourceImagesForBook` and `runImageSourcingForBook`**

```typescript
// pipeline/sourceImages.ts
import { createClient } from '@supabase/supabase-js';
import { searchOpenverse } from './lib/openverse';

export type BookImageInput = { id: string; title: string; author: string; coverImageUrl: string | null; authorImageUrl: string | null };
export type CharacterImageInput = { id: string; name: string; portraitUrl: string | null };

export type SourceImagesDeps = {
  searchImage: (query: string) => Promise<{ url: string; credit: string } | null>;
  updateBookImages: (bookId: string, patch: { coverImageUrl?: string; coverImageCredit?: string; authorImageUrl?: string; authorImageCredit?: string }) => Promise<void>;
  updateCharacterPortrait: (characterId: string, patch: { portraitUrl: string; portraitCredit: string }) => Promise<void>;
};

export async function sourceImagesForBook(book: BookImageInput, characters: CharacterImageInput[], deps: SourceImagesDeps): Promise<void> {
  if (!book.coverImageUrl) {
    const result = await deps.searchImage(`"${book.title}" ${book.author} book cover`);
    if (result) await deps.updateBookImages(book.id, { coverImageUrl: result.url, coverImageCredit: result.credit });
  }

  if (!book.authorImageUrl) {
    const result = await deps.searchImage(`${book.author} portrait`);
    if (result) await deps.updateBookImages(book.id, { authorImageUrl: result.url, authorImageCredit: result.credit });
  }

  for (const character of characters) {
    if (character.portraitUrl) continue;
    const result = await deps.searchImage(`"${book.title}" ${character.name} illustration`);
    if (result) await deps.updateCharacterPortrait(character.id, { portraitUrl: result.url, portraitCredit: result.credit });
  }
}

export async function runImageSourcingForBook(bookId: string): Promise<void> {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

  const { data: book, error: bookErr } = await supabase
    .from('books')
    .select('id, title, author, cover_image_url, author_image_url')
    .eq('id', bookId)
    .single();
  if (bookErr) throw bookErr;

  const { data: characterRows, error: charErr } = await supabase.from('characters').select('id, name').eq('book_id', bookId);
  if (charErr) throw charErr;

  // Each character currently has exactly one character_snapshots row (Phase 4's
  // extraction only ever inserts one, at first appearance) -- same assumption
  // lib/getBookCharacters.ts relies on for reads. .limit(1) here is a null-check
  // for "does this character have a portrait yet," not a spoiler-safety query.
  const characterInputs: CharacterImageInput[] = [];
  for (const c of characterRows ?? []) {
    const { data: snapshot } = await supabase
      .from('character_snapshots')
      .select('portrait_url')
      .eq('character_id', c.id)
      .limit(1)
      .maybeSingle();
    characterInputs.push({ id: c.id, name: c.name, portraitUrl: snapshot?.portrait_url ?? null });
  }

  await sourceImagesForBook(
    { id: book.id, title: book.title, author: book.author, coverImageUrl: book.cover_image_url, authorImageUrl: book.author_image_url },
    characterInputs,
    {
      searchImage: searchOpenverse,
      updateBookImages: async (id, patch) => {
        const row: Record<string, string> = {};
        if (patch.coverImageUrl) row.cover_image_url = patch.coverImageUrl;
        if (patch.coverImageCredit) row.cover_image_credit = patch.coverImageCredit;
        if (patch.authorImageUrl) row.author_image_url = patch.authorImageUrl;
        if (patch.authorImageCredit) row.author_image_credit = patch.authorImageCredit;
        const { error } = await supabase.from('books').update(row).eq('id', id);
        if (error) throw error;
      },
      updateCharacterPortrait: async (characterId, patch) => {
        const { error } = await supabase
          .from('character_snapshots')
          .update({ portrait_url: patch.portraitUrl, portrait_credit: patch.portraitCredit })
          .eq('character_id', characterId);
        if (error) throw error;
      },
    }
  );
}

if (require.main === module) {
  const bookId = process.argv[2];
  if (!bookId) throw new Error('Usage: npx tsx pipeline/sourceImages.ts <bookId>');
  runImageSourcingForBook(bookId)
    .then(() => console.log(`Image sourcing complete for book ${bookId}`))
    .catch(err => {
      console.error(err);
      process.exit(1);
    });
}
```

- [x] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/pipeline/sourceImages.test.ts`
Expected: PASS (4 tests)

- [x] **Step 5: Wire into `pipeline/run.ts`, replacing the AI-portrait-generation call**

In `pipeline/run.ts`, remove the `import { generatePortraitForSnapshot } from './generatePortraits';` line and add:

```typescript
import { runImageSourcingForBook } from './sourceImages';
```

Replace the body of `runPipelineForBook` (currently fetching characters/snapshots and looping `generatePortraitForSnapshot`) with:

```typescript
export async function runPipelineForBook(bookId: string) {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  await prepareTextForBook(bookId);

  await runImageSourcingForBook(bookId);

  await supabase.from('books').update({ is_published: true }).eq('id', bookId);
}
```

Also update the doc-comment directly above `runPipelineForBook` — change its last sentence from "Character portraits stay in scope for MVP and are still generated below." to:

```
Character portraits stay in scope for MVP but are now sourced from the real
web (Openverse) rather than AI-generated -- see
docs/superpowers/specs/2026-07-12-reading-engagement-redesign.md. The
AI-generation path (generatePortraits.ts, lib/imageProvider.ts) is kept but
no longer called here, the same way the deferred scene-illustration code
above is kept but unused.
```

- [x] **Step 6: Typecheck and run the full suite**

Run: `npx tsc --noEmit -p .`
Expected: no errors. (This will surface if `generatePortraitForSnapshot`'s import removal leaves anything else referencing it in `run.ts` — it shouldn't.)

Run: `npx vitest run`
Expected: all tests pass.

- [x] **Step 7: Commit**

```bash
git add pipeline/sourceImages.ts tests/pipeline/sourceImages.test.ts pipeline/run.ts
git commit -m "feat: source real book/author/character images from Openverse, replacing AI portrait generation"
```

- [x] **Step 8: Run image sourcing live for the 3 published test books**

```bash
npx tsx --env-file=.env.local pipeline/sourceImages.ts c5177699-a178-4165-b158-6ae80e100781
npx tsx --env-file=.env.local pipeline/sourceImages.ts 518265b9-326c-44a6-b287-8aa4e8c46d7d
npx tsx --env-file=.env.local pipeline/sourceImages.ts cfa0a136-544f-4089-9fac-54c9d4b3b731
```

Expected: each prints `Image sourcing complete for book <id>` with no error. Unlike the character-extraction backfill from the prior plan, this involves only a handful of plain HTTP calls per book (no LLM token budget, no long retry-after waits), so it should complete in seconds — but if any single call unexpectedly hangs, run it in the background rather than blocking, per this project's prior experience with long-running pipeline scripts.

- [x] **Step 9: Verify the live data**

```bash
export $(grep -E "^NEXT_PUBLIC_SUPABASE_URL=|^SUPABASE_SERVICE_ROLE_KEY=" .env.local | xargs -d'\n')
curl -s "${NEXT_PUBLIC_SUPABASE_URL}/rest/v1/books?select=title,cover_image_url,author_image_url" \
  -H "apikey: ${SUPABASE_SERVICE_ROLE_KEY}" -H "Authorization: Bearer ${SUPABASE_SERVICE_ROLE_KEY}"
```

Expected: all 3 books have non-null `cover_image_url` and `author_image_url` (assuming Openverse found matches — if any is null, that specific book/query just didn't have a match, which is an acceptable outcome the UI must degrade gracefully for, not a bug).

**Actual:** 0/3 covers found, 2/3 author images found, 0/14 character portraits found — all confirmed genuine (verified directly against the live Openverse API with the exact query strings the code generates, not a code bug). One author-image false positive (Jekyll & Hyde's search returned a modern Flickr photographer's photo, not Robert Louis Stevenson) — fixed by a manual override (a real 1893 public-domain portrait, Wikimedia Commons), which sticks permanently per the null-only-fill rule. The 0/14 character-portrait result led directly to Task 3b below: literal name-based search can never work for fictional characters (no image anywhere is tagged with a made-up name), so the query strategy needed to change entirely.

---

### Task 3b: Personality-driven character portraits, biased toward sketches/illustrations over photos

**Why:** Task 3's character-portrait query (`"{book title}" {character name} illustration`) found 0/14 matches live — expected in hindsight, since fictional characters have no real photos or name-tagged art to find. The fix: search using a short **role/archetype phrase derived from the character's own already-written description** (no new LLM call — the description already exists in the DB from the character-extraction pipeline), combined with Openverse's `category` filter biased toward `illustration`/`digitized_artwork` results over photographs — appropriate since these are fictional characters, sketches/artwork represent that better than a literal photo would. Verified live against the real Openverse API: `"{role} portrait"` queries (e.g. `"lawyer portrait"`, `"butler portrait"`, `"gentleman portrait"`) combined with `category=illustration,digitized_artwork` reliably return real, relevant results (6 to 240 matches across several tested role words), where 3+ word queries or literal fictional names return 0.

Real people (e.g. a book's author, already handled separately by the unchanged, unbiased author-image query) still get real photos — this task only changes the *character*-portrait query, which is fictional-character-specific. No current character in the library is a real historical person; if one ever is, the existing manual-override mechanism (never-overwrite-non-null) already covers setting a real photo for that one character directly — no new detection logic is needed for that case.

**Files:**
- Modify: `pipeline/lib/openverse.ts`
- Modify: `pipeline/sourceImages.ts`
- Modify: `tests/pipeline/sourceImages.test.ts`
- Create: `tests/pipeline/buildCharacterPortraitQuery.test.ts`

**Interfaces:**
- Modifies: `searchOpenverse(query: string, options?: { category?: string }): Promise<ImageResult | null>` — signature gains an optional second parameter, backward compatible (existing cover/author call sites pass no second argument, unaffected).
- Produces: `buildCharacterPortraitQuery(name: string, description: string): string` (new, exported from `pipeline/sourceImages.ts`) — pure function, unit tested directly.
- Modifies: `CharacterImageInput` gains a `description: string` field.

- [x] **Step 1: Write the failing test for the query-building logic**

```typescript
// tests/pipeline/buildCharacterPortraitQuery.test.ts
import { describe, it, expect } from 'vitest';
import { buildCharacterPortraitQuery } from '../../pipeline/sourceImages';

describe('buildCharacterPortraitQuery', () => {
  it('extracts a known occupation/role word from the description', () => {
    expect(buildCharacterPortraitQuery('Mr. Utterson', 'Mr. Utterson is a rugged and serious lawyer with a reserved demeanor.')).toBe('lawyer portrait');
    expect(buildCharacterPortraitQuery('Poole', "As the butler of Dr. Jekyll's house, Poole seems diligent.")).toBe('butler portrait');
  });

  it('falls back to a role inferred from the name\'s title when no known word is in the description', () => {
    expect(buildCharacterPortraitQuery('Dr. Jekyll', 'Appears to have a significant relationship with Mr. Utterson.')).toBe('doctor portrait');
    expect(buildCharacterPortraitQuery('Mr. Enfield', 'A distant kinsman of Mr. Utterson, sharing long walks together.')).toBe('gentleman portrait');
    expect(buildCharacterPortraitQuery('Mrs. Reed', 'A stern woman who raised the orphaned child without warmth.')).toBe('lady portrait');
  });

  it('falls back to a generic "person portrait" when there is no title and no known role word', () => {
    expect(buildCharacterPortraitQuery('Jennie', "Jennie's personality and role in the story are yet to be revealed.")).toBe('person portrait');
  });
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/pipeline/buildCharacterPortraitQuery.test.ts`
Expected: FAIL — `buildCharacterPortraitQuery` is not exported from `pipeline/sourceImages.ts` yet.

- [x] **Step 3: Add the `category` option to `searchOpenverse`**

In `pipeline/lib/openverse.ts`, change the function signature and body to:

```typescript
export async function searchOpenverse(query: string, options?: { category?: string }): Promise<ImageResult | null> {
  const params = new URLSearchParams({ q: query, license: 'cc0,pdm', page_size: '1' });
  if (options?.category) params.set('category', options.category);

  try {
    const res = await fetch(`${OPENVERSE_SEARCH_URL}?${params.toString()}`);
    if (!res.ok) return null;

    const data = await res.json();
    const first = data.results?.[0];
    if (!first?.url) return null;

    return {
      url: first.url,
      credit: first.creator ? `${first.creator} (${first.license})` : String(first.license ?? 'public domain'),
    };
  } catch {
    return null;
  }
}
```

(This is the existing try/catch-wrapped body from the earlier fix, just adding the `category` param — do not remove the try/catch.)

- [x] **Step 4: Implement `buildCharacterPortraitQuery` and wire it into `sourceImagesForBook`**

In `pipeline/sourceImages.ts`, add near the top of the file (after the imports):

```typescript
const CHARACTER_ROLE_WORDS = [
  'lawyer', 'butler', 'clerk', 'gentleman', 'lady', 'doctor', 'physician', 'servant', 'maid',
  'nurse', 'sister', 'mother', 'father', 'brother', 'daughter', 'son', 'wife', 'husband',
  'narrator', 'king', 'queen', 'prince', 'princess', 'soldier', 'sailor', 'captain', 'priest',
  'teacher', 'professor', 'student', 'merchant', 'banker', 'judge', 'detective', 'inspector',
  'artist', 'writer', 'poet', 'knight', 'lord', 'count', 'countess', 'duke', 'duchess',
  'governess', 'housekeeper', 'cook', 'footman', 'coachman',
];

function inferRoleFromTitle(name: string): string {
  if (/^Dr\.?\s/.test(name)) return 'doctor';
  if (/^(Mrs|Miss|Ms)\.?\s/.test(name)) return 'lady';
  if (/^Mr\.?\s/.test(name)) return 'gentleman';
  return 'person';
}

export function buildCharacterPortraitQuery(name: string, description: string): string {
  const lowerDescription = description.toLowerCase();
  // Word-boundary match, not plain substring: a substring check would let
  // "son" false-match inside "Utterson" or "personality" (both appear
  // constantly in this project's generated descriptions).
  const foundRole = CHARACTER_ROLE_WORDS.find(role => new RegExp(`\\b${role}\\b`).test(lowerDescription));
  const role = foundRole ?? inferRoleFromTitle(name);
  return `${role} portrait`;
}
```

Then update `CharacterImageInput` and the character-portrait loop inside `sourceImagesForBook`:

```typescript
export type CharacterImageInput = { id: string; name: string; description: string; portraitUrl: string | null };
```

```typescript
  for (const character of characters) {
    if (character.portraitUrl) continue;
    const query = buildCharacterPortraitQuery(character.name, character.description);
    const result = await deps.searchImage(query, { category: 'illustration,digitized_artwork' });
    if (result) await deps.updateCharacterPortrait(character.id, { portraitUrl: result.url, portraitCredit: result.credit });
  }
```

`deps.searchImage`'s type in `SourceImagesDeps` also needs updating to accept the new optional second parameter:

```typescript
export type SourceImagesDeps = {
  searchImage: (query: string, options?: { category?: string }) => Promise<{ url: string; credit: string } | null>;
  updateBookImages: (bookId: string, patch: { coverImageUrl?: string; coverImageCredit?: string; authorImageUrl?: string; authorImageCredit?: string }) => Promise<void>;
  updateCharacterPortrait: (characterId: string, patch: { portraitUrl: string; portraitCredit: string }) => Promise<void>;
};
```

- [x] **Step 5: Update `runImageSourcingForBook` to fetch each character's description**

In `pipeline/sourceImages.ts`, `runImageSourcingForBook`'s per-character snapshot query currently selects only `portrait_url`. Change it to also select `description`, and pass it through:

```typescript
  const characterInputs: CharacterImageInput[] = [];
  for (const c of characterRows ?? []) {
    const { data: snapshot } = await supabase
      .from('character_snapshots')
      .select('portrait_url, description')
      .eq('character_id', c.id)
      .limit(1)
      .maybeSingle();
    characterInputs.push({ id: c.id, name: c.name, description: snapshot?.description ?? '', portraitUrl: snapshot?.portrait_url ?? null });
  }
```

- [x] **Step 6: Update `sourceImagesForBook`'s existing tests for the new `description` field and query format**

In `tests/pipeline/sourceImages.test.ts`, update the two tests that construct `CharacterImageInput` fixtures to include a `description` field, and update their assertions to expect the new role-based query instead of the old name-based one:

```typescript
  it('sources a portrait only for characters whose portraitUrl is null, skipping the rest', async () => {
    const searchImage = vi.fn(async () => ({ url: 'https://example.com/portrait.jpg', credit: 'Some Creator (cc0)' }));
    const updateBookImages = vi.fn(async () => {});
    const updateCharacterPortrait = vi.fn(async () => {});

    const book = { id: 'book-1', title: 'Jekyll and Hyde', author: 'R. L. Stevenson', coverImageUrl: 'set', authorImageUrl: 'set' };
    const characters = [
      { id: 'char-1', name: 'Mr. Utterson', description: 'A rugged and serious lawyer with a reserved demeanor.', portraitUrl: null },
      { id: 'char-2', name: 'Dr. Jekyll', description: 'A complex man of significant means.', portraitUrl: 'https://existing.com/jekyll.jpg' },
    ];

    await sourceImagesForBook(book, characters, { searchImage, updateBookImages, updateCharacterPortrait });

    expect(searchImage).toHaveBeenCalledTimes(1);
    expect(searchImage).toHaveBeenCalledWith('lawyer portrait', { category: 'illustration,digitized_artwork' });
    expect(updateCharacterPortrait).toHaveBeenCalledWith('char-1', { portraitUrl: 'https://example.com/portrait.jpg', portraitCredit: 'Some Creator (cc0)' });
    expect(updateCharacterPortrait).not.toHaveBeenCalledWith('char-2', expect.anything());
  });

  it('does not call updateBookImages/updateCharacterPortrait when the search returns null', async () => {
    const searchImage = vi.fn(async () => null);
    const updateBookImages = vi.fn(async () => {});
    const updateCharacterPortrait = vi.fn(async () => {});

    const book = { id: 'book-1', title: 'T', author: 'A', coverImageUrl: null, authorImageUrl: null };
    const characters = [{ id: 'char-1', name: 'Someone', description: 'A mysterious figure.', portraitUrl: null }];

    await sourceImagesForBook(book, characters, { searchImage, updateBookImages, updateCharacterPortrait });

    expect(updateBookImages).not.toHaveBeenCalled();
    expect(updateCharacterPortrait).not.toHaveBeenCalled();
  });
```

The other two tests (cover/author sourcing, never-overwrite) pass `characters: []` and are unaffected by this change — leave them as-is.

- [x] **Step 7: Run all tests to verify they pass**

Run: `npx vitest run tests/pipeline/buildCharacterPortraitQuery.test.ts tests/pipeline/sourceImages.test.ts tests/pipeline/openverse.test.ts`
Expected: PASS (all tests across all three files).

- [x] **Step 8: Typecheck and run the full suite**

Run: `npx tsc --noEmit -p .`
Expected: no errors.

Run: `npx vitest run`
Expected: all tests pass.

- [x] **Step 9: Commit**

```bash
git add pipeline/lib/openverse.ts pipeline/sourceImages.ts tests/pipeline/sourceImages.test.ts tests/pipeline/buildCharacterPortraitQuery.test.ts
git commit -m "feat: source character portraits by role/archetype with sketch/illustration bias"
```

- [x] **Step 10: Re-run image sourcing live for the 3 books**

```bash
npx tsx --env-file=.env.local pipeline/sourceImages.ts c5177699-a178-4165-b158-6ae80e100781
npx tsx --env-file=.env.local pipeline/sourceImages.ts 518265b9-326c-44a6-b287-8aa4e8c46d7d
npx tsx --env-file=.env.local pipeline/sourceImages.ts cfa0a136-544f-4089-9fac-54c9d4b3b731
```

Since book/author fields are already non-null for 2 of these books, this run will only attempt to fill still-null fields — for Metamorphosis, it will also retry the cover/author search (still likely to find nothing new, that's fine), and for all 3 books it will attempt every character portrait (all still null from Task 3's run).

- [x] **Step 11: Verify the live data**

```bash
export $(grep -E "^NEXT_PUBLIC_SUPABASE_URL=|^SUPABASE_SERVICE_ROLE_KEY=" .env.local | xargs -d'\n')
curl -s "${NEXT_PUBLIC_SUPABASE_URL}/rest/v1/characters?select=name,character_snapshots(portrait_url,portrait_credit)" \
  -H "apikey: ${SUPABASE_SERVICE_ROLE_KEY}" -H "Authorization: Bearer ${SUPABASE_SERVICE_ROLE_KEY}"
```

Expected: a meaningfully higher hit rate than 0/14 (exact count depends on live Openverse results at run time, not guaranteed 14/14) — spot-check a few `portrait_url` values by opening them in a browser to confirm they look like plausible sketch/illustration-style artwork for that character's apparent role (e.g. Poole's should look like some kind of butler/servant-styled image, not obviously unrelated).

---

### Task 4: Real cover + author images on the library card and book overview page

**Files:**
- Modify: `components/reader/BookCard.tsx`
- Modify: `app/(reader)/library/page.tsx`
- Modify: `app/(reader)/books/[bookId]/page.tsx`

**Interfaces:**
- Consumes: `books.cover_image_url`, `books.author_image_url` from Task 1/3.
- Produces: `BookCard`'s prop shape gains `coverImageUrl: string | null` — no other file in this plan consumes `BookCard` directly besides the library page.

- [x] **Step 1: Add real cover image support to `BookCard`, with the existing color poster as fallback**

```typescript
// components/reader/BookCard.tsx
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';

const POSTER_PALETTE = [
  { bg: '#E1522A', fg: '#FFF7F0' }, // vermillion
  { bg: '#C99A2E', fg: '#241F17' }, // ochre
  { bg: '#1F6F6B', fg: '#F2ECE0' }, // deep teal
  { bg: '#7A3B69', fg: '#F2ECE0' }, // plum
  { bg: '#274472', fg: '#F2ECE0' }, // navy
];

function posterColorForId(id: string): { bg: string; fg: string } {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return POSTER_PALETTE[hash % POSTER_PALETTE.length];
}

export function BookCard({ id, title, author, coverImageUrl }: { id: string; title: string; author: string; coverImageUrl: string | null }) {
  const { bg, fg } = posterColorForId(id);
  return (
    <Link
      href={`/books/${id}`}
      className="relative block overflow-hidden rounded-xl p-6 transition-transform hover:-translate-y-1"
      style={coverImageUrl ? undefined : { backgroundColor: bg, color: fg }}
    >
      {coverImageUrl && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={coverImageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0 bg-black/45" />
        </>
      )}
      <div className="relative" style={coverImageUrl ? { color: '#FFF7F0' } : undefined}>
        <Badge variant="secondary" className="mb-4">
          Abridged Edition
        </Badge>
        <div className="font-serif text-2xl font-semibold leading-tight">{title}</div>
        <div className="mt-2 font-sans text-sm opacity-80">{author}</div>
      </div>
    </Link>
  );
}
```

- [x] **Step 2: Pass the new field from the library page**

```typescript
// app/(reader)/library/page.tsx
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { BookCard } from '@/components/reader/BookCard';

export default async function LibraryPage() {
  const supabase = await getSupabaseServerClient();
  const { data: books } = await supabase.from('books').select('id, title, author, cover_image_url').eq('is_published', true).order('title');

  if (!books || books.length === 0) {
    return (
      <main className="mx-auto max-w-4xl p-6">
        <h1 className="mb-2 font-serif text-3xl font-semibold">Library</h1>
        <p className="mt-8 text-center font-sans text-muted-foreground">
          No books here yet — check back soon for freshly illustrated classics.
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl p-6">
      <h1 className="mb-6 font-serif text-3xl font-semibold">Library</h1>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
        {books.map(book => (
          <BookCard key={book.id} id={book.id} title={book.title} author={book.author} coverImageUrl={book.cover_image_url} />
        ))}
      </div>
    </main>
  );
}
```

- [x] **Step 3: Show cover + author image on the book overview page**

```typescript
// app/(reader)/books/[bookId]/page.tsx
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { resolveReadChunkId } from '@/lib/resolveReadChunk';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';

export default async function BookOverviewPage({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = await params;
  const supabase = await getSupabaseServerClient();

  const { data: book } = await supabase
    .from('books')
    .select('title, author, description, cover_image_url, author_image_url')
    .eq('id', bookId)
    .single();

  if (!book) {
    notFound();
  }

  const readTarget = await resolveReadChunkId(supabase, bookId);

  return (
    <main className="mx-auto max-w-2xl p-6">
      <Link href="/library" className="mb-6 inline-block font-sans text-sm text-muted-foreground hover:text-primary">
        ← Library
      </Link>
      <div className="flex gap-6">
        {book.cover_image_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={book.cover_image_url} alt="" className="h-48 w-32 shrink-0 rounded-lg object-cover shadow-md" />
        )}
        <div>
          <Badge variant="secondary" className="mb-4 block w-fit">
            Abridged Edition
          </Badge>
          <h1 className="font-serif text-3xl font-semibold">{book.title}</h1>
          <div className="mt-1 flex items-center gap-2">
            {book.author_image_url && (
              <Avatar className="size-6">
                <AvatarImage src={book.author_image_url} alt={book.author} />
                <AvatarFallback>{book.author.slice(0, 2).toUpperCase()}</AvatarFallback>
              </Avatar>
            )}
            <p className="font-sans text-sm text-muted-foreground">{book.author}</p>
          </div>
        </div>
      </div>
      {book.description && (
        <p className="mt-6 font-serif text-base leading-relaxed whitespace-pre-line">{book.description}</p>
      )}
      <div className="mt-8 flex gap-3">
        {readTarget && (
          <Button
            nativeButton={false}
            render={
              <Link href={`/books/${bookId}/read/${readTarget.chunkId}`}>
                {readTarget.isResume ? 'Continue Reading' : 'Start Reading'}
              </Link>
            }
          />
        )}
        <Button
          variant="outline"
          nativeButton={false}
          render={<Link href={`/books/${bookId}/characters`}>Meet the Characters</Link>}
        />
      </div>
    </main>
  );
}
```

- [x] **Step 4: Typecheck**

Run: `npx tsc --noEmit -p .`
Expected: no errors.

- [x] **Step 5: Verify in browser**

Using Chrome DevTools MCP: navigate to `/library` — confirm each card shows its real cover image (dark overlay + white text) if one was found, or the original color-poster treatment if not (there should be no book currently without a cover, per Task 3's live run, but the fallback code path should still be present and correct). Navigate to each book's overview page — confirm the cover image and author avatar render, and that a missing author image degrades to just the plain author name with no broken layout.

- [x] **Step 6: Commit**

```bash
git add components/reader/BookCard.tsx app/\(reader\)/library/page.tsx app/\(reader\)/books/\[bookId\]/page.tsx
git commit -m "feat: show real book cover and author images on library card and overview page"
```

---

### Task 5: Subtle atmosphere background

**Files:**
- Create: `components/reader/AtmosphereBackground.tsx`
- Modify: `app/(reader)/books/[bookId]/page.tsx`
- Modify: `app/(reader)/books/[bookId]/(with-tabs)/layout.tsx`

**Interfaces:**
- Consumes: `books.cover_image_url` (already fetched by Task 4's overview-page query; newly fetched by this task in the with-tabs layout).
- Produces: `AtmosphereBackground({ imageUrl: string | null })` — a presentation-only component, no other task consumes it.

- [x] **Step 1: Create the component**

```typescript
// components/reader/AtmosphereBackground.tsx
export function AtmosphereBackground({ imageUrl }: { imageUrl: string | null }) {
  if (!imageUrl) return null;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 bg-cover bg-center opacity-[0.08] blur-2xl dark:opacity-[0.12]"
      style={{ backgroundImage: `url(${imageUrl})` }}
    />
  );
}
```

- [x] **Step 2: Wire it into the book overview page**

In `app/(reader)/books/[bookId]/page.tsx`, add the import:

```typescript
import { AtmosphereBackground } from '@/components/reader/AtmosphereBackground';
```

And render it as the first child inside the `<main>` element (before the "← Library" link):

```typescript
    <main className="mx-auto max-w-2xl p-6">
      <AtmosphereBackground imageUrl={book.cover_image_url} />
      <Link href="/library" className="mb-6 inline-block font-sans text-sm text-muted-foreground hover:text-primary">
```

- [x] **Step 3: Wire it into the book-scoped nav layout (covers the read + characters pages)**

In `app/(reader)/books/[bookId]/(with-tabs)/layout.tsx`, add the import and extend the existing book query to also select `cover_image_url`:

```typescript
import Link from 'next/link';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { resolveReadChunkId } from '@/lib/resolveReadChunk';
import { AtmosphereBackground } from '@/components/reader/AtmosphereBackground';

export default async function BookLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ bookId: string }>;
}) {
  const { bookId } = await params;
  const supabase = await getSupabaseServerClient();
  const readTarget = await resolveReadChunkId(supabase, bookId);
  const { data: book } = await supabase.from('books').select('title, cover_image_url').eq('id', bookId).single();

  return (
    <div>
      <AtmosphereBackground imageUrl={book?.cover_image_url ?? null} />
      <nav className="mx-auto flex max-w-2xl items-center justify-between px-6 py-3">
        <Link href={`/books/${bookId}`} className="font-sans text-sm text-muted-foreground hover:text-primary">
          ← {book?.title ?? 'Overview'}
        </Link>
        <div className="inline-flex gap-1 rounded-full bg-muted p-1">
          {readTarget ? (
            <Link
              href={`/books/${bookId}/read/${readTarget.chunkId}`}
              className="rounded-full px-4 py-1.5 font-sans text-sm hover:bg-card"
            >
              Read
            </Link>
          ) : (
            <span className="rounded-full px-4 py-1.5 font-sans text-sm text-muted-foreground">Read</span>
          )}
          <Link
            href={`/books/${bookId}/characters`}
            className="rounded-full px-4 py-1.5 font-sans text-sm hover:bg-card"
          >
            Characters
          </Link>
        </div>
      </nav>
      {children}
    </div>
  );
}
```

- [x] **Step 4: Typecheck**

Run: `npx tsc --noEmit -p .`
Expected: no errors.

- [x] **Step 5: Verify in browser, both light and dark mode**

Using Chrome DevTools MCP: navigate to a book's overview, read, and characters pages. Confirm a faint, blurred version of the cover art is visible behind the content in both light and dark mode, and that body text remains fully readable (no contrast problem) in both.

- [x] **Step 6: Commit**

```bash
git add components/reader/AtmosphereBackground.tsx app/\(reader\)/books/\[bookId\]/page.tsx "app/(reader)/books/[bookId]/(with-tabs)/layout.tsx"
git commit -m "feat: add subtle atmosphere background derived from book cover art"
```

---

### Deviation note (added before Task 6 was implemented)

Between Task 4 and Task 6, the reading view was rearchitected from per-chunk pagination (`read/[chunkId]/page.tsx`, one chunk per page) to per-chapter continuous scroll (`read/[chapter]/page.tsx`, all of a chapter's chunks on one page, with a new `components/reader/ScrollProgressBar.tsx`). `read/[chunkId]/page.tsx` no longer exists. `lib/resolveReadChunk.ts`'s `ReadTarget` now also returns `chapter: number` alongside `chunkId`.

Also confirmed before starting Task 6: `POST /api/progress` and the `reading_progress` table already exist (built in Phase 7.3) but are dead code — they require `auth.uid()`, and there is no auth UI anywhere in the app, so that route 401s for every real visitor today. Tasks 6-8 deliberately do **not** touch that path; per the "Deferred" section below, real cross-device/account-based progress via that table is out of scope until auth is built. `localStorage` is the right-sized mechanism for what "Continue Reading" needs right now.

Task 7 below is written against `read/[chapter]/page.tsx`, not the original chunk-paginated page, and progress is recorded at chapter granularity: mounting a chapter page records that chapter's *last* chunk as the reading position, not each individual chunk within it.

### Task 6: Client-side reading-progress storage

**Files:**
- Create: `lib/readingProgress.ts`
- Test: `tests/lib/readingProgress.test.ts`

**Interfaces:**
- Produces: `getProgress(bookId): ReadingProgress | null`, `setProgress(bookId, {lastChunkId, chapter, orderIndex, totalChunks}): void`, `markCompleted(bookId): void`, and the `ReadingProgress` type (`{ lastChunkId: string; chapter: number; orderIndex: number; totalChunks: number; completedAt: string | null }`) — consumed by Task 7 and Task 8. `chapter` is the resume target for `ContinueReadingButton`, since the reading route is `/read/[chapter]`, not `/read/[chunkId]`.

- [x] **Step 1: Write the failing test**

```typescript
// tests/lib/readingProgress.test.ts
import { describe, it, expect, beforeEach } from 'vitest';
import { getProgress, setProgress, markCompleted } from '../../lib/readingProgress';

function makeFakeLocalStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
    removeItem: (key: string) => { store.delete(key); },
  };
}

beforeEach(() => {
  (globalThis as any).localStorage = makeFakeLocalStorage();
});

describe('readingProgress', () => {
  it('returns null when there is no stored progress', () => {
    expect(getProgress('book-1')).toBeNull();
  });

  it('stores and retrieves progress with completedAt initially null', () => {
    setProgress('book-1', { lastChunkId: 'c5', chapter: 2, orderIndex: 4, totalChunks: 10 });
    expect(getProgress('book-1')).toEqual({ lastChunkId: 'c5', chapter: 2, orderIndex: 4, totalChunks: 10, completedAt: null });
  });

  it('keeps books separate by id', () => {
    setProgress('book-1', { lastChunkId: 'c5', chapter: 2, orderIndex: 4, totalChunks: 10 });
    setProgress('book-2', { lastChunkId: 'x1', chapter: 1, orderIndex: 0, totalChunks: 3 });
    expect(getProgress('book-1')?.lastChunkId).toBe('c5');
    expect(getProgress('book-2')?.lastChunkId).toBe('x1');
  });

  it('updating progress again after completion preserves the existing completedAt', () => {
    setProgress('book-1', { lastChunkId: 'c5', chapter: 2, orderIndex: 4, totalChunks: 10 });
    markCompleted('book-1');
    setProgress('book-1', { lastChunkId: 'c6', chapter: 2, orderIndex: 5, totalChunks: 10 });
    const progress = getProgress('book-1');
    expect(progress?.completedAt).not.toBeNull();
    expect(progress?.lastChunkId).toBe('c6');
  });

  it('markCompleted does nothing if there is no existing progress for the book', () => {
    markCompleted('never-started-book');
    expect(getProgress('never-started-book')).toBeNull();
  });
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/lib/readingProgress.test.ts`
Expected: FAIL — `lib/readingProgress.ts` does not exist yet.

- [x] **Step 3: Implement**

```typescript
// lib/readingProgress.ts
export type ReadingProgress = {
  lastChunkId: string;
  chapter: number;
  orderIndex: number;
  totalChunks: number;
  completedAt: string | null;
};

function storageKey(bookId: string): string {
  return `readgrafx:progress:${bookId}`;
}

export function getProgress(bookId: string): ReadingProgress | null {
  const raw = localStorage.getItem(storageKey(bookId));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as ReadingProgress;
  } catch {
    return null;
  }
}

export function setProgress(bookId: string, progress: { lastChunkId: string; chapter: number; orderIndex: number; totalChunks: number }): void {
  const existing = getProgress(bookId);
  const next: ReadingProgress = { ...progress, completedAt: existing?.completedAt ?? null };
  localStorage.setItem(storageKey(bookId), JSON.stringify(next));
}

export function markCompleted(bookId: string): void {
  const existing = getProgress(bookId);
  if (!existing) return;
  const next: ReadingProgress = { ...existing, completedAt: new Date().toISOString() };
  localStorage.setItem(storageKey(bookId), JSON.stringify(next));
}
```

Note the deliberate behavior in the 4th test: once a book is marked completed, later calls to `setProgress` (e.g. from re-reading it) do NOT clear `completedAt`. A finished book stays marked finished permanently — it's an achievement, not a live in-progress status.

- [x] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/lib/readingProgress.test.ts`
Expected: PASS (5 tests)

- [x] **Step 5: Commit**

```bash
git add lib/readingProgress.ts tests/lib/readingProgress.test.ts
git commit -m "feat: add localStorage-based reading progress tracking"
```

---

### Task 7: Wire progress into the reading page, overview page, and library card

**Files:**
- Create: `components/reader/ProgressTracker.tsx`
- Create: `components/reader/ContinueReadingButton.tsx`
- Create: `components/reader/BookProgressBar.tsx`
- Modify: `app/(reader)/books/[bookId]/(with-tabs)/read/[chapter]/page.tsx`
- Modify: `app/(reader)/books/[bookId]/page.tsx`
- Modify: `components/reader/BookCard.tsx`

**Interfaces:**
- Consumes: `getProgress`, `setProgress` from Task 6 (`lib/readingProgress.ts`); `chapter` from `ReadTarget` (`lib/resolveReadChunk.ts`, already returns it).
- Produces: the chapter page's "Next" link becomes conditional on whether a next chapter exists — the no-next-chapter branch links to `/books/[bookId]/complete`, a route Task 8 creates. Until Task 8 exists, that link will 404 if actually clicked on a book's last chapter — acceptable within this task (verified by Task 8, not this one).

- [x] **Step 1: Create `ProgressTracker`, a silent client component that records progress on mount**

Progress is recorded at chapter granularity: the chapter page passes its *last* chunk's id/order_index (not a per-chunk position within the chapter), since the resume target is a chapter route.

```typescript
// components/reader/ProgressTracker.tsx
'use client';

import { useEffect } from 'react';
import { setProgress } from '@/lib/readingProgress';

export function ProgressTracker({ bookId, chunkId, chapter, orderIndex, totalChunks }: { bookId: string; chunkId: string; chapter: number; orderIndex: number; totalChunks: number }) {
  useEffect(() => {
    setProgress(bookId, { lastChunkId: chunkId, chapter, orderIndex, totalChunks });
  }, [bookId, chunkId, chapter, orderIndex, totalChunks]);

  return null;
}
```

- [x] **Step 2: Wire `ProgressTracker` into the chapter page, and add the last-chapter "Finish" transition**

Builds on the chapter-scroll page from the deviation note above (already fetches `chunks`, `previousChapter`, `nextChapter`, and renders `ScrollProgressBar`). Add a total-chunks count for the progress bar, mount `ProgressTracker` with the chapter's last chunk, and change the `nextChapter`-less branch of the Next link to route to `/complete` instead of rendering nothing:

```typescript
// app/(reader)/books/[bookId]/(with-tabs)/read/[chapter]/page.tsx
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { ScrollProgressBar } from '@/components/reader/ScrollProgressBar';
import { ProgressTracker } from '@/components/reader/ProgressTracker';

export default async function ReadPage({ params }: { params: Promise<{ bookId: string; chapter: string }> }) {
  const { bookId, chapter } = await params;
  const chapterNum = Number(chapter);
  const supabase = await getSupabaseServerClient();

  const { data: book } = await supabase.from('books').select('title').eq('id', bookId).single();

  const { data: chunks } = await supabase
    .from('chunks')
    .select('id, abridged_text, order_index')
    .eq('book_id', bookId)
    .eq('chapter', chapterNum)
    .order('order_index');

  if (!chunks || chunks.length === 0) {
    notFound();
  }

  const { data: previousChapter } = await supabase
    .from('chunks')
    .select('id')
    .eq('book_id', bookId)
    .eq('chapter', chapterNum - 1)
    .limit(1)
    .maybeSingle();

  const { data: nextChapter } = await supabase
    .from('chunks')
    .select('id')
    .eq('book_id', bookId)
    .eq('chapter', chapterNum + 1)
    .limit(1)
    .maybeSingle();

  const { count: totalChunks } = await supabase
    .from('chunks')
    .select('id', { count: 'exact', head: true })
    .eq('book_id', bookId);

  const lastChunk = chunks[chunks.length - 1];

  return (
    <main className="relative">
      <ScrollProgressBar />
      <ProgressTracker bookId={bookId} chunkId={lastChunk.id} chapter={chapterNum} orderIndex={lastChunk.order_index} totalChunks={totalChunks ?? 0} />
      <article className="mx-auto max-w-[700px] px-5 py-16 md:py-24">
        <header className="mb-16 text-center">
          <span className="font-sans text-xs font-semibold tracking-widest text-secondary uppercase">
            Chapter {chapterNum}
          </span>
          {book?.title && <h1 className="mt-4 font-serif text-3xl font-bold text-foreground">{book.title}</h1>}
        </header>
        <div className="reading-body space-y-8 text-lg leading-[1.8] text-foreground">
          {chunks.map((chunk, i) => (
            <p
              key={chunk.id}
              className={
                i === 0
                  ? 'first-letter:float-left first-letter:pt-1 first-letter:pr-2 first-letter:font-serif first-letter:text-7xl first-letter:font-bold'
                  : undefined
              }
            >
              {chunk.abridged_text}
            </p>
          ))}
        </div>
        <div className="mt-24 flex items-center justify-between border-t border-border pt-12">
          {previousChapter ? (
            <Link
              href={`/books/${bookId}/read/${chapterNum - 1}`}
              className="group flex items-center gap-4 text-foreground hover:text-secondary"
            >
              <span className="flex size-14 items-center justify-center rounded-full border border-border transition-colors group-hover:bg-foreground group-hover:text-background">
                <ArrowLeft className="size-5" />
              </span>
              <span className="font-sans text-xs font-semibold tracking-widest uppercase">Previous</span>
            </Link>
          ) : (
            <span />
          )}
          {nextChapter ? (
            <Link
              href={`/books/${bookId}/read/${chapterNum + 1}`}
              className="group flex items-center gap-4 text-foreground hover:text-secondary"
            >
              <span className="font-sans text-xs font-semibold tracking-widest uppercase">Next</span>
              <span className="flex size-14 items-center justify-center rounded-full border border-border transition-colors group-hover:bg-foreground group-hover:text-background">
                <ArrowRight className="size-5" />
              </span>
            </Link>
          ) : (
            <Link
              href={`/books/${bookId}/complete`}
              className="group flex items-center gap-4 text-foreground hover:text-secondary"
            >
              <span className="font-sans text-xs font-semibold tracking-widest uppercase">Finish {book?.title ?? 'the Book'}</span>
              <span className="flex size-14 items-center justify-center rounded-full border border-border transition-colors group-hover:bg-foreground group-hover:text-background">
                <ArrowRight className="size-5" />
              </span>
            </Link>
          )}
        </div>
      </article>
    </main>
  );
}
```

- [x] **Step 3: Create `ContinueReadingButton`, replacing the static Start/Continue button on the overview page**

```typescript
// components/reader/ContinueReadingButton.tsx
'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { getProgress } from '@/lib/readingProgress';

export function ContinueReadingButton({ bookId, firstChapter }: { bookId: string; firstChapter: number }) {
  const [target, setTarget] = useState<{ chapter: number; label: string }>({ chapter: firstChapter, label: 'Start Reading' });

  useEffect(() => {
    const progress = getProgress(bookId);
    if (!progress) return;
    if (progress.completedAt) {
      setTarget({ chapter: firstChapter, label: 'Read Again' });
    } else {
      setTarget({ chapter: progress.chapter, label: 'Continue Reading' });
    }
  }, [bookId, firstChapter]);

  return (
    <Button nativeButton={false} render={<Link href={`/books/${bookId}/read/${target.chapter}`}>{target.label}</Link>} />
  );
}
```

In `app/(reader)/books/[bookId]/page.tsx`, add the import `import { ContinueReadingButton } from '@/components/reader/ContinueReadingButton';` and replace the existing `{readTarget && (<Button ...>...)}` block with:

```typescript
        {readTarget && <ContinueReadingButton bookId={bookId} firstChapter={readTarget.chapter} />}
```

`readTarget` (from `resolveReadChunkId`, unchanged) still provides the server-rendered first-chapter fallback; the client component upgrades the label/target after mount based on `localStorage`. This does not touch or remove the `reading_progress`/auth code path inside `resolveReadChunkId` — it stays exactly as it is today.

- [x] **Step 4: Create `BookProgressBar` and add it to `BookCard`**

```typescript
// components/reader/BookProgressBar.tsx
'use client';

import { useEffect, useState } from 'react';
import { getProgress } from '@/lib/readingProgress';

export function BookProgressBar({ bookId }: { bookId: string }) {
  const [percent, setPercent] = useState<number | null>(null);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    const progress = getProgress(bookId);
    if (!progress) return;
    setFinished(!!progress.completedAt);
    setPercent(progress.totalChunks > 1 ? Math.round((progress.orderIndex / (progress.totalChunks - 1)) * 100) : 0);
  }, [bookId]);

  if (percent === null) return null;

  return (
    <div className="mt-3">
      <div className="h-1 w-full overflow-hidden rounded-full bg-white/25">
        <div className="h-1 rounded-full bg-white" style={{ width: `${finished ? 100 : percent}%` }} />
      </div>
      <div className="mt-1 font-sans text-xs opacity-80">{finished ? 'Finished' : `${percent}% read`}</div>
    </div>
  );
}
```

In `components/reader/BookCard.tsx`, add the import `import { BookProgressBar } from '@/components/reader/BookProgressBar';` and render it just after the author line, still inside the existing `relative` wrapper div:

```typescript
        <div className="font-serif text-2xl font-semibold leading-tight">{title}</div>
        <div className="mt-2 font-sans text-sm opacity-80">{author}</div>
        <BookProgressBar bookId={id} />
```

- [x] **Step 5: Typecheck and run the full suite**

Run: `npx tsc --noEmit -p .`
Expected: no errors.

Run: `npx vitest run`
Expected: all tests pass.

- [x] **Step 6: Verify in browser**

Using Chrome DevTools MCP: open a book, read a chapter or two, then navigate back to `/library` — confirm the progress bar now appears under that book's title/author with the correct percentage. Navigate to that book's overview page — confirm the button now reads "Continue Reading" and links to the chapter you left off at. Confirm a book you haven't started yet shows no progress bar on its library card and "Start Reading" on its overview page.

- [x] **Step 7: Commit**

```bash
git add components/reader/ProgressTracker.tsx components/reader/ContinueReadingButton.tsx components/reader/BookProgressBar.tsx "app/(reader)/books/[bookId]/(with-tabs)/read/[chapter]/page.tsx" app/\(reader\)/books/\[bookId\]/page.tsx components/reader/BookCard.tsx
git commit -m "feat: wire localStorage reading progress into reading page, overview, and library card"
```

---

### Task 8: Book-completion moment

**Files:**
- Create: `components/reader/CompletionMarker.tsx`
- Create: `app/(reader)/books/[bookId]/complete/page.tsx`

**Interfaces:**
- Consumes: `markCompleted` from Task 6 (`lib/readingProgress.ts`); consumes the `/books/[bookId]/complete` link created by Task 7's reading-page "Finish" button.
- Produces: nothing consumed elsewhere in this plan — this is the terminal page of the reading flow.

- [x] **Step 1: Create `CompletionMarker`, a silent client component that marks the book completed on mount**

```typescript
// components/reader/CompletionMarker.tsx
'use client';

import { useEffect } from 'react';
import { markCompleted } from '@/lib/readingProgress';

export function CompletionMarker({ bookId }: { bookId: string }) {
  useEffect(() => {
    markCompleted(bookId);
  }, [bookId]);

  return null;
}
```

- [x] **Step 2: Create the completion page**

```typescript
// app/(reader)/books/[bookId]/complete/page.tsx
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { CompletionMarker } from '@/components/reader/CompletionMarker';

export default async function CompletePage({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = await params;
  const supabase = await getSupabaseServerClient();

  const { data: book } = await supabase.from('books').select('title, cover_image_url').eq('id', bookId).single();
  if (!book) {
    notFound();
  }

  const { count: totalChunks } = await supabase
    .from('chunks')
    .select('id', { count: 'exact', head: true })
    .eq('book_id', bookId);

  return (
    <main className="mx-auto max-w-xl p-6 text-center">
      <CompletionMarker bookId={bookId} />
      {book.cover_image_url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={book.cover_image_url} alt="" className="mx-auto h-48 w-32 rounded-lg object-cover shadow-md" />
      )}
      <h1 className="mt-6 font-serif text-3xl font-semibold">You finished {book.title}!</h1>
      <p className="mt-2 font-sans text-muted-foreground">You read all {totalChunks ?? 0} passages.</p>
      <Link href="/library" className="mt-8 inline-block font-sans text-sm text-primary hover:underline">
        ← Back to Library
      </Link>
    </main>
  );
}
```

Note this route sits directly under `app/(reader)/books/[bookId]/`, outside the `(with-tabs)` route group — same placement as the overview page — so it does not get the Read/Characters pill-tab nav wrapped around it, which is correct: you're done reading, not switching between reading modes.

- [x] **Step 3: Typecheck**

Run: `npx tsc --noEmit -p .`
Expected: no errors.

- [x] **Step 4: Verify in browser end-to-end**

Using Chrome DevTools MCP: pick the shortest test book (Yellow Wallpaper), click through every chapter via "Next" until reaching the last one, confirm the link now reads "Finish The Yellow Wallpaper", click it, and confirm the completion page renders with the cover image, title, and correct chunk count. Then navigate back to `/library` — confirm that book's card now shows "Finished" instead of a percentage. Navigate to its overview page — confirm the button now reads "Read Again".

- [x] **Step 5: Commit**

```bash
git add components/reader/CompletionMarker.tsx "app/(reader)/books/[bookId]/complete/page.tsx"
git commit -m "feat: add book-completion moment with cover art and reading stats"
```

---

## Deferred (not part of this plan)

- Chapter-header images (a per-chapter illustration in the reading view) — explicitly deferred per the spec; a candidate follow-up once this sourcing pipeline is proven.
- Real cross-device/account-based progress — would require building auth, out of scope.
- Any change to the dormant AI-image-generation pipeline code or the dormant `reading_progress`/auth code path.
- Visible image attribution/credit UI — explicitly decided against; mitigated by restricting sourcing to CC0/public-domain-only results.

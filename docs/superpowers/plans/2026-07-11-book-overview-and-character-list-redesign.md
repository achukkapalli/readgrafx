# Book Overview Page + Public Character List Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the book-index redirect with a real overview page (fixing broken back-button navigation), and make the character list public and ungated — always showing every character's first-appearance description, never a later one.

**Architecture:** Next.js App Router pages/layouts under `app/(reader)/books/[bookId]/`, querying Supabase directly from Server Components (no client-side fetch, no API route for characters). `lib/resolveReadChunk.ts` (already built) is extended, not replaced, since its "resume reading" purpose is still wanted — only the character list's use of `reading_progress` for spoiler-gating is being removed.

**Tech Stack:** Next.js 16 (App Router), Supabase (RLS already permits public reads of `characters`/`character_snapshots` for published books — `supabase/migrations/0002_rls_policies.sql:18-26`, no RLS change needed), Tailwind v4 + shadcn (Base UI) design tokens from the prior visual redesign, Vitest.

## Global Constraints

- `books.description` (nullable text) already exists in the schema and is already populated for The Yellow Wallpaper — this was done ahead of this plan (migration `0005_books_description.sql`, commit `4067c98`). No task in this plan creates it.
- The book overview page must be a real page, not a `redirect()` — this is specifically what fixes the reported "back button doesn't work" bug (a redirect gives the browser nothing stable to land on).
- `reading_progress` and `resolveReadChunkId` are NOT being removed — "Continue Reading" still uses them. Only the character list's *use of them for spoiler-gating* is being removed.
- The character list must show **every** character in the book, always — no auth check, no position gating of any kind.
- For any character, always use the snapshot with the **earliest** checkpoint chunk (`order_index` ascending) — never the latest. This is what keeps "show everyone, always" spoiler-safe.
- `app/api/characters/route.ts` and `tests/app/characters.test.ts` are deleted, not modified, once nothing consumes them.
- No scene-illustration UI (still deferred post-MVP, unrelated to this plan but a standing constraint on `app/(reader)/books/[bookId]/read/[chunkId]/page.tsx`, which this plan does not touch).
- shadcn `Button`'s `render` prop takes a `ReactElement` (Base UI, not Radix `asChild`); when rendering as a `<Link>`, pass `nativeButton={false}` (the `<a>` it renders isn't a native `<button>`) — this exact mistake was already found and fixed once in this codebase (commit `6508b68`), don't reintroduce it.

---

### Task 1: Extend `resolveReadChunkId` with resume tracking, rewrite the book overview page

**Files:**
- Test: `tests/lib/resolveReadChunk.test.ts`
- Modify: `lib/resolveReadChunk.ts`
- Modify: `app/(reader)/books/[bookId]/page.tsx`
- Modify: `app/(reader)/books/[bookId]/layout.tsx`

**Interfaces:**
- Consumes: `getSupabaseServerClient` (`lib/supabase/server.ts`, existing).
- Produces: `resolveReadChunkId(supabase, bookId): Promise<{ chunkId: string; isResume: boolean } | null>` — the return shape changes from `string | null`. Consumed by Task 2 (unchanged usage, already updated here) and by nothing else in this codebase.

- [x] **Step 1: Write the failing test**

```typescript
// tests/lib/resolveReadChunk.test.ts
import { describe, it, expect, vi } from 'vitest';
import { resolveReadChunkId } from '../../lib/resolveReadChunk';

function makeQueryChain(result: unknown) {
  const chain: any = {
    eq: () => chain,
    order: () => chain,
    limit: () => chain,
    maybeSingle: async () => ({ data: result }),
  };
  return chain;
}

describe('resolveReadChunkId', () => {
  it('returns isResume: true when an authenticated user has existing reading_progress', async () => {
    const supabase = {
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'user-1' } } }) },
      from: vi.fn((table: string) => ({
        select: () => makeQueryChain(table === 'reading_progress' ? { last_chunk_id: 'chunk-resume' } : null),
      })),
    } as any;

    const result = await resolveReadChunkId(supabase, 'book-1');
    expect(result).toEqual({ chunkId: 'chunk-resume', isResume: true });
  });

  it('returns isResume: false and the first chunk when there is no progress row', async () => {
    const supabase = {
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'user-1' } } }) },
      from: vi.fn((table: string) => ({
        select: () => makeQueryChain(table === 'chunks' ? { id: 'chunk-first' } : null),
      })),
    } as any;

    const result = await resolveReadChunkId(supabase, 'book-1');
    expect(result).toEqual({ chunkId: 'chunk-first', isResume: false });
  });

  it('returns isResume: false and the first chunk for an unauthenticated visitor', async () => {
    const supabase = {
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null } }) },
      from: vi.fn((table: string) => ({
        select: () => makeQueryChain(table === 'chunks' ? { id: 'chunk-first' } : null),
      })),
    } as any;

    const result = await resolveReadChunkId(supabase, 'book-1');
    expect(result).toEqual({ chunkId: 'chunk-first', isResume: false });
  });

  it('returns null when the book has no chunks at all', async () => {
    const supabase = {
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null } }) },
      from: vi.fn(() => ({ select: () => makeQueryChain(null) })),
    } as any;

    const result = await resolveReadChunkId(supabase, 'book-1');
    expect(result).toBeNull();
  });
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/lib/resolveReadChunk.test.ts`
Expected: FAIL — the current implementation returns a bare `string | null`, not `{ chunkId, isResume }`.

- [x] **Step 3: Update `resolveReadChunkId`'s return shape**

```typescript
// lib/resolveReadChunk.ts
import type { getSupabaseServerClient } from '@/lib/supabase/server';

type SupabaseServerClient = Awaited<ReturnType<typeof getSupabaseServerClient>>;

export type ReadTarget = { chunkId: string; isResume: boolean };

export async function resolveReadChunkId(supabase: SupabaseServerClient, bookId: string): Promise<ReadTarget | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (user) {
    const { data: progress } = await supabase
      .from('reading_progress')
      .select('last_chunk_id')
      .eq('user_id', user.id)
      .eq('book_id', bookId)
      .maybeSingle();
    if (progress?.last_chunk_id) {
      return { chunkId: progress.last_chunk_id, isResume: true };
    }
  }

  const { data: firstChunk } = await supabase
    .from('chunks')
    .select('id')
    .eq('book_id', bookId)
    .order('order_index')
    .limit(1)
    .maybeSingle();

  return firstChunk ? { chunkId: firstChunk.id, isResume: false } : null;
}
```

- [x] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/lib/resolveReadChunk.test.ts`
Expected: PASS (4 tests)

- [x] **Step 5: Rewrite the book overview page (was a redirect, now real content)**

```typescript
// app/(reader)/books/[bookId]/page.tsx
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { resolveReadChunkId } from '@/lib/resolveReadChunk';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export default async function BookOverviewPage({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = await params;
  const supabase = await getSupabaseServerClient();

  const { data: book } = await supabase
    .from('books')
    .select('title, author, description')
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
      <Badge variant="secondary" className="mb-4 block w-fit">
        Abridged Edition
      </Badge>
      <h1 className="font-serif text-3xl font-semibold">{book.title}</h1>
      <p className="mt-1 font-sans text-sm text-muted-foreground">{book.author}</p>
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

`whitespace-pre-line` preserves the line break in a multi-paragraph description (the Yellow Wallpaper's real description text has one) without needing `dangerouslySetInnerHTML` or a markdown renderer.

- [x] **Step 6: Update the book-scoped layout for the new return shape**

The layout already calls `resolveReadChunkId` for its "Read" tab; only the property access changes (`readChunkId` → `readTarget.chunkId`):

```typescript
// app/(reader)/books/[bookId]/layout.tsx
import Link from 'next/link';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { resolveReadChunkId } from '@/lib/resolveReadChunk';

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

  return (
    <div>
      <nav className="mx-auto max-w-2xl px-6 py-3">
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

Task 2 modifies this same file further (adds the back-to-overview link) — this step only fixes the type error from Step 3's interface change.

- [x] **Step 7: Typecheck**

Run: `npx tsc --noEmit -p .`
Expected: no errors (this is what confirms both callers were updated correctly for the new `ReadTarget` shape).

- [x] **Step 8: Verify in browser**

Using Chrome DevTools MCP, with a real published book (e.g. the Yellow Wallpaper book/chunk IDs used throughout this project's testing):
- Navigate to `/books/<bookId>` — expected: real page content (title, author, description, "← Library" link, "Start Reading"/"Continue Reading" and "Meet the Characters" buttons), NOT an immediate redirect into the reading view.
- Click "← Library" — expected: lands on `/library`.
- Click "Start Reading" (or "Continue Reading") — expected: lands on `/books/<bookId>/read/<chunkId>`.
- Use the browser's back button from there — expected: returns to `/books/<bookId>` (the overview page), not a redirect loop. This is the specific bug this task fixes — confirm it explicitly, don't just assume it from the code change.

- [x] **Step 9: Commit**

```bash
git add tests/lib/resolveReadChunk.test.ts lib/resolveReadChunk.ts "app/(reader)/books/[bookId]/page.tsx" "app/(reader)/books/[bookId]/layout.tsx"
git commit -m "feat: add real book overview page, extend resolveReadChunkId with resume tracking"
```

**Actual:** implemented as specified. Committed as `05b73c4`. Task-reviewed clean (spec ✅, approved) — reviewer specifically confirmed the `ReadTarget` shape is consumed correctly by both callers and that `render`/`nativeButton={false}` is used (not `asChild`). Full report: `.superpowers/sdd/task-1-report.md`.

---

### Task 2: Book-scoped layout back-link to the overview page

**Files:**
- Modify: `app/(reader)/books/[bookId]/layout.tsx`

**Interfaces:**
- Consumes: nothing new.
- Produces: nothing consumed elsewhere — purely additive UI on an existing file.

- [x] **Step 1: Add a book-title fetch and a back-to-overview link**

```typescript
// app/(reader)/books/[bookId]/layout.tsx
import Link from 'next/link';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { resolveReadChunkId } from '@/lib/resolveReadChunk';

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
  const { data: book } = await supabase.from('books').select('title').eq('id', bookId).single();

  return (
    <div>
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

The `book?.title ?? 'Overview'` fallback covers the case where the book row can't be read (shouldn't happen for a published book a visitor is already looking at, but avoids `undefined` rendering literally in the link text if it ever does).

- [x] **Step 2: Typecheck**

Run: `npx tsc --noEmit -p .`
Expected: no errors.

- [x] **Step 3: Verify in browser**

Using Chrome DevTools MCP: navigate to `/books/<bookId>/read/<chunkId>` and `/books/<bookId>/characters` for a real published book.
- Take a snapshot on each — expected: a "← [Book Title]" link now appears alongside the Read/Characters pill tabs, on both pages.
- Click it from either page — expected: lands on `/books/<bookId>` (the overview page).
- Check both light and dark mode, and a mobile viewport width (390×844) — expected: the back-link and pill tabs both stay legible and don't wrap awkwardly or overflow.

- [x] **Step 4: Commit**

```bash
git add "app/(reader)/books/[bookId]/layout.tsx"
git commit -m "feat: add back-to-overview link to book-scoped nav"
```

**Actual:** implemented as specified. Committed as `68ebedd`. Task-reviewed clean (spec ✅, approved). **Later found by the final whole-branch review:** this task's back-link, plus the whole nav layout it lives in, incorrectly also wrapped the Task 1 overview page (a cross-task composition bug neither this task's nor Task 1's isolated review could see — see "Final whole-branch review" below). Full report: `.superpowers/sdd/task-2-report.md`.

---

### Task 3: Character list becomes public, first-appearance-only, server-rendered

**Files:**
- Test: `tests/lib/getBookCharacters.test.ts`
- Create: `lib/getBookCharacters.ts`
- Modify: `app/(reader)/books/[bookId]/characters/page.tsx`
- Delete: `app/api/characters/route.ts`
- Delete: `tests/app/characters.test.ts`

**Interfaces:**
- Consumes: `getSupabaseServerClient` (existing), `CharacterCard` (`components/reader/CharacterCard.tsx`, existing, unchanged — same `{ name, description, portraitUrl }` props).
- Produces: `getBookCharacters(supabase, bookId): Promise<{ id: string; name: string; description: string; portraitUrl: string | null }[]>` — consumed only by the characters page in this plan.

- [x] **Step 1: Write the failing test**

```typescript
// tests/lib/getBookCharacters.test.ts
import { describe, it, expect, vi } from 'vitest';
import { getBookCharacters } from '../../lib/getBookCharacters';

function makeQueryChain(result: unknown) {
  const chain: any = {
    eq: () => chain,
    order: () => chain,
    limit: () => Promise.resolve({ data: result }),
    then: (resolve: (value: unknown) => void) => resolve({ data: result }),
  };
  return chain;
}

describe('getBookCharacters', () => {
  it('returns every character in the book, with no position/auth gating of any kind', async () => {
    const characters = [
      { id: 'char-1', name: 'Alice' },
      { id: 'char-2', name: 'Bob' },
    ];
    const supabase = {
      from: vi.fn((table: string) => {
        if (table === 'characters') return { select: () => makeQueryChain(characters) };
        return { select: () => makeQueryChain([{ description: 'a description', portrait_url: null }]) };
      }),
    } as any;

    const result = await getBookCharacters(supabase, 'book-1');

    expect(result).toHaveLength(2);
    expect(result.map(c => c.name)).toEqual(['Alice', 'Bob']);
  });

  it('uses the earliest checkpoint snapshot (first appearance), never the latest, for spoiler safety', async () => {
    const orderSpy = vi.fn();
    const supabase = {
      from: vi.fn((table: string) => {
        if (table === 'characters') {
          return { select: () => makeQueryChain([{ id: 'char-1', name: 'Alice' }]) };
        }
        const chain: any = {
          eq: () => chain,
          order: (column: string, opts: { ascending: boolean }) => {
            orderSpy(column, opts);
            return chain;
          },
          limit: () => Promise.resolve({ data: [{ description: 'earliest desc', portrait_url: 'earliest.png' }] }),
        };
        return { select: () => chain };
      }),
    } as any;

    const result = await getBookCharacters(supabase, 'book-1');

    expect(orderSpy).toHaveBeenCalledWith('chunks(order_index)', { ascending: true });
    expect(result[0].description).toBe('earliest desc');
    expect(result[0].portraitUrl).toBe('earliest.png');
  });

  it('returns an empty array when the book has no characters', async () => {
    const supabase = {
      from: vi.fn(() => ({ select: () => makeQueryChain(null) })),
    } as any;

    const result = await getBookCharacters(supabase, 'book-1');
    expect(result).toEqual([]);
  });
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/lib/getBookCharacters.test.ts`
Expected: FAIL — `lib/getBookCharacters.ts` does not exist yet.

- [x] **Step 3: Implement `getBookCharacters`**

```typescript
// lib/getBookCharacters.ts
import type { getSupabaseServerClient } from '@/lib/supabase/server';

type SupabaseServerClient = Awaited<ReturnType<typeof getSupabaseServerClient>>;

export type BookCharacter = { id: string; name: string; description: string; portraitUrl: string | null };

export async function getBookCharacters(supabase: SupabaseServerClient, bookId: string): Promise<BookCharacter[]> {
  const { data: characters } = await supabase
    .from('characters')
    .select('id, name')
    .eq('book_id', bookId);

  const result: BookCharacter[] = [];
  for (const character of characters ?? []) {
    const { data: snapshots } = await supabase
      .from('character_snapshots')
      .select('description, portrait_url, chunks!inner(order_index)')
      .eq('character_id', character.id)
      .order('chunks(order_index)', { ascending: true })
      .limit(1);
    const first = snapshots?.[0];
    result.push({
      id: character.id,
      name: character.name,
      description: first?.description ?? '',
      portraitUrl: first?.portrait_url ?? null,
    });
  }
  return result;
}
```

The `order(..., { ascending: true })` here is the one line that makes the whole page spoiler-safe with no position gating: it always picks the character's earliest-known snapshot, never a later, more-revealing one. This is the exact inverse of the old `app/api/characters/route.ts`, which used `ascending: false` (latest, correct *there* because it was combined with position-gating — here there's no gating at all, so it must be the earliest).

- [x] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/lib/getBookCharacters.test.ts`
Expected: PASS (3 tests)

- [x] **Step 5: Rewrite the characters page as a Server Component**

```typescript
// app/(reader)/books/[bookId]/characters/page.tsx
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { getBookCharacters } from '@/lib/getBookCharacters';
import { CharacterCard } from '@/components/reader/CharacterCard';

export default async function CharactersPage({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = await params;
  const supabase = await getSupabaseServerClient();
  const characters = await getBookCharacters(supabase, bookId);

  return (
    <main className="mx-auto max-w-2xl p-6">
      <h1 className="mb-6 font-serif text-2xl font-semibold">Characters</h1>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {characters.map(c => (
          <CharacterCard key={c.id} name={c.name} description={c.description} portraitUrl={c.portraitUrl} />
        ))}
      </div>
    </main>
  );
}
```

No `'use client'`, no `useState`/`useEffect`, no loading skeleton — there's no client-side fetch to wait on anymore, since the data is already in the server-rendered HTML. The heading changes from "Characters (met so far)" to "Characters" since it's no longer position-gated.

- [x] **Step 6: Delete the now-unused API route and its test**

```bash
rm app/api/characters/route.ts
rm tests/app/characters.test.ts
```

This is an intentional retirement, not incidental cleanup: `app/api/characters/route.ts` was the home of both Phase 9's original position-gating logic and the cross-book spoiler-leak fix (commit `bedd3e7`, which validated that a `reading_progress` row's chunk actually belonged to the requested book before trusting its `order_index`). That whole mechanism — position-gating via `reading_progress` — is what this task removes; the leak it guarded against can't happen once there's no position-based gate left to attack. Nothing else in the codebase calls `/api/characters` — the characters page (just rewritten in Step 5) was its only consumer.

- [x] **Step 7: Typecheck and run the full suite**

Run: `npx tsc --noEmit -p .`
Expected: no errors.

Run: `npx vitest run`
Expected: all remaining tests pass (the deleted `tests/app/characters.test.ts` no longer runs; the new `tests/lib/getBookCharacters.test.ts` and `tests/lib/resolveReadChunk.test.ts` from Task 1 do).

- [x] **Step 8: Verify in browser**

Using Chrome DevTools MCP, with a real published book that has characters (e.g. the Yellow Wallpaper book used throughout this project):
- Navigate directly to `/books/<bookId>/characters` **with no login** — expected: the full character list renders immediately (no skeleton flash, no 401, no auth check of any kind), showing every character in the book.
- `list_console_messages` — expected: no errors.
- Confirm at least one character's description reads as an early, non-spoiling introduction rather than a later, more-revealing description (for a book with only one snapshot per character, as is the current reality for every character in this project, this is automatically satisfied — but visually confirm the text reads like an introduction, not a plot summary).

- [x] **Step 9: Commit**

```bash
git add tests/lib/getBookCharacters.test.ts lib/getBookCharacters.ts "app/(reader)/books/[bookId]/characters/page.tsx"
git rm app/api/characters/route.ts tests/app/characters.test.ts
git commit -m "feat: make character list public and first-appearance-only, drop position gating"
```

**Actual:** implemented as specified. Committed as `dbf347c`. Task-reviewed clean (spec ✅, approved) — reviewer specifically confirmed the critical `ascending: true` ordering direction (earliest snapshot, not latest) via a spy-based assertion on the query, not just output-checking, and confirmed `app/api/characters/route.ts` + its test were genuinely deleted via `git rm` with no remaining consumers. Full report: `.superpowers/sdd/task-3-report.md`.

---

## Final whole-branch review

Reviewed the full range `d997cbd..dbf347c` (all three tasks together) on the most capable available model. Verdict: **"With fixes."**

**Important finding:** `app/(reader)/books/[bookId]/layout.tsx` (Task 2's back-link + pill-tab nav) wraps *every* route under `[bookId]`, including the sibling overview `page.tsx` from Task 1 — Next.js file-based routing behavior neither Task 1's nor Task 2's isolated review could see, since each only reviewed its own task's diff. In the browser this produced a self-referential "← [Book Title]" back-link and duplicate Read/Characters tabs on the overview page itself, which is supposed to be the hub those tabs lead *to*, not another page wrapped by them.

**Fix (commit `1608a82`, re-reviewed clean):** restructured via a Next.js route group — moved `layout.tsx`, `read/[chunkId]/`, and `characters/` into a new `app/(reader)/books/[bookId]/(with-tabs)/` directory. Pure renames, no content changes; URLs are unaffected since parenthesized route-group segments are stripped from the URL. The overview `page.tsx` stays directly under `app/(reader)/books/[bookId]/`, outside the group, so it's no longer wrapped by that layout. Verified via `git log --follow` that full rename history is preserved through all prior commits (a Windows-specific `git mv`-on-directory permission issue, caused by the dev server's file-watch lock, was worked around by creating destination subdirectories and moving individual leaf files instead of whole directories — git still recorded these as renames).

Also bundled into the same fix commit: the stale `/api/characters` comment in `app/api/progress/route.ts` (a Minor finding from the same review) was updated to describe the actual current validation rationale rather than referencing the now-deleted route.

**Minor findings noted but not acted on** (judged out of scope or cosmetic): docs drift in `architecture.md`/`implementationPlan.md` not yet reflecting this redesign; character display order on the characters page is nondeterministic (no explicit `ORDER BY name`).

Post-fix: `npx tsc --noEmit -p .` and `npx vitest run` both clean. All tasks complete.

---

## Deferred (not part of this plan)

- A pipeline step to auto-generate `books.description` for future books — manual entry only, per the design spec.
- Any change to `pipeline/extractCharacters.ts` or how snapshots are created — this plan only changes how existing data is read and displayed.
- Full visual QA of the character list with more than one populated book, and of a character with more than one snapshot (doesn't exist yet in this project's data) — carried to Phase 6 QA once more books are published.

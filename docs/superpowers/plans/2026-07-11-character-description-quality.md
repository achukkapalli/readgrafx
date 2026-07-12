# Character Description Quality + Main-Cast Extraction Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rewrite `pipeline/extractCharacters.ts` so character extraction only surfaces the main cast (dropping side characters and fixing a duplicate-row bug and a narrator-mis-extraction bug), and so descriptions read as personality-forward hooks instead of a dry physical-attribute checklist — then regenerate the 3 already-processed test books with the fixed pipeline.

**Architecture:** Two-pass extraction. A new cast pass (one LLM call, full book text) returns just the main-cast roster. The existing per-chunk description pass is modified to only report roster names, gains a new personality-first prompt, and gains an in-process `Set` guard so a roster name is written to the DB at most once — this is what makes the previously-observed Poole duplicate structurally impossible now.

**Tech Stack:** Groq (`meta-llama/llama-4-scout-17b-16e-instruct`, unchanged), `createJsonChatCompletion` retry helper (unchanged, `pipeline/lib/groqRetry.ts`), Vitest with `groq-sdk` mocked (existing pattern in `tests/pipeline/extractCharacters.test.ts`).

## Global Constraints

- Model stays `meta-llama/llama-4-scout-17b-16e-instruct` — do not change model.
- Cast pass is exactly one extra LLM call per book (not per chunk), input = the full abridged book text (all chunks joined with `\n\n`, sorted by `orderIndex`).
- Roster is `string[]` of canonical names. An unnamed first-person narrator who is a main character must be represented as the exact string `"The Narrator"`.
- A roster name is written to `characters`/`character_snapshots` at most once, at the first chunk where it's matched — enforced by an in-process `Set<string>` in `extractCharactersForBook`, not left to the LLM's own recall.
- Descriptions: 2-3 sentences, personality/role/motivation-first. Only mention appearance if the text gives something vivid or distinctive. Never write "not mentioned" or invent unstated physical traits — ground everything in what the character does or their relationships to others.
- Still spoiler-safe: the description pass only ever sees `textSoFar` + the current chunk — never text from later in the book. As of Task 2b, `textSoFar` is a bounded rolling window (last 20 chunks), not the full accumulated history; this is still strictly a subset of "text seen so far," so spoiler-safety is unaffected.
- **`textSoFar` is a rolling window of the last 20 processed chunks, not the full cumulative book-so-far** (added by Task 2b, after Task 2's real-world backfill run discovered the original unbounded design hits Groq's 500,000 tokens/day cap on a 131-chunk book). Dedup does not depend on this window — it's enforced by the `captured` `Set` in code — so bounding the window does not reintroduce the duplicate-character bug.
- No schema changes (`characters`/`character_snapshots` tables untouched).
- No changes to `app/(reader)/books/[bookId]/characters/page.tsx` or `lib/getBookCharacters.ts` — this plan only changes what gets written, not how it's read/displayed.
- `pipeline/backfillCharacters.ts` gets no dedicated test file — orchestration scripts in this codebase (e.g. `pipeline/run.ts`) are not unit-tested; their constituent functions are. Consistent with existing precedent, not an oversight.
- The 3 books to backfill, by id (already in the DB from prior sessions):
  - Yellow Wallpaper: `c5177699-a178-4165-b158-6ae80e100781`
  - Metamorphosis: `518265b9-326c-44a6-b287-8aa4e8c46d7d`
  - Jekyll & Hyde: `cfa0a136-544f-4089-9fac-54c9d4b3b731`

---

### Task 1: Two-pass extraction — cast pass, roster-gated dedup, personality-first descriptions

**Files:**
- Create: `pipeline/prompts/extractCast.ts`
- Modify: `pipeline/prompts/extractCharacters.ts`
- Modify: `pipeline/extractCharacters.ts`
- Test: `tests/pipeline/extractCharacters.test.ts` (full rewrite)

**Interfaces:**
- Produces: `buildCastListPrompt(fullBookText: string): string` (new, in `pipeline/prompts/extractCast.ts`) — not consumed outside this task, called internally by `extractCharactersForBook`.
- Produces: `buildCharacterExtractionPrompt(textSoFar: string, currentChunkText: string, roster: string[]): string` — signature gains the `roster` parameter (previously 2-arg).
- Produces/keeps unchanged: `extractCharactersForBook(bookId: string, chunksInOrder: {id, orderIndex, text}[], deps: {insertCharacter}): Promise<void>` — same exported signature, consumed by Task 2's backfill script and by `pipeline/run.ts` (already wired, untouched).
- Produces/keeps unchanged: `insertCharacterAndSnapshot(row: {bookId, name, description, firstAppearanceChunkId}): Promise<{id: string}>` — untouched, consumed by Task 2.

- [ ] **Step 1: Write the failing test (full rewrite of the test file)**

```typescript
// tests/pipeline/extractCharacters.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { createMock } = vi.hoisted(() => ({ createMock: vi.fn() }));

vi.mock('groq-sdk', () => {
  class MockGroq {
    chat = {
      completions: {
        create: createMock,
      },
    };
  }
  return { __esModule: true, default: MockGroq };
});

import { extractCharactersForBook } from '../../pipeline/extractCharacters';

beforeEach(() => {
  createMock.mockReset();
});

describe('extractCharactersForBook', () => {
  it('runs a cast pass over the full book before the per-chunk description pass', async () => {
    createMock
      .mockResolvedValueOnce({ choices: [{ message: { content: '["Dr. Jekyll"]' } }] }) // cast pass
      .mockResolvedValueOnce({ choices: [{ message: { content: '[{"name": "Dr. Jekyll", "description": "A physician hiding something from his oldest friends."}]' } }] })
      .mockResolvedValueOnce({ choices: [{ message: { content: '[]' } }] });

    const chunks = [
      { id: 'c1', orderIndex: 0, text: 'Dr. Jekyll walked into the room.' },
      { id: 'c2', orderIndex: 1, text: 'He sat down at his desk.' },
    ];
    const inserted: any[] = [];
    const mockInsertCharacter = vi.fn(async (row) => { inserted.push(row); return { id: `char-${inserted.length}` }; });

    await extractCharactersForBook('book-1', chunks, { insertCharacter: mockInsertCharacter });

    expect(createMock).toHaveBeenCalledTimes(3);

    const castPassPrompt = createMock.mock.calls[0][0].messages[0].content;
    expect(castPassPrompt).toContain('Dr. Jekyll walked into the room.\n\nHe sat down at his desk.');

    const firstChunkPrompt = createMock.mock.calls[1][0].messages[0].content;
    expect(firstChunkPrompt).toContain('["Dr. Jekyll"]');
    expect(firstChunkPrompt).toContain('Text seen so far:\n"""\n\n"""'); // empty on first chunk

    const secondChunkPrompt = createMock.mock.calls[2][0].messages[0].content;
    expect(secondChunkPrompt).toContain('Text seen so far:\n"""\nDr. Jekyll walked into the room.\n"""');

    expect(inserted).toHaveLength(1);
    expect(inserted[0].name).toBe('Dr. Jekyll');
    expect(inserted[0].firstAppearanceChunkId).toBe('c1');
  });

  it('processes chunks in order_index order even if the input array is out of order', async () => {
    createMock
      .mockResolvedValueOnce({ choices: [{ message: { content: '[]' } }] }) // cast pass
      .mockResolvedValueOnce({ choices: [{ message: { content: '[]' } }] })
      .mockResolvedValueOnce({ choices: [{ message: { content: '[]' } }] });

    const chunks = [
      { id: 'c2', orderIndex: 1, text: 'Second.' },
      { id: 'c1', orderIndex: 0, text: 'First.' },
    ];
    const mockInsertCharacter = vi.fn(async () => ({ id: 'char-1' }));

    await extractCharactersForBook('book-1', chunks, { insertCharacter: mockInsertCharacter });

    const firstChunkPrompt = createMock.mock.calls[1][0].messages[0].content;
    expect(firstChunkPrompt).toContain('New passage just read:\n"""\nFirst.\n"""');
    const secondChunkPrompt = createMock.mock.calls[2][0].messages[0].content;
    expect(secondChunkPrompt).toContain('New passage just read:\n"""\nSecond.\n"""');
  });

  it('never inserts the same character twice even if the LLM reports it again in a later chunk', async () => {
    createMock
      .mockResolvedValueOnce({ choices: [{ message: { content: '["Hyde"]' } }] }) // cast pass
      .mockResolvedValueOnce({ choices: [{ message: { content: '[{"name": "Hyde", "description": "Something instinctively repellent about him."}]' } }] })
      .mockResolvedValueOnce({ choices: [{ message: { content: '[{"name": "Hyde", "description": "A different description the model incorrectly repeats."}]' } }] });

    const chunks = [
      { id: 'c1', orderIndex: 0, text: 'Hyde appeared.' },
      { id: 'c2', orderIndex: 1, text: 'Hyde appeared again.' },
    ];
    const inserted: any[] = [];
    const mockInsertCharacter = vi.fn(async (row) => { inserted.push(row); return { id: `char-${inserted.length}` }; });

    await extractCharactersForBook('book-1', chunks, { insertCharacter: mockInsertCharacter });

    expect(inserted).toHaveLength(1);
    expect(inserted[0].firstAppearanceChunkId).toBe('c1');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/pipeline/extractCharacters.test.ts`
Expected: FAIL — the current `extractCharactersForBook` makes only 2 Groq calls (no cast pass), so `createMock` call-count and call-index assertions fail; `buildCharacterExtractionPrompt` doesn't accept a `roster` argument yet.

- [ ] **Step 3: Create the cast-pass prompt**

```typescript
// pipeline/prompts/extractCast.ts
export function buildCastListPrompt(fullBookText: string): string {
  return `You have read the entire book below.

Full text:
"""
${fullBookText}
"""

List only the MAIN characters -- protagonists, antagonists, and other characters central and recurring throughout the story. Do not include minor or one-scene characters.

If a main character is a first-person narrator who is never given a proper name anywhere in the text, use the exact string "The Narrator" for them instead of inventing a name.

Respond with ONLY a JSON array of strings -- no explanation, no reasoning, no preamble, not even one sentence of commentary before or after it. If there is no clear main cast, your entire response must be exactly: []

Format: [string, ...]`;
}
```

- [ ] **Step 4: Update the description-pass prompt**

```typescript
// pipeline/prompts/extractCharacters.ts
export function buildCharacterExtractionPrompt(textSoFar: string, currentChunkText: string, roster: string[]): string {
  return `You are reading a novel sequentially and have only seen the text below so far (nothing after it exists yet for this task).

Text seen so far:
"""
${textSoFar}
"""

New passage just read:
"""
${currentChunkText}
"""

The main cast of this book is: ${JSON.stringify(roster)}

List every name from that main-cast list who appears for the FIRST TIME in the new passage (not mentioned in the text seen so far). Ignore any other named character not on that list. For each, write a 2-3 sentence description that would make a reader curious about this character -- their personality, role, and what drives them. Only mention appearance if the text gives something vivid or distinctive. Ground everything in what the character does or their relationships to others -- never write "not mentioned" or invent unstated physical traits.

Respond with ONLY a JSON array -- no explanation, no reasoning, no preamble, not even one sentence of commentary before or after it. If no main-cast character from the list appears for the first time in the new passage, your entire response must be exactly: []

Format: [{"name": string, "description": string}]`;
}
```

- [ ] **Step 5: Wire the cast pass and dedup guard into `extractCharactersForBook`**

Replace the top of `pipeline/extractCharacters.ts` (everything above `insertCharacterAndSnapshot`, which stays untouched) with:

```typescript
// pipeline/extractCharacters.ts
import Groq from 'groq-sdk';
import { createClient } from '@supabase/supabase-js';
import { buildCastListPrompt } from './prompts/extractCast';
import { buildCharacterExtractionPrompt } from './prompts/extractCharacters';
import { createJsonChatCompletion } from './lib/groqRetry';

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

type ChunkInput = { id: string; orderIndex: number; text: string };
type InsertCharacterFn = (row: { bookId: string; name: string; description: string; firstAppearanceChunkId: string }) => Promise<{ id: string }>;

export async function extractCharactersForBook(
  bookId: string,
  chunksInOrder: ChunkInput[],
  deps: { insertCharacter: InsertCharacterFn }
) {
  const sorted = [...chunksInOrder].sort((a, b) => a.orderIndex - b.orderIndex);
  const fullBookText = sorted.map(c => c.text).join('\n\n');

  const roster = await createJsonChatCompletion<string[]>(groq, {
    model: 'meta-llama/llama-4-scout-17b-16e-instruct',
    max_tokens: 512,
    messages: [{ role: 'user', content: buildCastListPrompt(fullBookText) }],
  });

  const captured = new Set<string>();
  let textSoFar = '';

  for (const chunk of sorted) {
    const prompt = buildCharacterExtractionPrompt(textSoFar, chunk.text, roster);
    const newCharacters = await createJsonChatCompletion<{ name: string; description: string }[]>(groq, {
      model: 'meta-llama/llama-4-scout-17b-16e-instruct',
      max_tokens: 1024,
      messages: [{ role: 'user', content: prompt }],
    });
    for (const c of newCharacters) {
      if (captured.has(c.name)) continue;
      captured.add(c.name);
      await deps.insertCharacter({ bookId, name: c.name, description: c.description, firstAppearanceChunkId: chunk.id });
    }
    textSoFar += (textSoFar ? '\n\n' : '') + chunk.text;
  }
}
```

`insertCharacterAndSnapshot` below this point in the file is unchanged — do not modify it.

- [ ] **Step 6: Run tests to verify they pass**

Run: `npx vitest run tests/pipeline/extractCharacters.test.ts`
Expected: PASS (3 tests)

- [ ] **Step 7: Typecheck and run the full suite**

Run: `npx tsc --noEmit -p .`
Expected: no errors.

Run: `npx vitest run`
Expected: all tests pass.

- [ ] **Step 8: Commit**

```bash
git add pipeline/prompts/extractCast.ts pipeline/prompts/extractCharacters.ts pipeline/extractCharacters.ts tests/pipeline/extractCharacters.test.ts
git commit -m "feat: two-pass character extraction with main-cast roster and personality-first descriptions"
```

---

### Task 2: Backfill script + regenerate the 3 existing test books

**Files:**
- Create: `pipeline/backfillCharacters.ts`

**Interfaces:**
- Consumes: `extractCharactersForBook` and `insertCharacterAndSnapshot` from Task 1 (`pipeline/extractCharacters.ts`), unchanged exported signatures.
- Produces: `backfillCharactersForBook(bookId: string): Promise<void>` — not consumed elsewhere in this plan; invoked directly via CLI (`npx tsx --env-file=.env.local pipeline/backfillCharacters.ts <bookId>` — the `--env-file` flag is required, `tsx` does not auto-load `.env.local` the way Next.js does, per `docs/implementationPlan.md:411`), same pattern as `pipeline/run.ts`.

- [ ] **Step 1: Create the backfill script**

```typescript
// pipeline/backfillCharacters.ts
import { createClient } from '@supabase/supabase-js';
import { extractCharactersForBook, insertCharacterAndSnapshot } from './extractCharacters';

export async function backfillCharactersForBook(bookId: string) {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

  const { error: deleteErr } = await supabase.from('characters').delete().eq('book_id', bookId);
  if (deleteErr) throw deleteErr;

  const { data: chunks, error: chunksErr } = await supabase
    .from('chunks')
    .select('id, order_index, abridged_text')
    .eq('book_id', bookId)
    .order('order_index');
  if (chunksErr) throw chunksErr;
  if (!chunks || chunks.length === 0) throw new Error(`No chunks found for book ${bookId}`);

  const chunkInputs = chunks.map(c => ({ id: c.id, orderIndex: c.order_index, text: c.abridged_text }));
  await extractCharactersForBook(bookId, chunkInputs, { insertCharacter: insertCharacterAndSnapshot });
}

if (require.main === module) {
  const bookId = process.argv[2];
  if (!bookId) throw new Error('Usage: npx tsx pipeline/backfillCharacters.ts <bookId>');
  backfillCharactersForBook(bookId)
    .then(() => console.log(`Backfill complete for book ${bookId}`))
    .catch(err => {
      console.error(err);
      process.exit(1);
    });
}
```

No test file for this script — see Global Constraints: it's a thin orchestration wrapper (delete + fetch chunks + call the already-tested `extractCharactersForBook`), matching the existing precedent set by `pipeline/run.ts`'s `runPipelineForBook`, which also has no dedicated test.

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit -p .`
Expected: no errors.

- [ ] **Step 3: Commit the script**

```bash
git add pipeline/backfillCharacters.ts
git commit -m "feat: add backfillCharactersForBook script to regenerate a book's characters"
```

- [ ] **Step 4: Run the backfill against the 3 real books**

This performs a real, irreversible delete-and-regenerate against the live Supabase project and makes real Groq API calls. Run one at a time and check each completes before starting the next:

```bash
npx tsx --env-file=.env.local pipeline/backfillCharacters.ts c5177699-a178-4165-b158-6ae80e100781
npx tsx --env-file=.env.local pipeline/backfillCharacters.ts 518265b9-326c-44a6-b287-8aa4e8c46d7d
npx tsx --env-file=.env.local pipeline/backfillCharacters.ts cfa0a136-544f-4089-9fac-54c9d4b3b731
```

Expected: each prints `Backfill complete for book <id>` with no error.

- [ ] **Step 5: Verify in browser**

Using Chrome DevTools MCP, navigate to `/books/c5177699-a178-4165-b158-6ae80e100781/characters` (Yellow Wallpaper, already `is_published = true` for testing) and confirm:
- No character named literally "I" — the narrator (if surfaced) appears as "The Narrator".
- Descriptions read as personality-forward hooks, not physical-attribute lists, and contain no "not mentioned" boilerplate.

Then spot-check Jekyll & Hyde's `characters` rows (book id `cfa0a136-544f-4089-9fac-54c9d4b3b731`) directly via the Supabase REST API:

```bash
export $(grep -E "^NEXT_PUBLIC_SUPABASE_URL=|^SUPABASE_SERVICE_ROLE_KEY=" .env.local | xargs -d'\n')
curl -s "${NEXT_PUBLIC_SUPABASE_URL}/rest/v1/characters?select=name&book_id=eq.cfa0a136-544f-4089-9fac-54c9d4b3b731" \
  -H "apikey: ${SUPABASE_SERVICE_ROLE_KEY}" -H "Authorization: Bearer ${SUPABASE_SERVICE_ROLE_KEY}"
```

Expected: exactly one "Poole" entry (no duplicate), and "Dr. Jekyll" now present in the list.

**Actual:** Yellow Wallpaper and Metamorphosis backfilled successfully. Jekyll & Hyde's backfill failed twice — Groq's `meta-llama/llama-4-scout-17b-16e-instruct` model caps at 500,000 tokens/day on this org's tier, and this book's 131 chunks, run through the unbounded `textSoFar` accumulation, cost an estimated ~550,000+ tokens for one complete pass (more than the entire daily cap by itself). Root cause: `extractCharactersForBook`'s per-chunk loop resends the entire cumulative book-so-far text on every call (O(n²) growth) — a pre-existing design, already flagged as a "Known unaddressed risk" in `docs/implementationPlan.md:446` before this plan. Jekyll & Hyde's `characters` table is now empty (the delete-then-regenerate script has no atomic-swap safety net, and both failed attempts left it in a deleted-not-yet-regenerated state). See Task 2b below for the fix and retry. Committed as `d3638e0`.

---

### Task 2b: Bound per-chunk context to a rolling window, then retry Jekyll & Hyde

**Why:** Task 2's real backfill run against Jekyll & Hyde (131 chunks) hit Groq's 500,000 tokens/day cap mid-run, because `extractCharactersForBook`'s per-chunk loop resent the *entire* accumulated `textSoFar` on every call — an O(n²) growth pattern that costs an estimated ~550,000+ tokens for one full pass over this book, more than the entire daily budget by itself. The fix: bound `textSoFar` to a rolling window of the last 20 processed chunks instead of the full history. This is safe now in a way it wouldn't have been before Task 1: dedup no longer depends on the LLM remembering "I already mentioned this person" — Task 1's `captured` `Set` already enforces that in code — so the LLM only needs enough *recent* context to write a good description, not the entire book-so-far.

Estimated new cost for Jekyll & Hyde: ~131 chunks × (window of ≤20 chunks × ~61 tokens/chunk ≈ 1,220 tokens + current chunk + ~150 tokens of prompt boilerplate) ≈ ~187,000 tokens for the description pass, plus ~8,100 tokens for the (unchanged) cast pass — comfortably under the 500,000 daily cap on its own.

**Files:**
- Modify: `pipeline/extractCharacters.ts`
- Test: `tests/pipeline/extractCharacters.test.ts` (append one new test)

**Interfaces:**
- Consumes: `extractCharactersForBook`'s existing signature (unchanged) from Task 1.
- Produces: no interface change — same exported signature, only the internal context-accumulation strategy changes.

- [ ] **Step 1: Write the failing test**

Append this test to the existing `describe('extractCharactersForBook', ...)` block in `tests/pipeline/extractCharacters.test.ts` (after the three tests already there):

```typescript
  it('bounds the per-chunk context to the last 20 chunks instead of the full accumulated book', async () => {
    createMock.mockResolvedValue({ choices: [{ message: { content: '[]' } }] }); // cast pass + all 25 chunk calls

    const chunks = Array.from({ length: 25 }, (_, i) => ({
      id: `c${i + 1}`,
      orderIndex: i,
      text: `Chunk-${i + 1}-marker.`,
    }));
    const mockInsertCharacter = vi.fn(async () => ({ id: 'char-1' }));

    await extractCharactersForBook('book-1', chunks, { insertCharacter: mockInsertCharacter });

    // 26 total calls: 1 cast pass + 25 chunks. The last call (chunk 25's prompt) is index 25.
    const lastChunkPrompt = createMock.mock.calls[25][0].messages[0].content;
    expect(lastChunkPrompt).not.toContain('Chunk-1-marker.'); // outside the 20-chunk window, dropped
    expect(lastChunkPrompt).not.toContain('Chunk-4-marker.'); // also outside the window
    expect(lastChunkPrompt).toContain('Chunk-5-marker.'); // oldest chunk still inside the window
    expect(lastChunkPrompt).toContain('Chunk-24-marker.'); // most recent chunk before this one
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/pipeline/extractCharacters.test.ts`
Expected: FAIL — the current implementation accumulates the full `textSoFar` unbounded, so `Chunk-1-marker.` would still be present in chunk 25's prompt.

- [ ] **Step 3: Implement the rolling window**

Replace the body of `extractCharactersForBook` in `pipeline/extractCharacters.ts` (everything from `const captured = new Set<string>();` through the end of the function) with:

```typescript
  const captured = new Set<string>();
  const CONTEXT_WINDOW_CHUNKS = 20;
  const recentChunks: string[] = [];

  for (const chunk of sorted) {
    const textSoFar = recentChunks.join('\n\n');
    const prompt = buildCharacterExtractionPrompt(textSoFar, chunk.text, roster);
    const newCharacters = await createJsonChatCompletion<{ name: string; description: string }[]>(groq, {
      model: 'meta-llama/llama-4-scout-17b-16e-instruct',
      max_tokens: 1024,
      messages: [{ role: 'user', content: prompt }],
    });
    for (const c of newCharacters) {
      if (captured.has(c.name)) continue;
      captured.add(c.name);
      await deps.insertCharacter({ bookId, name: c.name, description: c.description, firstAppearanceChunkId: chunk.id });
    }
    recentChunks.push(chunk.text);
    if (recentChunks.length > CONTEXT_WINDOW_CHUNKS) recentChunks.shift();
  }
```

Everything above this (building `fullBookText`, the cast-pass call) is unchanged from Task 1.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/pipeline/extractCharacters.test.ts`
Expected: PASS (4 tests — the 3 from Task 1 plus this new one; the 3 existing tests use only 2 chunks, well under the 20-chunk window, so they're unaffected by this change).

- [ ] **Step 5: Typecheck and run the full suite**

Run: `npx tsc --noEmit -p .`
Expected: no errors.

Run: `npx vitest run`
Expected: all tests pass.

- [ ] **Step 6: Commit**

```bash
git add pipeline/extractCharacters.ts tests/pipeline/extractCharacters.test.ts
git commit -m "fix: bound character-extraction context to a rolling window to avoid O(n^2) token growth"
```

- [ ] **Step 7: Retry the Jekyll & Hyde backfill**

```bash
npx tsx --env-file=.env.local pipeline/backfillCharacters.ts cfa0a136-544f-4089-9fac-54c9d4b3b731
```

Expected: prints `Backfill complete for book cfa0a136-544f-4089-9fac-54c9d4b3b731` with no error.

- [ ] **Step 8: Verify Jekyll & Hyde via curl and browser**

```bash
export $(grep -E "^NEXT_PUBLIC_SUPABASE_URL=|^SUPABASE_SERVICE_ROLE_KEY=" .env.local | xargs -d'\n')
curl -s "${NEXT_PUBLIC_SUPABASE_URL}/rest/v1/characters?select=name&book_id=eq.cfa0a136-544f-4089-9fac-54c9d4b3b731" \
  -H "apikey: ${SUPABASE_SERVICE_ROLE_KEY}" -H "Authorization: Bearer ${SUPABASE_SERVICE_ROLE_KEY}"
```

Expected: a non-empty main cast including "Dr. Jekyll", exactly one "Poole" entry (no duplicate).

If Chrome DevTools MCP tools are available and a dev server is running, also navigate to `/books/cfa0a136-544f-4089-9fac-54c9d4b3b731/characters` and visually confirm descriptions read as personality-forward hooks, not physical-attribute lists. Jekyll & Hyde is not currently `is_published`, so this may 404/redirect depending on routing — the curl check above is the load-bearing verification; treat the browser check as a bonus, not a blocker.

**Actual:** Task 2b's code (rolling window) was implemented and committed cleanly. The live retry stalled once mid-run (a session interruption, not a code bug) and was resumed; it then completed successfully. Direct Supabase verification: Jekyll & Hyde now has 7 characters, exactly one "Poole" (no duplicate), "Dr. Jekyll" present. **New finding during manual user testing (not part of Task 2b's original scope):** 2 of those 7 characters (Dr. Lanyon, Poole) have an empty-string `description`. Both are attributed to the same chunk (`order_index: 7`), whose actual text ("The will was holograph...") does not mention either name — indicating the LLM occasionally reports a roster name as newly-appearing with no real textual basis and emits an empty description rather than correctly waiting for a later chunk. This is a gap in Task 1's original per-chunk insert logic (nothing rejects an empty description before writing it), not something Task 2b's rolling-window change caused. See Task 2c below.

---

### Task 2c: Reject empty-description entries, then re-run Jekyll & Hyde once more

**Why:** Manual testing found Dr. Lanyon and Poole (Jekyll & Hyde) both stored with an empty-string `description`, both attributed to a chunk that doesn't mention either name. The LLM occasionally returns a roster name as "newly appearing" with no textual basis and an empty description instead of correctly skipping it. Nothing in `extractCharactersForBook` currently rejects this before writing it to the DB. Fix: skip any character entry whose `description` is empty or whitespace-only — critically, do **not** add it to the `captured` `Set` when skipping, so the same roster name can still be correctly matched (with a real description) on a later chunk where it's actually mentioned.

**Files:**
- Modify: `pipeline/extractCharacters.ts`
- Test: `tests/pipeline/extractCharacters.test.ts` (append one new test)

**Interfaces:**
- Consumes: `extractCharactersForBook`'s existing signature (unchanged) from Task 1/2b.
- Produces: no interface change.

- [ ] **Step 1: Write the failing test**

Append this test to the existing `describe('extractCharactersForBook', ...)` block:

```typescript
  it('does not insert a character with an empty description, and retries it on a later chunk', async () => {
    createMock
      .mockResolvedValueOnce({ choices: [{ message: { content: '["Poole"]' } }] }) // cast pass
      .mockResolvedValueOnce({ choices: [{ message: { content: '[{"name": "Poole", "description": ""}]' } }] }) // chunk 1: empty description, no real textual basis
      .mockResolvedValueOnce({ choices: [{ message: { content: '[{"name": "Poole", "description": "The butler whose quiet loyalty to Dr. Jekyll is about to be tested."}]' } }] }); // chunk 2: real description

    const chunks = [
      { id: 'c1', orderIndex: 0, text: 'Something unrelated happens.' },
      { id: 'c2', orderIndex: 1, text: 'Poole opens the door.' },
    ];
    const inserted: any[] = [];
    const mockInsertCharacter = vi.fn(async (row) => { inserted.push(row); return { id: `char-${inserted.length}` }; });

    await extractCharactersForBook('book-1', chunks, { insertCharacter: mockInsertCharacter });

    expect(inserted).toHaveLength(1);
    expect(inserted[0].firstAppearanceChunkId).toBe('c2');
    expect(inserted[0].description).toBe('The butler whose quiet loyalty to Dr. Jekyll is about to be tested.');
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/pipeline/extractCharacters.test.ts`
Expected: FAIL — the current code inserts "Poole" on chunk 1 with the empty description (and marks it captured, so chunk 2's real description is never written), so `inserted[0].firstAppearanceChunkId` would be `'c1'` with an empty description, not `'c2'` with the real one.

- [ ] **Step 3: Add the empty-description guard**

In `pipeline/extractCharacters.ts`, inside the per-chunk loop, change:

```typescript
    for (const c of newCharacters) {
      if (captured.has(c.name)) continue;
      captured.add(c.name);
      await deps.insertCharacter({ bookId, name: c.name, description: c.description, firstAppearanceChunkId: chunk.id });
    }
```

to:

```typescript
    for (const c of newCharacters) {
      if (captured.has(c.name)) continue;
      if (!c.description || !c.description.trim()) continue;
      captured.add(c.name);
      await deps.insertCharacter({ bookId, name: c.name, description: c.description, firstAppearanceChunkId: chunk.id });
    }
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/pipeline/extractCharacters.test.ts`
Expected: PASS (5 tests — the 4 from Task 1/2b plus this new one).

- [ ] **Step 5: Typecheck and run the full suite**

Run: `npx tsc --noEmit -p .`
Expected: no errors.

Run: `npx vitest run`
Expected: all tests pass.

- [ ] **Step 6: Commit**

```bash
git add pipeline/extractCharacters.ts tests/pipeline/extractCharacters.test.ts
git commit -m "fix: skip character entries with an empty description instead of writing them"
```

- [ ] **Step 7: Re-run the Jekyll & Hyde backfill once more**

```bash
npx tsx --env-file=.env.local pipeline/backfillCharacters.ts cfa0a136-544f-4089-9fac-54c9d4b3b731
```

Expected: prints `Backfill complete for book cfa0a136-544f-4089-9fac-54c9d4b3b731` with no error. This is a real, live, already-authorized Groq + Supabase call — run it in the background (not as a blocking foreground call) since a full pass can take several minutes, and poll for completion rather than blocking synchronously.

- [ ] **Step 8: Verify no empty descriptions remain**

```bash
export $(grep -E "^NEXT_PUBLIC_SUPABASE_URL=|^SUPABASE_SERVICE_ROLE_KEY=" .env.local | xargs -d'\n')
curl -s "${NEXT_PUBLIC_SUPABASE_URL}/rest/v1/character_snapshots?select=character_id,description&description=eq." \
  -H "apikey: ${SUPABASE_SERVICE_ROLE_KEY}" -H "Authorization: Bearer ${SUPABASE_SERVICE_ROLE_KEY}"
```

Expected: `[]` (empty array — no snapshot anywhere in the database has an empty description). Also re-run the Jekyll & Hyde character-list spot check:

```bash
curl -s "${NEXT_PUBLIC_SUPABASE_URL}/rest/v1/characters?select=name&book_id=eq.cfa0a136-544f-4089-9fac-54c9d4b3b731" \
  -H "apikey: ${SUPABASE_SERVICE_ROLE_KEY}" -H "Authorization: Bearer ${SUPABASE_SERVICE_ROLE_KEY}"
```

Expected: exactly one "Poole" entry, "Dr. Jekyll" present, and now "Dr. Lanyon" (and any other previously-empty entry) has a real, non-empty personality-forward description.

---

### Task 3: Document the pipeline change in `docs/implementationPlan.md`

**Files:**
- Modify: `docs/implementationPlan.md`

**Interfaces:** None — documentation only.

- [ ] **Step 1: Add a deviation note after Task 4.3**

In `docs/implementationPlan.md`, find this text (end of Task 4.3, "Sequential character extraction"):

```
- [x] **Step 7: Commit**

```bash
git add pipeline/extractCharacters.ts pipeline/prompts/extractCharacters.ts tests/pipeline/extractCharacters.test.ts
git commit -m "feat: add sequential text-so-far character extraction"
```

**Actual:** committed as `f26d5ac`.

---
```

Insert a new deviation note directly after the `**Actual:** committed as \`f26d5ac\`.` line and before the `---`:

```markdown

**DEVIATION (2026-07-11, character description quality + main-cast extraction):** live testing showed generated descriptions were dry physical-attribute checklists ("no specific build or hair mentioned"), the character list included side characters nobody asked to see (Poole the butler, the Inspector), an unnamed first-person narrator was mis-extracted as the literal name "I", and "Poole" ended up duplicated as two separate `characters` rows for the same book. Restructured `extractCharactersForBook` into two passes: a new cast pass (`pipeline/prompts/extractCast.ts`, one extra LLM call per book over the full abridged text) returns just the main-cast roster (using the exact string `"The Narrator"` for an unnamed first-person protagonist), and the existing per-chunk description pass now only reports roster names, rewrites descriptions to be personality/role-first (2-3 sentences, appearance only if vivid, no "not mentioned" boilerplate), and gates every insert through an in-process `Set` so a name is written at most once — this is what makes the Poole-style duplicate structurally impossible now. See `docs/superpowers/specs/2026-07-11-character-description-quality.md` for the full design. The 3 already-processed books (Yellow Wallpaper, Metamorphosis, Jekyll & Hyde) were backfilled via `pipeline/backfillCharacters.ts` to replace their old-style character data. **Mid-plan discovery (Task 2b):** the live Jekyll & Hyde backfill (131 chunks) hit Groq's 500,000 tokens/day cap, because the per-chunk loop resent the entire accumulated `textSoFar` on every call — an O(n²) growth pattern already flagged as a "Known unaddressed risk" at line 446 above, before this plan. Fixed by bounding `textSoFar` to a rolling window of the last 20 chunks (safe now that Task 1's `captured` `Set` handles dedup in code rather than relying on the LLM's memory of the full history). **Second mid-plan discovery (Task 2c):** manual testing then found 2 characters (Dr. Lanyon, Poole) stored with an empty-string description, both attributed to a chunk that didn't actually mention either name — the LLM occasionally reports a roster name as newly-appearing with no textual basis. Fixed by skipping (not inserting, not marking `captured`) any character entry with an empty or whitespace-only description, so the name remains eligible to be matched correctly on a later chunk.
```

- [ ] **Step 2: Commit**

```bash
git add docs/implementationPlan.md
git commit -m "docs: note character extraction redesign deviation in implementation plan"
```

---

## Deferred (not part of this plan)

- Portrait (image) regeneration for the backfilled characters — still blocked on Gemini quota, unaffected by this change.
- Any change to `character_snapshots`' schema or the public character-list page/route.
- Re-running abridging/chunking for the 3 test books — only character extraction is redone; existing chunks are reused as-is.

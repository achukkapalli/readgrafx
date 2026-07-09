# Book Overview Page + Public Character List — Design

**Status:** Approved by user, ready for implementation planning.
**Scope:** Navigation model change (add a real book-overview page between Library and Read/Characters) + a behavioral change to the character list (public, always shows every character, no reading-position gating). Builds on the just-completed visual redesign (`docs/superpowers/specs/2026-07-08-reader-ui-design.md`) and its implementation plan/fixes.

## Why

Live user testing of the visual redesign surfaced three real problems:
1. Clicking a book from the library redirected straight into the middle of the reading experience with no page in between — already patched as a stopgap (commit `7969660`, a server redirect), but this is what caused problem 2.
2. **No way to navigate back to the library**, and the browser back button didn't behave sensibly — because there was no stable intermediate page to land on; a redirect immediately re-fires forward again.
3. The character list only shows characters the reader has already met, gated by their `reading_progress` position (Phase 9's design). The product decision now: **show every character in the book immediately, with spoiler-safety coming from how each description is written, not from hiding characters based on position.**

## Navigation model

```
/library  →  /books/[bookId]  →  /books/[bookId]/read/[chunkId]
                (overview)          /books/[bookId]/characters
```

`/books/[bookId]` becomes a **real page**, not a redirect — this is what fixes the back-button problem: Library → Overview → Read is three real pages, so back/forward work exactly as the browser default without any special handling.

### Book overview page (`/books/[bookId]/page.tsx`)

Replaces the redirect page added in commit `7969660`. Shows:
- A "← Library" link back to `/library`.
- Title (serif), author (sans), "Abridged Edition" badge — same visual language as `BookCard`.
- **Description** — a new `books.description` text field (see Schema below). If null (not yet written), the paragraph is simply omitted, not shown as empty/placeholder text.
- Two calls to action: **"Start Reading" / "Continue Reading"** (label depends on whether the visitor has an existing `reading_progress` row for this book — reuses the existing resume-or-first-chunk resolution, extended to also report whether it was a resume) and **"Meet the Characters"**.

### Book-scoped layout (`app/(reader)/books/[bookId]/layout.tsx`)

Keeps the existing Read/Characters pill-tab pair (for quick lateral switching while already inside either page — this was the original Phase 8 spec's rationale and still holds), and additionally gets a "← [Book Title]" link back to the overview page, so a reader deep in a chapter can get back to the hub without relying solely on the browser back button. Requires fetching the book's title in this layout (currently it only reads `bookId` from params).

### Reading progress vs. character gating — these are two different uses of `reading_progress`, don't conflate them

- **Resuming where you left off** (the overview page's "Continue Reading" button, and the existing `resolveReadChunkId` helper) is a legitimate, still-wanted use of `reading_progress` — it's about the *reader's own convenience*, not spoiler safety.
- **Gating which characters are visible** (the thing being removed) was `reading_progress` used as a spoiler-safety mechanism. That use is going away entirely per this spec's decision.

Do not remove `reading_progress`/`resolveReadChunkId` itself — only remove its use inside the characters page/route.

## Character list — public, ungated, first-appearance only

### The spoiler-safety mechanism moves from "position" to "which snapshot"

A character can have more than one `character_snapshots` row in principle (the schema supports it, `checkpoint_chunk_id` per snapshot), even though the current pipeline (`pipeline/extractCharacters.ts`) only ever inserts one, at first appearance. If a later snapshot ever described something revealed further into the book, showing that snapshot to every visitor regardless of their progress would leak spoilers. So: **always show the snapshot with the earliest `checkpoint_chunk_id` (by that chunk's `order_index`) for each character — never the latest.** This is what makes "show everyone, always" still spoiler-safe: a first-appearance description contains nothing beyond "this character exists and looks/acts like this."

### Becomes a public, unauthenticated Server Component — no API route

RLS already permits anonymous reads of `characters` and `character_snapshots` for published books (`supabase/migrations/0002_rls_policies.sql:18-26`), the same way `chunks`/`books` already work. There is no more user-specific data involved (no auth, no per-user gating), so:

- `app/(reader)/books/[bookId]/characters/page.tsx` becomes a plain `async` Server Component — same pattern as the reading view and library pages — querying Supabase directly. No `'use client'`, no `useEffect`/`useState`, no loading skeleton (nothing to wait on client-side; data arrives already in the HTML).
- `app/api/characters/route.ts` and `tests/app/characters.test.ts` are **deleted**, not modified — nothing else consumes that route once the page queries directly, and keeping unauthenticated dead code around is worse than removing it.
- This also retires the cross-book spoiler-leak fix from commit `bedd3e7` (validating that a `reading_progress` row's chunk belongs to the requested book) — that code only existed to guard the position-gating mechanism being removed here. Note it in the implementation plan as *intentionally retired*, not silently deleted, so a future reader of `git log` understands why.

### `CharacterCard` component

Unchanged in spirit (`components/reader/CharacterCard.tsx` from the visual redesign) — still a circular ochre-ringed portrait + name + description. May need minor prop-shape adjustments once the data comes from a direct query instead of the old API's JSON shape, but no visual changes.

## Schema change

```sql
-- supabase/migrations/0005_books_description.sql
alter table books add column description text;
```

Nullable, no default. Per user decision, **populated manually** (direct SQL/dashboard) for now — no pipeline step generates this yet. Out of scope for this plan to write that pipeline step.

## Testing / verification approach

Consistent with every prior phase: no visual-regression tooling exists. Verify via dev server + Chrome DevTools MCP (navigate, console-message check, snapshot/screenshot), light + dark mode, mobile + desktop viewport. Additionally, specifically verify:
- Browser back/forward actually work correctly across Library → Overview → Read (this was the reported bug — confirm it's fixed, not just "should be fixed because redirects are gone").
- The character list renders with zero authentication (no login exists in this app) — confirm it's no longer gated on anything but `is_published`.
- A character with only one snapshot (the current reality for every character in this project) still resolves correctly through the "earliest checkpoint" query, not just conceptually.

## Out of scope

- A pipeline step to auto-generate `books.description` — deferred, manual entry only for now.
- Any change to how `character_snapshots` are created (Phase 4's `extractCharactersForBook` is untouched) — this spec only changes how existing data is *read* and *gated* for display.
- Scene illustrations — still deferred post-MVP, unaffected by this change.
- Any auth/login system — the character list becoming "public" here just means "as public as the book's own text already is," not a step toward building accounts.

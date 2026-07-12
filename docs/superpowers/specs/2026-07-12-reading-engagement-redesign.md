# Reading Engagement Redesign — Design

**Status:** Approved by user, ready for implementation planning.
**Scope:** A coordinated redesign to make the reading experience feel less plain and give readers real momentum toward finishing a book. Covers four related pillars: (1) real, web-sourced imagery (book covers, character portraits, author portraits, atmosphere backgrounds), (2) visible reading progress, (3) a designed book-completion moment, (4) the data-sourcing infrastructure all of the above imagery needs. Builds on the just-completed character-description-quality work and the visual redesign from earlier this project.

## Why

Live testing feedback: the app is "plain and bland" and doesn't give readers momentum toward finishing. The core product goal is completion, not just access to abridged text. Two root causes identified:
1. **No visual identity beyond a hash-based flat color** — `BookCard` uses a solid color from a 5-color palette keyed by book id, with no relationship to the book's actual content or mood. There's no cover art at all (scene illustrations were deferred post-MVP, and pipeline character-portrait generation is separately blocked on image-gen API quota).
2. **No visible progress or payoff anywhere except an in-session progress bar on the reading page itself.** Nothing shows progress on the library or overview pages, nothing persists across visits (the existing `reading_progress` DB table + `/api/progress` route are wired for authenticated users, but there is no auth UI anywhere in the app, so that path never fires in practice), and there is no designed moment when a reader finishes a book — the last chunk just ends.

## Decision: real web-sourced imagery, not AI-generated

Per explicit direction: images come from the real web (public-domain/CC-licensed sources), not from an image-generation API. This is well-suited to this project specifically — the current and near-term library is entirely public-domain classic literature, for which there is a large body of legitimately reusable art: vintage book covers, period engravings/illustrations, author portraits, paintings.

**This does not replace the existing AI-portrait-generation pipeline (`pipeline/generatePortraits.ts`, `pipeline/lib/imageProvider.ts`) in code** — that code stays in the repo, dormant, the same way the deferred scene-illustration code (`selectKeyMoments.ts`, `extractScene.ts`, etc.) was kept but not called. `pipeline/run.ts`'s orchestration stops calling it for the main flow. Web-sourced imagery becomes the live mechanism; the AI-generation path is available to revisit later, not deleted.

## Image sourcing mechanism

A new pipeline step queries the **Openverse API** (`api.openverse.org`) — it aggregates Wikimedia Commons, Internet Archive, and other public-domain/CC-licensed sources, requires no API key for search, and returns license metadata per result. No LLM is involved in selection: it takes the top matching result for a constructed search query, filtered to CC0/public-domain-only license types (no attribution legally required, so this stays compatible with the decision below to skip visible credit captions).

**Search query construction, per image type:**
- Book cover: `"{title}" {author} book cover`
- Author portrait: `{author name} portrait`
- Character portrait: a period/genre-appropriate descriptive query (e.g. derived from era + a generic descriptor like "gentleman illustration engraving") rather than a literal name search, since these are fictional characters — there is no real photo of "Dr. Jekyll" to find, only art that evokes the role.
- Atmosphere background: **not separately sourced** — see below, it reuses the cover image.

**Manual override rule:** the automated step only ever fills a currently-`null` image-url field. Once any value is set — whether from the automated search or a manual fix — a later automated re-run never overwrites it. Replacing a bad automated pick is a direct one-field update (same pattern already used this session for `books.is_published`/`books.description`), not a special "override" flag or UI.

**Attribution:** explicitly decided against a visible credit caption in the UI (adds visual clutter the user doesn't want). To keep this legally clean without a caption, the search is restricted to CC0/public-domain results only (license types that don't require attribution). A `*_credit` column is still stored in the DB alongside each image url (harmless, no UI cost) in case it's wanted later — but nothing in this plan renders it.

## Schema changes

```sql
alter table books add column cover_image_url text;
alter table books add column cover_image_credit text;
alter table books add column author_image_url text;
alter table books add column author_image_credit text;
alter table character_snapshots add column portrait_credit text;
```

All nullable, no defaults. `character_snapshots.portrait_url` already exists (used by the dormant AI-generation path) and is reused as-is — the new pipeline step just becomes an additional writer of that same column, with `portrait_credit` added alongside it.

## Where imagery appears

- **Book cover:** replaces/enhances `BookCard`'s solid-color poster — the real image as the card's background (`object-cover`), with the existing hash-based color treatment (`components/reader/BookCard.tsx`'s `POSTER_PALETTE`) kept as the fallback for any book where no cover was found. The same image appears larger on the book overview page, which moves from its current pure-text-stacked layout to an image-alongside-text layout.
- **Character portraits:** no structural change — `CharacterCard` already has a `portraitUrl` prop with an `Avatar`/`AvatarFallback` (initials) graceful degradation. Only the source of the URL changes.
- **Author portrait:** a small rounded image next to the author's name on the overview page, same avatar-with-fallback treatment as character portraits.
- **Atmosphere background:** not a separately-sourced image. Reuses the book's own cover image — rendered blurred, heavily muted, and at very low opacity — as a background wash behind the overview and reading page content. This keeps the sourcing surface smaller (one image serves two purposes) and keeps the "mood" tied to the one piece of art that already represents the book. Must remain subtle enough not to compromise text contrast in either light or dark mode.

## Reading progress & completion

**Persistence:** browser `localStorage`, not the Supabase `reading_progress` table (which requires auth that doesn't exist in this app yet — building real auth is a much bigger, separate project). Keyed per book:
```
readgrafx:progress:{bookId} = { lastChunkId: string, orderIndex: number, totalChunks: number, completedAt: string | null }
```
Written client-side whenever the reading page loads a chunk.

**Overview page:** stays server-rendered by default — renders "Start Reading" → first chunk, exactly as it does today. A small client component hydrates after mount and, if `localStorage` has progress for this book, swaps the button to "Continue Reading" → the saved chunk. If `completedAt` is set, it instead shows "Read Again" plus a "✓ Finished" badge. This is a progressive-enhancement pattern (works, degrades gracefully, no SSR/localStorage mismatch) — it does not touch or remove the existing `resolveReadChunkId`/`reading_progress` code path, which stays dormant for whenever real auth exists.

**Library page:** each `BookCard` gains a thin progress-bar affordance filled in client-side the same way — empty if never started, proportional to `orderIndex/totalChunks` if in progress, or a "Finished" treatment if `completedAt` is set.

**Completion moment:** when the reading page renders the *last* chunk (no `nextChunk` found — this check already exists in `read/[chunkId]/page.tsx`), the button changes from "Next" to "Finish {Book Title}", leading to a dedicated completion view: the book's cover art, a congratulatory message, a simple stat (e.g. "You read all 47 passages"), and a link back to the library. Reaching this view sets `completedAt` in `localStorage`.

## Out of scope for this redesign

- Chapter-header images (a per-chapter illustration in the reading view) — explicitly deferred; can be a later addition once the sourcing pipeline is proven with covers/portraits/authors.
- Real cross-device/account-based progress (would require building auth) — `localStorage` is the deliberate, scoped-down choice for now.
- Deleting or otherwise changing the dormant AI-image-generation pipeline code (`generatePortraits.ts`, `imageProvider.ts`) — it stays in the repo, unused, for potential future revisit.
- Any change to the existing `reading_progress` table, `/api/progress` route, or `resolveReadChunkId` — they remain as-is, unused by this new flow, for whenever auth exists.
- Visible image attribution/credit captions in the UI — explicitly decided against; mitigated by restricting automated sourcing to CC0/public-domain-only results.

## Implementation note

This spec covers four related but separable pieces of work (image-sourcing infrastructure + covers/portraits/author images, atmosphere backgrounds, reading-progress persistence + library/overview display, the completion moment). Given the size, the implementation plan will likely be split into multiple sequential plans/phases rather than one — consistent with how prior large pieces of work in this project (the visual redesign, the book-overview-and-character-list redesign) were each broken into their own subagent-driven-development plan.

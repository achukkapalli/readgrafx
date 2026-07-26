# ReadGrafX — Improvement Areas

Audit snapshot from 2026-07-12, after the character-description-quality rework (two-pass extraction, rolling-context-window fix, empty-description guard) shipped and all 3 fast-test books were backfilled. Each item names the actual file/mechanism involved and why it matters. Ordered by priority within each section. **This is a point-in-time snapshot — items get annotated `RESOLVED` inline as they're fixed, rather than removed, so the audit trail stays intact.**

## Implementation

1. ~~**Reading progress is never actually recorded — "Continue Reading" is dead code in production.**~~ **RESOLVED 2026-07-26.** Not by fixing the `/api/progress` path this item describes — that route is still dormant (it requires auth, and no auth UI exists). Instead, reading progress moved to a `localStorage`-based mechanism (`lib/readingProgress.ts`, `ProgressTracker`/`ContinueReadingButton`/`BookProgressBar`/`CompletionMarker`) that needs no auth at all. See `docs/superpowers/plans/2026-07-12-reading-engagement-redesign.md` (Tasks 6-8, now complete) and `docs/architecture.md` §6.

2. **No cost tracking is wired up despite the schema existing for it.** `pipeline_runs` exists specifically to answer the stated "cost per book" success metric, but nothing inserts into it. Given this session already hit two real quota walls (Gemini, then Groq's daily cap), flying blind on cost is now a proven risk, not hypothetical.

3. **Image generation has zero retry/backoff logic**, unlike every Groq call (which has exponential backoff). A transient rate limit fails the whole pipeline run outright. Also worth double-checking the model id (`gpt-image-2`) is actually current and not a stale placeholder from the Gemini→OpenAI key swap.

4. **`pipeline/generatePortraits.ts` has no test file** — the only currently-in-scope image-generation path (scene illustrations are deferred) and it's untested, unlike its siblings.

5. **`pipeline/ingest.ts` hardcodes the 3 fast-test books in source.** Scaling to the target 15-25 title library means hand-editing this file per book rather than reading a data-driven seed list.

6. **No systematic LLM-output-quality eval loop exists**, for abridgment or descriptions. The exact failure class this session just fixed (dry checklist text, a duplicated character, an empty description) was caught only because a human happened to read the output — nothing regression-tests generation *quality*, only code *behavior*.

7. **The dedup Set is case-sensitive raw string equality** — `"Hyde"` vs `"hyde"` or `"Mr. Hyde"` vs `"Hyde"` would both slip past it. Given this is the exact bug class just fixed (Poole duplication), this narrows the loophole but doesn't close it.

8. **`backfillCharactersForBook`'s delete-then-regenerate has no atomic swap** (already commented as a known risk) — a mid-run failure leaves a book with zero characters, which already happened live to Jekyll & Hyde twice.

## Architecture

1. **No authentication UI exists anywhere.** `reading_progress` is fully gated on `auth.uid()`, but there's no sign-in page at all. Combined with Implementation #1, the entire per-user layer of this architecture is currently unreachable — the product only works as a fully anonymous experience right now.

2. ~~**The character-list redesign is an undocumented deviation from the architecture docs.**~~ **RESOLVED 2026-07-26.** `architecture.md` §1/§3/§4/§6/§8 and `ReadGrafX_Product_Context.md` §4/§5 have been corrected to describe the actual shipped behavior (public character list, first-appearance-only descriptions, no auth gate), with cross-references to `docs/implementationPlan.md`'s DEVIATION notes for the history.

3. **`pipeline`/`app` isolation is documented intent but not enforced.** Nothing (no lint rule) stops a future `app/` route from importing straight from `pipeline/` and accidentally using the service-role key.

4. **Storage layout has drifted from its own documented convention** — the architecture doc specifies `portraits/{character_id}/{checkpoint_chunk_id}.png`; the code writes flat to `portraits/{snapshotId}.png`. Harmless functionally, but misleading for anyone debugging via the docs.

5. **Groq's TPM/TPD ceiling is now a proven architectural limit, with no fallback story** — no secondary provider, no tiered model selection by book length, no daily-budget precheck. This will recur predictably for longer books in the target library.

6. **Character-chat schema is fully designed but has zero implementation**, and its spoiler-gating design assumes the position-gated character list that no longer exists (per #2) — it needs re-validation before that track resumes, not just a resume.

## UI

1. **Zero error/loading/not-found boundaries anywhere** — no `error.tsx`/`loading.tsx`/`not-found.tsx`. A bad id or a Supabase hiccup surfaces Next.js's generic unstyled error page.

2. ~~**The reading page will crash on an invalid `chunkId`** — non-null assertions with no `notFound()` guard.~~ **RESOLVED incidentally, 2026-07-26.** The reading page was rearchitected around `chapter` instead of `chunkId` (see `docs/superpowers/plans/2026-07-12-reading-engagement-redesign.md`); the new page has no non-null assertions and calls `notFound()` explicitly when a chapter has zero chunks. Not a targeted fix — a side effect of the rearchitecture — worth a quick look to confirm no other route regressed this same pattern.

3. **Reading navigation is forward-only** — a "Next" button but no "Previous."

4. **Accessibility coverage is minimal** — only 7 `aria-`/`role=` hits across the entire app for a text-heavy reading product.

5. **No per-page `<title>`/metadata** — every page shares one generic browser-tab title and link preview.

6. **No loading state for character-list/overview Server Component queries** — fine locally, will show as a frozen page over a real network.

7. **Descriptions are now 2-3 sentences (up from single fragments) but `CharacterCard`'s layout was designed for short fragments** — worth a visual pass to confirm cards don't look uneven across a full character list.

## Problem Statement

1. **The core hypothesis is half-built, and the missing half is the product's own stated differentiator.** The pitch leads with contextual scene illustration; that's deferred entirely, so what ships today is closer to "SparkNotes with character art" than "Kindle + Midjourney." Defensible sequencing, but it means the current build can't test the hypothesis that matters most yet.

2. **The character-list redesign traded away a stated safety property (position-gated spoiler safety) reactively, not through the project's usual spec→approval rigor.** Worth explicitly re-deciding whether gating was actually validated as unnecessary, or just expedient because auth doesn't exist yet — if auth ever ships, this becomes a live question again.

3. **Manual-only book descriptions don't scale to 15-25 titles** — fine for one hand-typed test book, a real content-ops bottleneck at library scale, with no pipeline step planned to close it.

4. **None of the five defined success metrics are actually being measured** — no analytics, no survey mechanism, no cost dashboard. Without this, the closed-beta step at the end of the MVP plan has no way to answer the question the MVP exists to answer.

5. **The public-domain-only guardrail has no enforcement** — `ingest.ts` will fetch and process any URL handed to it. A process risk as the library grows past hand-picked titles.

6. **Character chat — the feature most tied to "reading feels passive" — is entirely unbuilt, and its design is now stale** against the character-list redesign, needing a fresh look before that track resumes.

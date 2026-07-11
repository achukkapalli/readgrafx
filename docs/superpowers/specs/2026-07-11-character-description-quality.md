# Character Description Quality + Main-Cast Extraction — Design

**Status:** Approved by user, ready for implementation planning.
**Scope:** Rewrite of `pipeline/extractCharacters.ts` and its prompt: (1) descriptions become personality/voice-first instead of a physical-attribute checklist, (2) extraction becomes two-pass so only main characters get a card (side characters are dropped), (3) two correctness bugs are fixed as part of the same restructure (narrator mis-extracted as literal "I"; duplicate character rows for the same person), (4) the 3 already-processed test books are backfilled with the new data.

## Why

Live testing surfaced that generated character descriptions are dry, hedging, and purely physical — the opposite of an engaging character card. Real examples pulled from the current DB:

- John (Yellow Wallpaper): *"adult, no specific build or hair mentioned, ordinary, clothing not specified, no distinguishing features mentioned"*
- Mr. Utterson (Jekyll & Hyde): *"a rugged and serious lawyer, of unspecified age, with a build that suggests ruggedness, hair not described, clothing not described..."*
- Hyde: *"a man with something wrong with his appearance, something detestable"*

This traces directly to the current prompt (`pipeline/prompts/extractCharacters.ts`), which explicitly asks for age/build/hair/clothing/distinguishing-features — an inventory checklist, not a hook. The goal (per user direction, referencing how Netflix writes character blurbs for kids' shows) is descriptions that make a reader curious about who someone is, not a police-report description of what they look like.

While inspecting the data, two correctness bugs surfaced that the user asked to fix in the same pass:
1. The unnamed first-person narrator of The Yellow Wallpaper was extracted as a literal character named **"I"** (the pronoun, misread as a name).
2. **"Poole"** (Jekyll & Hyde) exists as two separate `characters` rows for the same person, because the current per-chunk extraction has no fixed reference list to check new mentions against — it relies entirely on the LLM correctly recalling "already mentioned earlier."

Additionally, the user wants the character list scoped to **main characters only** — side characters (Poole the butler, Enfield, Inspector Newcomen) currently clutter the list and should be dropped entirely, not just described better.

## Architecture: two-pass extraction

Today's `extractCharactersForBook` walks chunks in order, asking at each step "who's new here?" with no visibility into the whole book and no fixed roster to check against. This redesign adds a pass before it:

```
Pass 1 (new) — Cast pass:  one LLM call, full book text  →  roster: string[]
                            (canonical main-character names; "The Narrator" for
                            an unnamed first-person protagonist; side characters
                            excluded entirely)

Pass 2 (existing loop, modified) — Description pass: unchanged per-chunk
                            structure (textSoFar accumulation, one call per
                            chunk), but now cross-references the roster —
                            only writes a description the first time a roster
                            name is matched, and each name is written at most
                            once (in-process Set guard).
```

This preserves the already-validated part of the pipeline (incremental, first-appearance-only text visibility — the mechanism that keeps descriptions spoiler-safe) and only adds a roster gate in front of it.

**Token cost:** Pass 1 adds exactly one extra LLM call per book, with input equal to the whole (abridged) book text. Measured against the real data already in the DB, this is roughly 1.5%–4% on top of what the existing per-chunk loop already spends (the current loop re-sends a growing `textSoFar` on every single chunk call, which already dominates the cost). Negligible added latency (one call, not one per chunk) and negligible added cost, especially on Groq.

## Cast pass (`pipeline/prompts/extractCast.ts`, new)

New prompt, `buildCastListPrompt(fullBookText: string): string`. Instructs the model to:
- Read the whole book and return only the **main cast** — protagonists, antagonists, and recurring key players — not every named person.
- Use `"The Narrator"` as the canonical name when a first-person narrator is clearly a main character but is never given a proper name in the text (fixes the "I" bug).
- Respond with ONLY a JSON array of strings, e.g. `["John", "The Narrator"]` or `["Mr. Utterson", "Hyde", "Dr. Jekyll"]`.

Note: applying this to Jekyll & Hyde will likely also surface **Dr. Jekyll**, who is missing from the current character list entirely — a side effect of fixing the extraction, not a new requirement to design for separately.

`extractCharactersForBook` calls this once per book, before the existing chunk loop, via a new `createJsonChatCompletion<string[]>` call (same Groq call pattern already in use).

## Description pass (existing loop, modified)

`pipeline/prompts/extractCharacters.ts`'s `buildCharacterExtractionPrompt` changes in two ways:
1. Takes the roster as a new parameter and instructs the model: only report a name if it is in the roster AND this is its first-ever mention across `textSoFar` + the new passage.
2. The description instruction changes from the physical checklist to:
   > "Write a 2-3 sentence description that would make a reader curious about this character — their personality, role, and what drives them. Only mention appearance if the text gives something vivid or distinctive. Ground everything in what the character does or their relationships to others — never write 'not mentioned' or invent unstated physical traits."

`extractCharactersForBook` keeps an in-process `Set<string>` of roster names already written. After each chunk's LLM call returns candidate names, any name already in the Set is discarded before insertion, regardless of what the LLM says — this is what makes the Poole-style duplicate structurally impossible now, independent of the model's own recall.

Example rewrites (illustrative, not literal prompt output, but representative of the intended tone):

| Character | Current | New |
|---|---|---|
| John | "adult, no specific build or hair mentioned..." | "A physician who treats his wife's fear like a symptom to be managed rather than heard. His affection is real, but it comes wrapped in a diagnosis she never agreed to." |
| Mr. Utterson | "a rugged and serious lawyer, of unspecified age..." | "A lawyer who keeps other people's darkest secrets even when they frighten him. Utterson's loyalty to his oldest friend is about to be tested by something he can't explain away." |
| Hyde | "a man with something wrong with his appearance..." | "Everyone who meets him feels the same instinctive revulsion, long before anyone can say exactly why. Hyde moves through London like something that shouldn't be able to pass as a person." |
| The Narrator (was "I") | "adult, no specific build or hair mentioned..." | "Confined to a room she didn't choose, on a rest cure she doesn't believe in, she's quietly convinced there's something trapped behind the room's strange yellow wallpaper." |

## Backfill for existing books

The 3 already-processed books (Yellow Wallpaper, Metamorphosis, Jekyll & Hyde) currently hold old-style character data. A one-off script (`pipeline/backfillCharacters.ts`) will, for each book:
1. Delete existing `characters` rows for that `book_id` (cascades to `character_snapshots` via FK).
2. Call the new `extractCharactersForBook` against the already-ingested chunks (via `prepareTextForBook`'s existing chunk-reuse path — no re-fetching or re-abridging).

This also clears the one placeholder test portrait (John, Yellow Wallpaper) generated earlier for nav-flow testing, since its snapshot row is recreated with a new id. That portrait was throwaway test data, not something to preserve.

Run manually (`npx tsx pipeline/backfillCharacters.ts <bookId>` per book, or all 3 in sequence) — not part of the automated `runPipelineForBook` orchestration, since it's a one-time data-fix operation, not a step every future pipeline run repeats.

## Out of scope

- Portrait (image) regeneration for the backfilled characters — still blocked on Gemini quota (per existing project state), unaffected by this change. Descriptions will be correct in the DB; portraits stay pending until quota is available.
- Any change to `character_snapshots`' schema — same `description` text field, same one-row-per-character reality (multiple snapshots per character over time is still schema-supported but unused, per the existing first-appearance-only design from the prior spec).
- Any change to the public character list page/route (`app/(reader)/books/[bookId]/characters/page.tsx`, `lib/getBookCharacters.ts`) — this plan only changes what gets written to `characters`/`character_snapshots`, not how it's read/displayed.
- Re-running the full pipeline (abridging, chunking) for the 3 test books — only character extraction is redone; chunks are reused as-is.

## Testing / verification approach

- Unit tests for the roster-matching Set logic: given a mocked LLM response that repeats an already-captured name, `insertCharacter` must not be called a second time for it.
- Unit tests for `buildCastListPrompt` and the updated `buildCharacterExtractionPrompt` (prompt-construction tests, same style as existing `extractCharacters` tests — no live LLM calls, Groq responses mocked).
- Manual verification: run the backfill script against the 3 real books, then browse `/books/<bookId>/characters` for each and confirm — main cast only (no Poole duplicate, no bare "I"), descriptions read as personality-forward hooks rather than physical inventories, Dr. Jekyll now appears for Jekyll & Hyde.

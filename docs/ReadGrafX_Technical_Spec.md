# ReadGrafX — Technical Spec

*Companion doc: see ReadGrafX_Product_Context.md for background, problem statement, scope, and success criteria. This doc is written as build context for an AI coding assistant (Claude Code) — architecture, data model, prompts, cost strategy, and build order.*

---

## 1. Stack

Matches the existing Lens project stack for consistency:
- **Frontend:** Next.js + Tailwind
- **Backend/DB/Auth/Storage:** Supabase
- **Text understanding:** Groq API (`llama-3.3-70b-versatile` for pipeline quality work — abridging, key-moment selection, scene/character extraction; a smaller/faster Groq model for the character-chat experiment tier). **Changed from the originally planned Anthropic Claude API during Phase 3 build (see implementationPlan.md Task 3.1)** — explicit decision to use Groq instead. All "Claude"/"Sonnet-tier" references elsewhere in this doc refer to this Groq setup unless otherwise updated.
- **Image generation:** a separate image-generation API is required for illustrations. Options to evaluate: Google Gemini/Imagen, Stability AI (SDXL) or Flux via Replicate or fal.ai. For MVP, pick **one** provider and one fixed art style to reduce variables — recommend a painterly/watercolor illustration style, which suits classic literature and is forgiving of minor inconsistency.

## 2. Content Pipeline (one-time, offline, before user-facing build)

Single pipeline, run once per book, all downstream steps operating on the **abridged** text:

1. Download curated public-domain texts from Project Gutenberg / Standard Ebooks (plain text or EPUB).
2. **Abridge each chapter** via Claude: input = original chapter text → output = a condensed version preserving plot essence, tone, and key dialogue, at a target compression ratio (e.g. 40–60% of original length — tune during beta). This becomes the canonical text readers see; the original is retained internally only as the abridging source, not shown to users.
3. Clean and chunk the **abridged** chapter text into paragraph- or scene-sized units, stored with sequential order and chapter metadata in Supabase. This chunking is what "the current page" maps to at read time.
4. Run key-moment selection, scene extraction, and character-timeline extraction (§3, §4) on this abridged text — one pipeline, one set of Claude calls, lower total token cost than running parallel original + abridged pipelines.

## 3. Character Consistency (MVP-appropriate approach)

Full embedding/reference-image consistency (LoRA-style) is a post-MVP problem. For MVP, use a **text-description reference approach**:
- The first time a named character appears in a book, prompt Claude to generate a detailed, reusable visual description (age, build, hair, clothing style, distinguishing features) inferred from the text.
- Store this description per character, per book.
- On every subsequent illustration involving that character, include their stored description in the image generation prompt.
- This won't guarantee pixel-perfect consistency but keeps characters recognizably "the same person" across scenes, cheaply.

### Display logic (no personal save/gallery feature in MVP)
- Illustrations are pre-generated shared assets, already stored once per book during the content pipeline (see §2).
- At read time, tapping an indicator simply fetches and displays that shared asset — no per-user storage action happens.
- Dismissing (scrolling away, navigating) just hides the image again; nothing is written per-user.
- A personal saved-illustrations gallery was considered and removed from MVP scope to reduce build surface — worth revisiting post-validation if beta feedback shows strong demand for it.

## 4. Spoiler-Safe Character List

**Goal:** let readers see who's who without learning anything ahead of where they currently are in the book.

Two distinct spoiler risks need separate handling:
1. **Existence spoilers** — showing a character before the reader has met them. Solved by position-gating: only show characters whose first-appearance chunk is at or before the reader's current position.
2. **Description spoilers** — even for a character already met, a generated description could leak future plot ("the butler who is secretly plotting..."). Solved by never letting the description-generation model see text beyond the point being described.

**This is precomputed once per book, not generated per reader** (identical for every reader of a fixed text):
- During the offline content pipeline, process each book chunk-by-chunk, in order, feeding Claude *only* the text seen so far at each step.
- The first time a named character appears, generate and store a reusable visual/character description using only text up to that point (this is the same call already needed for illustration character-consistency in §3 — reused, not duplicated work).
- Optionally refresh each character's description at a few checkpoints through the book (e.g. every 20%), each checkpoint still only seeing text up to that point.
- Store a **character timeline**: name, first-appearance chunk index, and description snapshot(s) at checkpoints.
- At read time, serving the list is a cheap filter (no live model call): show every character whose first-appearance chunk ≤ reader's current position, using the latest snapshot that doesn't exceed their current position.

**Edge cases to decide on for MVP:**
- Identity-twist characters (two "different" characters later revealed as one) — keep as separate entries until the text itself reveals the link; don't merge proactively.
- Relationships between characters — omit from v1, or state only what's explicitly true as of the reader's position ("appears to know [character]"). This is a common spoiler leak point.
- Portraits — reuse the character reference art already generated for illustration consistency; near-zero extra cost.
- Re-readers — default to position-gated even on reread; consider a manual "I've finished this book, show everyone" toggle later.

## 5. Cost Optimization Strategy (Pre-generation vs. On-Demand)

**Core decision for MVP: pre-generate illustrations, don't generate live per user request.**

Rationale: the MVP content library is a small set of *shared, curated* public domain books, not private user content. The same scene in the same book is identical for every reader. On-demand, per-user generation would mean paying for a new image every time *any* reader taps "illustrate" on a given scene — cost scales linearly with usage, with no reuse. Pre-generating a small, fixed number of illustrations per chapter (1–3, at the most narratively significant moments) and storing them once per book means the cost is fixed-per-book, not variable-per-user — 1,000 readers of the same title share the same handful of images.

**How this is implemented:**
- During the offline content pipeline (after abridging and chunking, before launch), run a Claude call per chapter to select the 1–3 most visually/narratively significant moments in the abridged text (not every paragraph).
- Generate one illustration per selected moment via the image API, once, and store it as a shared asset tied to that book + chunk position.
- At read time, the "Illustrate this scene" indicator only appears at those pre-selected positions in the text.
- Tapping the indicator fetches the cached shared asset — no live image-generation call, near-instant reveal, effectively free at the margin, and no personal storage action (no save/gallery feature in MVP — see §3).

**Additional saving from abridging:** shorter chapters mean less text fed into every downstream Claude call — lower token cost per book on top of the shared-asset saving. It also tends to reduce the natural illustration count per chapter, since a condensed chapter usually has fewer distinct pivotal moments worth rendering.

**Note for later phases:** this economics only holds because content is centrally curated. If ReadGrafX ever supports user-uploaded books, each book effectively has an audience of one, and the shared-asset reuse benefit disappears — on-demand generation (with strict per-user caps) would become the only viable model for that content tier. **Character chat (§8 below) already breaks this economics within the MVP itself** — it's the one feature that's genuinely variable-cost per user, which is exactly why it's scoped as a capped experiment rather than a full feature.

## 6. Data Model (sketch)

- `books` — id, title, author, source_url (original), art_style, abridgment_ratio
- `chunks` — id, book_id, chapter, order_index, abridged_text *(original text is not stored per-chunk — only used transiently as abridging input)*
- `illustrations` — id, book_id, chunk_id, image_url, created_at *(shared asset, one per pre-selected moment, generated once, reused by all readers)*
- `characters` — id, book_id, name, first_appearance_chunk_id
- `character_snapshots` — id, character_id, checkpoint_chunk_id, description, portrait_url *(one or more per character, position-gated)*
- `reading_progress` — user_id, book_id, last_chunk_id, updated_at
- `chat_sessions` — id, user_id, book_id, character_id, started_at *(Phase 2 experiment only; no persistent memory across sessions — see §8)*
- `chat_messages` — id, session_id, role, content, created_at *(capped per session; used for cost tracking and eval, not long-term memory)*
- `users` — standard Supabase auth

## 7. Key Prompts to Design

All of the below run **once per book, offline, during the content pipeline** — none are live per-user calls at read time (character chat in §8 is the one exception).

1. **Abridging prompt** (Claude): input = original chapter text → output = a condensed chapter preserving plot essence, tone, and key dialogue, at a target compression ratio. This is the canonical text stored and shown to readers; needs an explicit eval loop (see §9) to catch over-compression or lost voice.
2. **Key-moment selection prompt** (Claude): input = full abridged chapter text → output = 1–3 chunk positions identified as the most visually/narratively significant moments to illustrate, with a one-line justification each.
3. **Scene extraction prompt** (Claude): input = the selected chunk + preceding abridged context + known character descriptions at that point → output = structured JSON (setting, characters present, mood/tone, key visual action, time of day/lighting cues).
4. **Character reference generation prompt** (Claude): triggered the first time a named character appears in the abridged text (processing chunks in order, text-so-far only) → output = a stable visual description to reuse, refreshed at later checkpoints under the same text-so-far constraint.
5. **Image prompt assembly** (code, not a model call): combine scene JSON + relevant character descriptions + book's fixed art style into a single image generation prompt, called once per selected moment.

## 8. Phase 2 Experiment: Character Chat

**Status: scoped-down validation experiment, not a full MVP feature.** This is the one part of the build with genuine per-user variable cost — everything else in this spec is designed around shared, pre-generated assets specifically to avoid that cost profile. Treat this as "prove it's worth the cost on a small scale" before expanding.

### Scope for the experiment
- 1–2 books, a handful of characters (not every character in every book)
- A cheap/fast Claude model tier for chat responses (not the same tier used for content-pipeline quality work)
- A strict message cap per session (e.g. 15–20 messages)
- No persistent memory across sessions — each chat starts fresh
- Excludes any book based on real historical figures (right-of-publicity concern, distinct from fictional-character IP)

### Spoiler-gating design
The character must only "know" what's happened in the story up to the reader's current position:
- At chat start, pass the character's `character_snapshots` description and a summary of plot events up to the reader's current chunk — nothing from later in the book.
- Prompt the character to respond as someone who genuinely doesn't know what hasn't happened yet, rather than refusing to answer — e.g. if asked about a future event, the character should react with in-universe confusion or deflection, not an out-of-character "I can't tell you that."
- This needs adversarial testing, not just polite testing — readers will deliberately probe for spoilers ("do I end up marrying him?", "who's the killer?"). Test with genuinely persistent attempts before trusting the gating.

### Authenticity and safety design constraints (non-negotiable, not a later patch)
- Clearly and persistently signal that this is an AI voice inspired by the character, not the character or a real entity — given the 16–28 target audience includes minors, this matters more than it would for an adult-only product.
- No romantic or intimate roleplay framing.
- Avoid engagement-maximizing design patterns (e.g. the character shouldn't express distress at the user leaving, shouldn't encourage extended/frequent return visits) — this is a comprehension/engagement feature, not a companion product, and should be designed to read that way.
- Track and cap cost and usage per user from day one, given this is the one variable-cost feature in the build.

### What "success" looks like for this experiment
Does character-chat usage correlate with higher completion rates or stronger self-reported immersion, enough to justify its cost profile relative to the fixed-cost features? If not, it stays a shelved experiment rather than something to build out further.

## 9. Known Technical Risks / Open Questions

- **Abridgment quality is a first-order risk, not a side detail.** Over-compression can strip voice, humor, and pacing. Needs a genuine eval loop: have a few chapters abridged, read side-by-side against the original by someone who knows the book well, before trusting the pipeline across the full library.
- **Character consistency quality** with the text-description-only approach — may need visible tuning/iteration during beta.
- **Pre-selection quality** — if the key-moment selection prompt picks weak or spoiler-adjacent moments, the whole chapter's illustration budget is wasted; needs manual spot-checking during content pipeline, especially at launch.
- **Character-chat spoiler leakage** — the hardest gating problem in the build; needs dedicated adversarial testing before any wider rollout of the experiment.
- **Art style selection** — pick one style up front rather than making it configurable, to reduce scope.
- **Fixed cost sizing** — even at fixed-per-book cost, the per-book cost (chapters × 1–3 images × image API price, plus abridging + extraction token cost) needs to be modeled before scaling the library past the first few titles. Character-chat cost needs separate, per-session tracking since it doesn't share this fixed-cost profile.

## 10. Suggested Build Order (for Claude Code sessions)

1. Set up Next.js + Supabase project scaffold, auth, and schema
2. Build the offline content pipeline: ingest 3–5 public domain books, build and tune the abridging prompt first (highest-risk quality item — get it right before building anything downstream)
3. Chunk the abridged text; add the key-moment selection + character-timeline extraction steps to the pipeline
4. Generate the shared illustration assets and character portraits for those 3–5 books via the image API
5. Build the reading UI (paginated abridged text view with "Abridged Edition" labeling, progress tracking, illustration indicators at pre-selected moments only)
6. Build the illustration reveal flow (fetch pre-generated asset on tap, dismiss on scroll/navigation — no save/gallery feature)
7. Build the spoiler-safe character list view
8. Expand content pipeline + library to 15–25 books
9. Closed beta (core features only) with 10–30 readers, collect completion/immersion/abridgment-quality/cost metrics
10. **Separately, as an experiment track:** build character chat on 1–2 books with the constraints in §8, test spoiler-gating adversarially, track cost and engagement before deciding whether to expand it

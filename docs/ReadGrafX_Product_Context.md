# ReadGrafX — Product Context

*Companion doc: see ReadGrafX_Technical_Spec.md for architecture, data model, prompts, and build order. This doc covers what we're building and why; the technical doc covers how.*

---

## 1. Background

Reading has remained largely unchanged for centuries while other entertainment (video, games, social, interactive media) has evolved rapidly. Younger readers increasingly abandon books midway — not because they dislike stories, but because:

- They struggle to visualize characters, places, and scenes
- Long, unbroken text causes fatigue
- Competing entertainment (Instagram, TikTok, YouTube, Netflix, Webtoons) offers instant visual stimulation
- Reading feels passive; other media feels interactive
- Short-form content has shortened attention spans generally

ReadGrafX's long-term premise: generate **contextual illustrations** for the scene a reader is currently on, without altering, summarizing, or rewriting the original text. The goal is to support imagination, not replace it.

**MVP-specific note:** the MVP tests a narrower, faster hypothesis first — that *reduced length* (via a faithful, essence-preserving abridgment) plus contextual illustration plus **an interactive layer** (character list, character chat) together drive completion more than static content alone. This means the MVP intentionally sits apart from the long-term "never rewrite" principle, and does so safely because the MVP is public-domain-only (abridging requires no rightsholder permission here). Any abridged text shown to readers must be **clearly labeled as an Abridged Edition** so nobody mistakes it for the unabridged original — this is a trust/integrity requirement, not just a UX nicety. If the MVP validates the completion hypothesis, a later decision point is whether to keep abridging as a permanent mode, offer both modes side by side, or return to unmodified text as primary — see §3 for how this affects licensed content later.

## 2. Problem Statement

Readers begin books with excitement but abandon them before finishing. The causes span several distinct problems, and it's worth being precise about which solution addresses which cause:

| Cause | Addressed by |
|---|---|
| Difficulty visualizing scenes | Contextual illustration *(deferred post-MVP, see §4 — not addressed by the current build)* |
| Long text causes fatigue | Abridgment |
| Competing visual entertainment | Illustration *(deferred, see above)* + (future) episodic delivery |
| Reading feels passive vs. interactive | Character chat (see Technical Spec §Phase 2) *(unbuilt experiment, see §4)* |
| Low attention spans from short-form content | Abridgment + (future) episodic delivery |

There is no existing tool that layers AI-generated, scene-specific artwork and an interactive character layer on top of book text as a reading companion.

## 3. Long-Term Vision (not in MVP scope — for context only)

"Kindle + Midjourney + Spotify Wrapped + Goodreads": an immersive reading companion with on-demand contextual illustration, a personal gallery of saved scenes, social/shareable reading recaps, character conversation, and eventual publisher partnerships for licensed contemporary fiction.

**The MVP deliberately excludes most of this vision.** It exists to prove: *does contextual illustration, plus a faithful labeled abridgment, plus a lightweight interactive layer, measurably increase reading completion — using content we have zero legal risk publishing?*

**Note for later phases:** abridging is one of the exclusive derivative-work rights a copyright holder controls. It's free to do here because the MVP is public-domain-only. The moment ReadGrafX adds licensed indie or publisher content, abridging (and character chat trained on that text) requires explicit author/rightsholder sign-off — it doesn't carry over automatically the way it does for public domain text.

---

## 4. MVP Scope

> **Updated 2026-07-26** to match two shipped product decisions this section originally didn't reflect: scene illustrations were deferred post-MVP (2026-07-06), and the character list dropped position-gating in favor of a public list (2026-07-11, commit `dbf347c`). See `docs/implementationPlan.md`'s Global Constraints DEVIATION notes for the full history.

### In scope
- A curated set of **15–25 public domain books** (via Project Gutenberg / Standard Ebooks) — genre-diverse: gothic, romance, adventure, mystery, fantasy-adjacent classics (e.g. Dracula, Pride and Prejudice, The Picture of Dorian Gray, Sherlock Holmes stories, Frankenstein, The Wonderful Wizard of Oz)
- **Abridged-only reading mode**: every book is shown as a faithful, essence-preserving condensed version of each chapter — not the unabridged original. Clearly labeled "Abridged Edition" in the UI. This is the only mode in MVP — no toggle to original text.
- A reading interface (web app) that presents each chapter as continuous scroll, with a scroll-position progress indicator
- A **public character list** per book: every character appears immediately (no position gating, no auth required), each with a portrait and a description pinned to their *first appearance* in the story — a soft, static anti-spoiler measure on description text, not a hard gate on which characters are visible
- Reading progress tracking (which chapter the reader is on, per book) and a designed completion moment on finishing — currently **per-browser** (`localStorage`), not per-account, since there's no auth system yet; see Technical Spec/Architecture for why

### Scoped-down experiment (validate before committing further)
- **Character chat**: talk to a story character in their voice/personality, spoiler-gated to the reader's current position. This is the one feature in MVP scope that carries genuine per-user variable cost (see Technical Spec, Phase 2 section) — treat as a small, hard-capped experiment (1–2 books, a handful of characters) rather than a full launch feature, until engagement data justifies the cost. **Needs re-validation before this track starts:** its spoiler-gating design assumed the position-gated character list described above before that list was made public — check whether the chat's own boundary design still makes sense against a character list that no longer hides anything.

### Explicitly out of scope for MVP
- Any copyrighted/trade-published book content
- Native mobile app (web only)
- Offering unabridged original text as an alternate mode (single pipeline for MVP; revisit post-validation)
- Sophisticated character-consistency systems (embeddings/LoRA) — MVP uses a simpler text-based reference approach
- Social sharing, "Wrapped"-style recaps, streaks, gamification
- Monetization/payments
- Multi-language support
- Author/publisher licensing flows
- User-uploaded books
- Personal saved-illustrations gallery (removed from MVP scope for now — illustrations are view-on-tap only)
- Persistent memory across character-chat sessions
- Character chat for any book based on real historical figures (right-of-publicity concern, separate from fictional-character IP)
- **Scene illustrations and the "Illustrate this scene" reveal action — deferred post-MVP (decided 2026-07-06).** This was originally listed as in-scope (pre-generated illustrations at 1–3 key moments per chapter); the code for it (`pipeline/extractScene.ts`, `pipeline/generateIllustrations.ts`, `app/api/illustrations/[chunkId]/route.ts`, `components/reader/IllustrationOverlay.tsx`) still exists but is intentionally unwired. Revisit once the abridgment+portraits core is validated. This directly affects §2's problem-statement mapping and §3's "Kindle + Midjourney" framing — the MVP currently ships without the feature that motivated most of the original pitch (see §7).

### MVP target users
A small closed beta (10–30 people) — ideally BookTok/Goodreads-style readers and a few non-habitual readers, to test both "does this help committed readers enjoy classics more" and "does this help lapsed readers finish something."

---

## 5. Core User Flow

*(Updated 2026-07-26 — steps 3-6 of the originally-designed flow, the scene-illustration reveal, are deferred post-MVP; see §4.)*

1. User picks a book from the curated library and sees it clearly labeled as an "Abridged Edition," with real cover art and an author portrait.
2. User reads the abridged text as continuous scroll within each chapter, with a scroll-position progress bar; Previous/Next navigation moves between chapters.
3. Separately, at any point, the user can open the **character list** for the book, which shows every character immediately, each with a portrait and a description pinned to their first appearance in the story.
4. Optionally (experiment, unbuilt, needs re-validation per §4), the user can tap into a **chat with a character**, spoiler-gated to their current reading position.
5. Reading progress (which chapter, how far through the book) is tracked in the browser and surfaces as a "Continue Reading" button and a progress bar on the library card.
6. On finishing the last chapter, the user reaches a completion page (cover art + confirmation), and the library card marks the book "Finished."
7. User continues reading other books; the cycle repeats at their discretion.

---

## 6. Success Metrics for MVP

- Beta readers' self-reported immersion/enjoyment of the abridged-plus-illustrated experience vs. their memory/expectation of reading the unabridged classic
- % of started books finished vs. a baseline/control group reading unabridged versions of the same titles elsewhere
- Reader perception of the abridgment itself: does it feel faithful to the story's essence, or does it feel hollowed out? (direct survey question, not inferred)
- Whether character chat usage correlates with higher completion — this is the specific thing that experiment needs to prove before it graduates from experiment to core feature
- Total generation cost per book (fixed, one-time for illustrations/abridgment; variable and separately tracked for character chat)
- Qualitative feedback on character list usefulness and spoiler-safety (did anything feel like it gave something away early?)
- Qualitative feedback on character consistency, art style fit, and character-chat "does this feel like them?"

## 7. Known Product-Level Risks

- **Legal:** MVP stays strictly within public domain content — do not use trade-published or franchise IP. Abridging and character-chat are only free-to-do because of this; neither carries over to licensed content later without rightsholder agreement.
- **Abridgment quality is a first-order risk, not a side detail.** Over-compression can strip voice, humor, and pacing that make a classic worth reading in the first place. Needs a genuine eval loop before trusting the pipeline across the full library.
- **Character chat authenticity/parasocial risk:** given the 16–28 target audience includes minors, chat should be clearly signaled as an AI voice inspired by a character (not the character), avoid romantic/intimate roleplay framing, and avoid engagement-maximizing design patterns associated with companion-chat products. See Technical Spec for the spoiler-gating and design constraints in detail.
- **Character chat cost:** the one part of MVP scope with genuine per-user variable cost — needs explicit usage caps and cost tracking from day one of the experiment.

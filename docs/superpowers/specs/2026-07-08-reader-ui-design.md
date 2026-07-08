# ReadGrafX Reader App — Visual Design

**Status:** Approved by user, ready for implementation planning.
**Scope:** Full visual identity + the 3 existing reader-app pages (library, reading view, character list). No new pages or features — this is a redesign of what's already built.

## Why

The 3 pages built so far (`app/(reader)/library`, `app/(reader)/books/[bookId]/read/[chunkId]`, `app/(reader)/books/[bookId]/characters`) use only default Tailwind styling — no typography scale, no color system, no visual identity. The target reader (16-28, BookTok/Goodreads crowd) is being won or lost against Instagram/TikTok/Netflix/Webtoons for attention (Product Context), so the reader needs a deliberate, distinctive visual identity rather than a generic e-reader look.

## 1. Visual identity

### Palette

Avoid the generic SaaS blue/purple look. Direction: illustrated classic literature, not a productivity app. Never pure `#000`/`#FFF` for base surfaces or text.

| Token | Light mode | Dark mode | Usage |
|---|---|---|---|
| Base/paper | Warm cream (`#F7F1E6`-ish) | Deep ink-navy (`#14131F`-ish) | Page background |
| Text | Warm near-black ink | Warm off-white | Body text |
| Primary accent | Bold vermillion | Same hue, adjusted for dark-mode contrast | Primary actions, active nav, "Abridged Edition" tag |
| Secondary accent | Golden ochre | Same hue, adjusted for dark-mode contrast | Portrait rings, badges, secondary highlights |

Exact hex values and contrast-ratio verification (WCAG AA minimum for text) happen during implementation, not in this spec.

### Typography

- **Reading body text** (the abridged chapter text itself): a literary serif — Source Serif 4 or Lora. Comfortable for long-form reading, signals "this is still a book."
- **UI chrome** (nav, buttons, headings, labels): a bold, characterful sans with real personality — e.g. Space Grotesk or Archivo. Explicitly not default Inter, which reads as templated.

## 2. Page treatments

### Library (`app/(reader)/library/page.tsx`)

Currently a plain vertical `<ul>` of links. Redesign as a responsive grid of **typographic poster cards** — one per book:
- No real cover-art illustrations exist yet, so each card is a bold, colored panel (accent color deterministically derived from the book's id/title, so it's stable but varies across the shelf) with large serif title type, author in the bold sans, and the "Abridged Edition" badge.
- Empty state (zero published books — our actual current state): a friendly illustrated-feeling empty message, not a bare empty list.

### Reading view (`app/(reader)/books/[bookId]/read/[chunkId]/page.tsx`)

The core experience — stays calm and focused, not maximalist:
- Warm paper background, comfortable serif type, generous line-height and margins.
- Slim accent-colored (vermillion) progress bar indicating position in the book.
- "Abridged Edition" label kept subtle (small, uppercase, muted).
- Bold vermillion "Next" button.
- No illustration-reveal UI — scene illustrations are deferred post-MVP (see `docs/implementationPlan.md` Global Constraints); this page only handles text + navigation.

### Character list (`app/(reader)/books/[bookId]/characters/page.tsx`)

Currently a plain vertical list. This is the one place actual AI-generated art (portraits) appears in MVP, so it should showcase them:
- Grid of character cards, not a list.
- Larger circular portraits with an ochre ring.
- Name in bold sans, description in smaller serif below.
- Loading state: pulsing skeleton cards in the accent palette (not a generic spinner) while `/api/characters` resolves.

## 3. Shared components, navigation, and states

**Navigation shell**: persistent top bar — wordmark in the bold sans, dark-mode toggle, link back to Library. No heavy sidebar; mobile-first, since the target audience reads primarily on phones. Book-scoped pages (reading view, character list) get a lightweight tab pair ("Read" / "Characters") for one-tap switching between the two per-book views.

**Dark mode**: implemented via CSS variables (shadcn's standard token approach: `--background`, `--foreground`, `--primary`, etc.), toggled via a switch, `prefers-color-scheme`-aware by default, persisted (cookie or localStorage). `:root[data-theme]` overrides win in both directions, consistent with this environment's existing artifact/dataviz theming conventions.

**Component approach**: shadcn/ui as the base for interactive primitives (buttons, cards, toggles, skeletons) — unstyled by default, so fully re-themeable to the palette/type above rather than fighting a pre-baked look. Components are copied into the repo and owned directly, not pulled in as an opaque dependency.

**Loading/empty states**: covered per-page above (library empty state, character-list skeleton). No other async states currently exist on these 3 pages.

## Testing / verification approach

This repo has no visual-regression tooling. As with every phase so far, verification is: run the dev server, load the actual pages, and check rendered output — now via Chrome DevTools MCP (real browser navigation, console-message checks, accessibility-tree snapshots, and screenshots) rather than just `curl`, since this is UI work. Check both light and dark mode, and both mobile and desktop viewport widths, given the mobile-first audience. Existing Vitest coverage for the API routes underneath these pages (`/api/characters`, `/api/progress`, illustrations route) is unaffected by this visual redesign and stays as-is.

## Out of scope

- New pages or features (this is a redesign of the 3 existing pages only).
- Scene-illustration UI (deferred post-MVP, tracked separately).
- Exact hex values, spacing scale numbers, and shadcn theme-token wiring — implementation-time detail, not a spec-time decision.
- Auth/login UI (no login flow exists yet in this repo as of this writing).

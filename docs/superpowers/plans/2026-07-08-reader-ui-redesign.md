# Reader App Visual Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Apply the approved visual design (`docs/superpowers/specs/2026-07-08-reader-ui-design.md`) to the 3 existing reader-app pages (library, reading view, character list) — no new pages or features.

**Architecture:** shadcn/ui (Base UI primitives, `base-nova` style) as a fully re-themed component base, with a custom color/typography token system defined in `app/globals.css`. A shared `app/(reader)/layout.tsx` adds a nav shell (wordmark + dark-mode toggle) around all 3 pages. Each page is redesigned in place; two new presentational components (`BookCard`, `CharacterCard`) are extracted since they're used in a grid/list context.

**Tech Stack:** Next.js 16 (App Router) + Tailwind CSS v4 (CSS-first `@theme` config, no `tailwind.config.ts`) + shadcn/ui (Base UI primitives) + `next-themes` for dark mode + `next/font/google` (Source Serif 4, Space Grotesk).

## Global Constraints

- Never use pure `#000000`/`#FFFFFF` for base surfaces or text (design spec §1) — this plan's exact tokens already satisfy this; don't introduce new ad-hoc colors that violate it.
- Reading body text (the abridged chapter text) uses the serif font (`font-serif` → Source Serif 4). UI chrome (nav, buttons, headings, labels) uses the sans font (`font-sans` → Space Grotesk). Never default to system-ui/Arial for either (design spec §1).
- Dark mode must work from the start, not be deferred (design spec §3).
- shadcn components are copied into the repo (`components/ui/*`) and owned directly — never add a component via any mechanism that hides its source (design spec §3).
- No new pages or features. This plan only restyles `app/(reader)/library/page.tsx`, `app/(reader)/books/[bookId]/read/[chunkId]/page.tsx`, and `app/(reader)/books/[bookId]/characters/page.tsx` (design spec, "Out of scope").
- No scene-illustration UI. Do not reintroduce an "Illustrate this scene" button, `IllustrationOverlay`, or any illustration fetch in the reading view — that feature is deferred post-MVP (`docs/implementationPlan.md` Global Constraints, 2026-07-06 entry).
- Mobile-first: verify every page at a mobile viewport width, not just desktop (design spec §"Testing").
- This repo has no visual-regression tooling. Verification is: run the dev server, load the real page via Chrome DevTools MCP (navigate + console-message check + screenshot or accessibility snapshot), in both light and dark mode. `curl` alone is not sufficient verification for a UI task.

---

### Task 1: Initialize shadcn/ui and design tokens

**Files:**
- Created: `components.json`
- Created: `lib/utils.ts`
- Created: `components/ui/button.tsx`, `components/ui/card.tsx`, `components/ui/badge.tsx`, `components/ui/skeleton.tsx`, `components/ui/avatar.tsx`
- Modified: `app/globals.css`
- Modified: `package.json`, `package-lock.json`

**Interfaces:**
- Produces: the full shadcn token set (`--color-background`, `--color-foreground`, `--color-card`, `--color-card-foreground`, `--color-popover`, `--color-popover-foreground`, `--color-primary`, `--color-primary-foreground`, `--color-secondary`, `--color-secondary-foreground`, `--color-muted`, `--color-muted-foreground`, `--color-accent`, `--color-accent-foreground`, `--color-destructive`, `--color-border`, `--color-input`, `--color-ring`) plus `Button`, `Card`/`CardHeader`/`CardTitle`/`CardDescription`/`CardContent`/`CardFooter`/`CardAction`, `Badge`, `Skeleton`, `Avatar`/`AvatarImage`/`AvatarFallback` — consumed by every later task.

**STATUS: Already complete** (done during plan research, since `npx shadcn@latest init -d` doesn't work in this environment — see below — and the workaround needed live verification against the real registry rather than guesswork). Steps and their actual results are recorded below for reference; nothing to redo.

- [x] **Step 1: Attempt standard init, discover the environment blocker**

Run: `npx shadcn@latest init -d`

Expected (per shadcn docs): non-interactive init completes, writing `components.json`, `lib/utils.ts`, and base tokens into `app/globals.css`.

**Actual:** fails after writing `components.json`, at the "Installing dependencies" step:
```
Command failed with exit code 1: npm install clsx tailwind-merge "shadcn@latest" class-variance-authority tw-animate-css "@base-ui/react" lucide-react
npm error code EALLOWSCRIPTS
npm error --allow-scripts is not allowed in project-scoped installs. Add the entries to the "allowScripts" field in package.json, or to .npmrc, instead.
```
This project's `.npmrc` contains `allow-scripts=@anthropic-ai/claude-code` (an intentional security restriction, not something to casually relax). `shadcn init`'s internal `npm install` step unconditionally requests `--allow-scripts` for every package it installs, which this `.npmrc` blocks. This is **not fixed by pre-installing `shadcn` as a devDependency first** — retried with `npm install -D shadcn` done beforehand, and `init -d -f` still fails the same way (it always re-installs `shadcn@latest` itself as part of running, and that specific `npm install` call is what trips `EALLOWSCRIPTS`).

Also notable, confirmed live against the real registry (not assumed from older references): the current default style is `"base-nova"` on **Base UI** (`@base-ui/react`) — not `"new-york"` on Radix, which is what most existing shadcn documentation/skills describe as the default.

- [x] **Step 2: Work around the blocker — install dependencies without the forced flag**

Run:
```bash
npm install clsx tailwind-merge class-variance-authority tw-animate-css @base-ui/react lucide-react
```

Expected: succeeds with only the pre-existing `allow-scripts` warning (for unrelated packages: `@google/genai`, `esbuild`, `protobufjs`, `sharp`, `unrs-resolver`) — a warning, not a failure, since this is a plain `npm install` without the CLI forcing `--allow-scripts`.

**Actual:** succeeded exactly as expected. `package.json` now lists `@base-ui/react`, `class-variance-authority`, `clsx`, `lucide-react`, `tailwind-merge`, `tw-animate-css` as dependencies.

- [x] **Step 3: Hand-write `components.json`**

Since `init` wrote this file successfully before failing on the later step, its content is already correct and didn't need rewriting:

```json
{
  "$schema": "https://ui.shadcn.com/schema.json",
  "style": "base-nova",
  "rsc": true,
  "tsx": true,
  "tailwind": {
    "config": "",
    "css": "app/globals.css",
    "baseColor": "neutral",
    "cssVariables": true,
    "prefix": ""
  },
  "iconLibrary": "lucide",
  "rtl": false,
  "aliases": {
    "components": "@/components",
    "utils": "@/lib/utils",
    "ui": "@/components/ui",
    "lib": "@/lib",
    "hooks": "@/hooks"
  },
  "menuColor": "default",
  "menuAccent": "subtle",
  "registries": {}
}
```

**Actual:** file already present with exactly this content (written by the Step 1 attempt before it failed).

- [x] **Step 4: Hand-write `lib/utils.ts`**

```typescript
// lib/utils.ts
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
```

**Actual:** created exactly as above. Needed because `init` never reached the step that writes this file.

- [x] **Step 5: Add components via `shadcn add` (does not hit the same wall)**

Run:
```bash
npx shadcn@latest add button card badge skeleton avatar
```

Expected: creates `components/ui/button.tsx`, `card.tsx`, `badge.tsx`, `skeleton.tsx`, `avatar.tsx`.

**Actual:** succeeded on the first try — `add` does not trigger the same forced self-reinstall that `init` does. All 5 files created. Confirmed live: `Avatar` has a working `size?: "default" | "sm" | "lg"` prop (a previously-documented "Avatar has no size prop" limitation no longer applies to this version); `Button` and `Badge` compose via Base UI's `render` prop (not Radix's `asChild`) — e.g. `<Button render={<Link href="/x">Next</Link>} />`, not `<Button asChild><Link>...</Link></Button>`.

- [x] **Step 6: Write the design tokens into `app/globals.css`**

```css
@import "tailwindcss";
@import "tw-animate-css";

@custom-variant dark (&:is(.dark *));

:root {
  --radius: 0.75rem;

  --background: #F7F1E6;
  --foreground: #241F17;
  --card: #FFFBF3;
  --card-foreground: #241F17;
  --popover: #FFFBF3;
  --popover-foreground: #241F17;
  --primary: #E1522A;
  --primary-foreground: #FFF7F0;
  --secondary: #C99A2E;
  --secondary-foreground: #241F17;
  --muted: #EDE4D3;
  --muted-foreground: #6B6152;
  --accent: #E9D9AE;
  --accent-foreground: #241F17;
  --destructive: #B33A3A;
  --border: #DDD0B8;
  --input: #DDD0B8;
  --ring: #E1522A;
}

.dark {
  --background: #14131F;
  --foreground: #F2ECE0;
  --card: #1D1B2B;
  --card-foreground: #F2ECE0;
  --popover: #1D1B2B;
  --popover-foreground: #F2ECE0;
  --primary: #F16B45;
  --primary-foreground: #14131F;
  --secondary: #E0B255;
  --secondary-foreground: #14131F;
  --muted: #26243A;
  --muted-foreground: #A39FBD;
  --accent: #3A3752;
  --accent-foreground: #F2ECE0;
  --destructive: #E05C5C;
  --border: #322F47;
  --input: #322F47;
  --ring: #F16B45;
}

@theme inline {
  --radius-sm: calc(var(--radius) * 0.75);
  --radius-md: calc(var(--radius) * 0.875);
  --radius-lg: var(--radius);
  --radius-xl: calc(var(--radius) * 1.5);

  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-popover: var(--popover);
  --color-popover-foreground: var(--popover-foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-secondary: var(--secondary);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-accent: var(--accent);
  --color-accent-foreground: var(--accent-foreground);
  --color-destructive: var(--destructive);
  --color-border: var(--border);
  --color-input: var(--input);
  --color-ring: var(--ring);

  --font-sans: "Space Grotesk", ui-sans-serif, system-ui, sans-serif;
  --font-serif: "Source Serif 4", Georgia, serif;
}

body {
  background: var(--color-background);
  color: var(--color-foreground);
}
```

Note: `--font-sans`/`--font-serif` reference literal font-family names, not `var(--font-xxx)` — Tailwind v4's `@theme inline` resolves at parse time, so referencing a `next/font`-injected runtime CSS variable there doesn't work. Task 2 wires the actual `next/font/google` loaders; the literal names here must match what those loaders produce.

**Actual:** written exactly as above. Verified live via dev server + Chrome DevTools: no console errors, no PostCSS/Tailwind compile errors, and a screenshot of `/library` confirmed the warm cream background (`#F7F1E6`) and warm ink text (`#241F17`) render correctly.

- [x] **Step 7: Verify and commit**

Run: `npx tsc --noEmit -p .` — Expected: no errors.
Run: `npx vitest run` — Expected: all existing tests still pass (unrelated to this change).

```bash
git add components.json lib/utils.ts components/ui app/globals.css package.json package-lock.json
git commit -m "feat: initialize shadcn/ui and design tokens (Task 1 of reader UI design)"
```

**Actual:** tsc clean, vitest 14 files/29 tests passed. Committed as `4f8da59`.

---

### Task 2: Load fonts and wire dark mode via next-themes

**Files:**
- Modify: `app/layout.tsx`
- Create: `components/theme-provider.tsx`
- Test: none (visual/manual verification only, consistent with how this repo has verified UI work in Phases 7-9)

**Interfaces:**
- Consumes: `--font-sans`/`--font-serif` literal names from Task 1's `globals.css` (must match the font names loaded here exactly: "Space Grotesk", "Source Serif 4").
- Produces: `ThemeProvider` (default export from `components/theme-provider.tsx`) — consumed by Task 3's `ThemeToggle`. Global `.dark` class toggling on `<html>` — consumed implicitly by every `dark:`-variant class used in later tasks.

- [x] **Step 1: Install next-themes**

```bash
npm install next-themes
```

- [x] **Step 2: Create the client-component theme provider wrapper**

next-themes' `ThemeProvider` must run in a Client Component; `app/layout.tsx` is a Server Component, so it needs a thin wrapper:

```typescript
// components/theme-provider.tsx
'use client';
import { ThemeProvider as NextThemesProvider } from 'next-themes';
import type { ComponentProps } from 'react';

export function ThemeProvider({ children, ...props }: ComponentProps<typeof NextThemesProvider>) {
  return <NextThemesProvider {...props}>{children}</NextThemesProvider>;
}
```

- [x] **Step 3: Rewrite `app/layout.tsx`**

```typescript
// app/layout.tsx
import type { Metadata } from 'next';
import { Source_Serif_4, Space_Grotesk } from 'next/font/google';
import { ThemeProvider } from '@/components/theme-provider';
import './globals.css';

const sourceSerif = Source_Serif_4({
  variable: '--font-source-serif',
  subsets: ['latin'],
});

const spaceGrotesk = Space_Grotesk({
  variable: '--font-space-grotesk',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'ReadGrafX',
  description: 'Illustrated classic literature, abridged.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${sourceSerif.variable} ${spaceGrotesk.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
```

`suppressHydrationWarning` on `<html>` is required with next-themes: it injects the resolved theme class before React hydrates, which would otherwise produce a hydration mismatch warning.

- [x] **Step 4: Verify fonts and dark-mode wiring compile and render**

Run: `npm run dev` (or confirm it's already running).

Using Chrome DevTools MCP: navigate to `http://localhost:3000/library`, then:
- Run `list_console_messages` — expected: no errors (no "Fast Refresh" crash, no font-loading warnings).
- Run `take_screenshot` — expected: heading text now renders in Space Grotesk (a distinct geometric sans, not the browser default), not Arial/system-ui.
- Evaluate `document.documentElement.classList.contains('dark')` is initially absent/present matching system preference (no manual toggle exists yet — that's Task 3).

- [x] **Step 5: Commit**

```bash
git add app/layout.tsx components/theme-provider.tsx package.json package-lock.json
git commit -m "feat: load reader app fonts and wire next-themes dark mode"
```

**Actual:** implemented as specified. Committed as `47ef94c`. Task-reviewed clean (spec ✅, approved) — one ⚠️ noted and resolved: this brief's own Interfaces section said "default export" for `ThemeProvider` while its own code sample used a named export; the code (named export) is correct and consistent with how `app/layout.tsx` imports it, the prose was the error. Full report: `.superpowers/sdd/task-2-report.md`.

---

### Task 3: Navigation shell with dark-mode toggle

**Files:**
- Create: `components/reader/ThemeToggle.tsx`
- Create: `app/(reader)/layout.tsx`

**Interfaces:**
- Consumes: `ThemeProvider` context from Task 2 (via `next-themes`' `useTheme` hook), `Button` from Task 1.
- Produces: a persistent nav bar wrapping all 3 reader pages (library, reading view, character list) — no interface consumed by later tasks beyond "the pages render inside this layout automatically" (Next.js route-group layout behavior).

- [x] **Step 1: Create the theme toggle**

```typescript
// components/reader/ThemeToggle.tsx
'use client';
import { useEffect, useState } from 'react';
import { useTheme } from 'next-themes';
import { Sun, Moon } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  if (!mounted) {
    return <Button variant="ghost" size="icon" aria-label="Toggle theme" />;
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Toggle theme"
      onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
    >
      {resolvedTheme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </Button>
  );
}
```

The `mounted` guard is required: `resolvedTheme` is unknown during server render and the first client render (to avoid hydration mismatch), so the button renders empty until mounted, then shows the correct icon.

- [x] **Step 2: Create the route-group layout (nav shell)**

```typescript
// app/(reader)/layout.tsx
import Link from 'next/link';
import { ThemeToggle } from '@/components/reader/ThemeToggle';

export default function ReaderLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-full">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-4">
          <Link href="/library" className="font-sans text-lg font-bold">
            ReadGrafX
          </Link>
          <ThemeToggle />
        </div>
      </header>
      {children}
    </div>
  );
}
```

This file didn't exist before — `app/(reader)/library`, `app/(reader)/books/[bookId]/read/[chunkId]`, and `app/(reader)/books/[bookId]/characters` all sat directly under the root layout with no shared chrome. Creating this route-group layout adds the nav bar to all three automatically, with no changes needed to the three page files for this task.

- [x] **Step 3: Verify in browser**

Using Chrome DevTools MCP: navigate to `http://localhost:3000/library`.
- Take a snapshot — expected: a header containing "ReadGrafX" (linking to `/library`) and a theme-toggle icon button, above the existing "Library" heading.
- Click the theme toggle (use its `uid` from the snapshot) — expected: page background/text flips between the light and dark token values from Task 1 (cream↔ink-navy). Take a screenshot to confirm visually.
- Reload the page — expected: the chosen theme persists (next-themes stores it in `localStorage` by default).
- Navigate to `/books/<any-id>/read/<any-id>` and `/books/<any-id>/characters` (fake IDs are fine — same 401/500-without-crash behavior as prior phases) — expected: nav bar appears on both, confirming the route-group layout applies repo-wide to all book-scoped pages too.

- [x] **Step 4: Commit**

```bash
git add components/reader/ThemeToggle.tsx "app/(reader)/layout.tsx"
git commit -m "feat: add navigation shell with dark-mode toggle"
```

**Actual:** implemented as specified. Committed as `d0959d6`. Task-reviewed clean (spec ✅, approved). Full report: `.superpowers/sdd/task-3-report.md`.

---

### Task 4: Library page redesign

**Files:**
- Create: `components/reader/BookCard.tsx`
- Modify: `app/(reader)/library/page.tsx`

**Interfaces:**
- Consumes: `Badge` from Task 1.
- Produces: `BookCard({ id, title, author }: { id: string; title: string; author: string })` — a presentational component, not consumed elsewhere in this plan, but is the pattern Task 5's `CharacterCard` follows.

- [x] **Step 1: Create the poster-card component**

No real cover-art illustrations exist yet (scene illustrations are deferred, see Global Constraints), so each card gets a bold, deterministically-colored panel instead of an image — the accent color is derived from the book's id so it's stable across reloads but varies across the shelf.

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

export function BookCard({ id, title, author }: { id: string; title: string; author: string }) {
  const { bg, fg } = posterColorForId(id);
  return (
    <Link
      href={`/books/${id}`}
      className="block rounded-xl p-6 transition-transform hover:-translate-y-1"
      style={{ backgroundColor: bg, color: fg }}
    >
      <Badge variant="secondary" className="mb-4">
        Abridged Edition
      </Badge>
      <div className="font-serif text-2xl font-semibold leading-tight">{title}</div>
      <div className="mt-2 font-sans text-sm opacity-80">{author}</div>
    </Link>
  );
}
```

- [x] **Step 2: Redesign the library page**

```typescript
// app/(reader)/library/page.tsx
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { BookCard } from '@/components/reader/BookCard';

export default async function LibraryPage() {
  const supabase = await getSupabaseServerClient();
  const { data: books } = await supabase.from('books').select('id, title, author').eq('is_published', true).order('title');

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
          <BookCard key={book.id} id={book.id} title={book.title} author={book.author} />
        ))}
      </div>
    </main>
  );
}
```

- [x] **Step 3: Verify in browser**

Using Chrome DevTools MCP: navigate to `http://localhost:3000/library`.
- No books are published yet (real current state), so expect the empty-state message, not a card grid. Take a screenshot to confirm it reads as an intentional empty state, not a blank page.
- Resize to a mobile width (`resize_page` to e.g. 390x844) and screenshot again — expected: the empty-state text stays centered and readable, no horizontal overflow.
- Toggle dark mode (via the nav bar from Task 3) and screenshot again — expected: empty-state text remains legible against the dark background.
- `list_console_messages` — expected: no errors.

Since there are 0 published books, the card grid itself (colors, hover transform, badge) can't be visually verified against real data yet — carried into Phase 6 QA once a book is actually published, same limitation noted in Phases 7-9.

- [x] **Step 4: Commit**

```bash
git add components/reader/BookCard.tsx "app/(reader)/library/page.tsx"
git commit -m "feat: redesign library page as a poster-card grid"
```

**Actual:** implemented as specified. Committed as `6e65406`. Task-reviewed clean (spec ✅, approved) — deterministic hash-to-color mapping and the zero-books empty-state branch both verified directly. Full report: `.superpowers/sdd/task-4-report.md`.

---

### Task 5: Reading view redesign

**Files:**
- Modify: `app/(reader)/books/[bookId]/read/[chunkId]/page.tsx`

**Interfaces:**
- Consumes: `Button` from Task 1.
- Produces: no new exports (page component only).

- [x] **Step 1: Redesign the reading page**

Adds a progress bar (requires fetching the book's total chunk count, which the page didn't previously query), restyles the "Abridged Edition" label and body text with the design tokens, and replaces the plain `<Link>` with a themed `Button`. Per Global Constraints, this does **not** reintroduce any illustration-related UI.

```typescript
// app/(reader)/books/[bookId]/read/[chunkId]/page.tsx
import { getSupabaseServerClient } from '@/lib/supabase/server';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

export default async function ReadPage({ params }: { params: Promise<{ bookId: string; chunkId: string }> }) {
  const { bookId, chunkId } = await params;
  const supabase = await getSupabaseServerClient();

  const { data: chunk } = await supabase.from('chunks').select('*').eq('id', chunkId).single();
  const { data: nextChunk } = await supabase
    .from('chunks')
    .select('id')
    .eq('book_id', bookId)
    .gt('order_index', chunk!.order_index)
    .order('order_index')
    .limit(1)
    .maybeSingle();
  const { count: totalChunks } = await supabase
    .from('chunks')
    .select('id', { count: 'exact', head: true })
    .eq('book_id', bookId);

  const progressPct = totalChunks && totalChunks > 1 ? Math.round((chunk!.order_index / (totalChunks - 1)) * 100) : 0;

  return (
    <main className="mx-auto max-w-xl p-6">
      <div className="mb-6 h-1.5 w-full rounded-full bg-muted">
        <div className="h-1.5 rounded-full bg-primary transition-all" style={{ width: `${progressPct}%` }} />
      </div>
      <p className="mb-4 font-sans text-xs uppercase tracking-wide text-muted-foreground">Abridged Edition</p>
      <p className="font-serif text-lg leading-relaxed">{chunk!.abridged_text}</p>
      {nextChunk && (
        <Button className="mt-6" render={<Link href={`/books/${bookId}/read/${nextChunk.id}`}>Next</Link>} />
      )}
    </main>
  );
}
```

Note: this `Button` uses Base UI's `render` prop (a `ReactElement`) to render as the `Link`, not Radix's `asChild` pattern — confirmed against the installed `@base-ui/react` types in Task 1. `<Button asChild><Link>...</Link></Button>` would be a type error here.

- [x] **Step 2: Run typecheck**

Run: `npx tsc --noEmit -p .`
Expected: no errors. This is the step that would catch a `render`/`asChild` mistake.

- [x] **Step 3: Verify in browser**

Using Chrome DevTools MCP: navigate to `http://localhost:3000/books/c5177699-a178-4165-b158-6ae80e100781/read/f3b2a256-033b-4acb-8caf-fac11c71c160` (a real Yellow Wallpaper book/chunk id from the earlier pipeline run).
- This book is **not published** (`is_published = false`), so RLS blocks the anon-key server client from reading it (same as every prior verification of this page in Phases 7-9) — expected: still a 500, not a crash of the dev server itself. Confirm via `list_console_messages` / navigating `/library` immediately after and getting 200, same technique as before.
- Since real content can't render until a book is published, this task's visual check is necessarily partial — carried into Phase 6 QA. Do not attempt to force-publish a book to work around this.

- [x] **Step 4: Commit**

```bash
git add "app/(reader)/books/[bookId]/read/[chunkId]/page.tsx"
git commit -m "feat: redesign reading view with progress bar and design tokens"
```

**Actual:** implemented as specified. Committed as `5f5cb86`. Task-reviewed clean (spec ✅, approved) — reviewer specifically confirmed no reintroduced illustration UI and correct Base UI `render`-prop usage (not `asChild`). Full report: `.superpowers/sdd/task-5-report.md`.

---

### Task 6: Character list redesign

**Files:**
- Create: `components/reader/CharacterCard.tsx`
- Modify: `app/(reader)/books/[bookId]/characters/page.tsx`

**Interfaces:**
- Consumes: `Avatar`/`AvatarImage`/`AvatarFallback`, `Skeleton` from Task 1.
- Produces: `CharacterCard({ name, description, portraitUrl }: { name: string; description: string; portraitUrl: string | null })` — not consumed elsewhere in this plan.

- [x] **Step 1: Create the character card component**

```typescript
// components/reader/CharacterCard.tsx
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';

export function CharacterCard({
  name,
  description,
  portraitUrl,
}: {
  name: string;
  description: string;
  portraitUrl: string | null;
}) {
  return (
    <div className="flex gap-4 rounded-xl border border-border bg-card p-4">
      <div className="shrink-0 rounded-full ring-2 ring-secondary ring-offset-2 ring-offset-card">
        <Avatar className="size-16">
          {portraitUrl && <AvatarImage src={portraitUrl} alt={name} />}
          <AvatarFallback>{name.slice(0, 2).toUpperCase()}</AvatarFallback>
        </Avatar>
      </div>
      <div>
        <div className="font-sans font-semibold">{name}</div>
        <div className="mt-1 font-serif text-sm text-muted-foreground">{description}</div>
      </div>
    </div>
  );
}
```

The ochre ring is applied via a wrapping `div` (`ring-secondary`) rather than overriding `Avatar`'s own internal border styling, since `Avatar`'s pseudo-element border isn't designed to be recolored per-instance.

- [x] **Step 2: Redesign the characters page with a loading skeleton and card grid**

```typescript
// app/(reader)/books/[bookId]/characters/page.tsx
'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { CharacterCard } from '@/components/reader/CharacterCard';
import { Skeleton } from '@/components/ui/skeleton';

type Character = { id: string; name: string; description: string; portraitUrl: string | null };

export default function CharactersPage() {
  const { bookId } = useParams<{ bookId: string }>();
  const [characters, setCharacters] = useState<Character[] | null>(null);

  useEffect(() => {
    setCharacters(null);
    fetch(`/api/characters?bookId=${bookId}`).then(r => r.json()).then(data => setCharacters(data.characters ?? []));
  }, [bookId]);

  return (
    <main className="mx-auto max-w-2xl p-6">
      <h1 className="mb-6 font-serif text-2xl font-semibold">Characters (met so far)</h1>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {characters === null
          ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)
          : characters.map(c => <CharacterCard key={c.id} name={c.name} description={c.description} portraitUrl={c.portraitUrl} />)}
      </div>
    </main>
  );
}
```

`characters` is now `Character[] | null` instead of defaulting to `[]`, so the skeleton renders during the fetch (`null`) and switches to the real grid (or an empty grid) once resolved — this preserves the `data.characters ?? []` guard from the earlier security-review fix (Task 9.1), just moved to the point where state is actually set after a successful fetch.

- [x] **Step 3: Run typecheck and existing tests**

Run: `npx tsc --noEmit -p .` — Expected: no errors.
Run: `npx vitest run tests/app/characters.test.ts` — Expected: PASS (this test exercises the `/api/characters` route directly, not this page component, so it's unaffected by this UI change).

- [x] **Step 4: Verify in browser**

Using Chrome DevTools MCP: navigate to `http://localhost:3000/books/c5177699-a178-4165-b158-6ae80e100781/characters`.
- Immediately take a snapshot — expected: 4 pulsing skeleton placeholders in a grid, not a spinner or blank page.
- Wait briefly (`wait_for` on the heading, or a short poll), then take another snapshot — expected: the fetch resolves to a 401 (no authenticated session, same as Phase 9's verification), `characters` becomes `[]`, and the grid renders empty (zero cards, no skeletons, no crash).
- `list_console_messages` — expected: the expected 401 network log only, no `Uncaught TypeError` (this exact regression was the Phase 9 finding — confirm it's still fixed after this rewrite).
- Toggle dark mode — expected: skeleton and card borders remain visible against the dark background (not invisible due to a missing dark-mode token).

- [x] **Step 5: Commit**

```bash
git add components/reader/CharacterCard.tsx "app/(reader)/books/[bookId]/characters/page.tsx"
git commit -m "feat: redesign character list with card grid and skeleton loading state"
```

**Actual:** implemented as specified. Committed as `94990aa`. Task-reviewed clean (spec ✅, approved) — reviewer specifically re-verified the `data.characters ?? []` regression guard from the earlier Phase 9 security/crash fix is preserved under the new `Character[] | null` loading-state type, and confirmed `tests/app/characters.test.ts` was correctly left untouched. Full report: `.superpowers/sdd/task-6-report.md`.

---

## Final whole-branch review

Dispatched per `superpowers:subagent-driven-development` after all 6 tasks were individually reviewed and approved. Range reviewed: `66fc2cd..94990aa` (7 commits).

**Verdict: Ready to merge — with fixes.** No Critical or Important code-quality issues; typecheck and full test suite (14 files/29 tests) confirmed clean across the whole range; no cross-task regressions; security-sensitive surface (`/api/characters`, `/api/progress`, `lib/supabase/**`) confirmed untouched.

**One Important finding, fixed:** the approved design spec (§3) required a "Read"/"Characters" tab pair on book-scoped pages for one-tap switching between the reading view and character list. This plan (written by the same author as the spec) silently dropped that requirement — no task's brief included it, so all 6 per-task reviews came back clean while an approved-spec feature was never built. This is exactly the class of gap a whole-branch review exists to catch: each task matched *its own scoped brief* correctly, but the brief set was incomplete relative to the spec.

**Fix:** `app/(reader)/books/[bookId]/layout.tsx` (new file, pure addition — no modification to any already-reviewed page). Resolves the "Read" tab's target via a product decision made explicitly for this fix (asked and answered mid-review, since it wasn't covered by the original spec/plan): resume the reader's last `reading_progress` position if authenticated and a row exists for this book; otherwise link to the book's first chunk by `order_index`. Unauthenticated visitors still get a working "Read" link, since reading itself isn't auth-gated in this app (only `reading_progress`/`characters` are). Committed as `a50007c`, task-reviewed clean (spec ✅, approved) — reviewer traced the fallback chain against the real schema/RLS policies and confirmed the two already-approved pages are byte-for-byte unchanged. Full reports: `.superpowers/sdd/fix-tab-pair-report.md`; ledger: `.superpowers/sdd/progress.md`.

**Minor findings from the whole-branch review, not acted on — carried to Phase 6 QA:**
- Page `<h1>` headings use `font-serif`, which contradicts this plan's own Global Constraints wording (which lists "headings" under the sans/chrome rule) — an inconsistency in this plan document itself (constraint text vs. its own code samples), not a code defect. The serif treatment reads as an intentional literary choice and is applied consistently across both pages; left as-is.
- The pre-existing `chunk!` non-null-assertion crash on a null chunk (`app/(reader)/books/[bookId]/read/[chunkId]/page.tsx`) predates this whole redesign and remains a latent 500 on a bad/cross-book `chunkId` once books are published.
- Dead `--font-source-serif`/`--font-space-grotesk` CSS custom properties in `app/layout.tsx` (harmless — `next/font`'s literal-family-name `@font-face` makes them unnecessary; `globals.css` already uses the literal names instead).
- The "Abridged Edition" badge (ochre, `bg-secondary`) can visually blend into a `BookCard` poster when that card's hash-selected color also happens to be ochre — low impact, unverifiable until a book is actually published.

## Post-review manual testing found two more real gaps (fixed, commit `6508b68`)

The Yellow Wallpaper book was temporarily published (`is_published = true`) for local visual testing — the first time any of this redesign's code ran against real, populated data end-to-end. Every prior review (all 6 tasks + the whole-branch review) happened against an unpublished book, so two defects were structurally invisible to them:

1. **Base UI console error on the reading view's "Next" button.** `Button`'s `render` prop defaulted to `nativeButton={true}`, but the rendered element was a `<Link>` (an `<a>`, not a `<button>`) — Base UI logged an accessibility warning about lost native button semantics. Never caught because the button only renders when `nextChunk` is truthy, which requires a real, published book with a real next chunk — every prior check hit the unpublished-book 500 before reaching that line. Fixed with `nativeButton={false}`, per Base UI's own documented API for this exact case.
2. **The Read/Characters tab pair (from the whole-branch-review fix, `a50007c`) was practically undiscoverable** — plain unstyled text links, no button/pill affordance, no hover treatment beyond a text-color change. The whole-branch reviewer flagged the lack of active-tab styling as a cosmetic Minor note; live use surfaced it as a real "I can't find this" usability failure, not a cosmetic one. Restyled as a pill-shaped segmented control (`bg-muted` container, rounded inner links, `hover:bg-card`).

Both fixed directly (small, well-understood, low-risk changes) rather than routed through another subagent review cycle, since they were found via live human use rather than a scoped task. `is_published` was temporarily set `true` on this book for this testing session only and needs to be flipped back to `false` once testing is done — this book is not actually ready for real users (only chunks/characters/one test portrait exist, portrait generation for the rest is still blocked on the OpenAI billing limit).

---

## Deferred to Phase 6 QA (not part of this plan)

- Full visual verification of the library card grid, reading view progress bar with real content, populated character cards, and the new Read/Characters tab pair's "resume progress" link — all blocked on a book actually reaching `is_published = true`, which is blocked on the OpenAI billing limit (portraits) per current project state. Do not force-publish a book to work around this.
- The four Minor findings listed above under "Final whole-branch review."

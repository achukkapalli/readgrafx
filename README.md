# ReadGrafX

A reading companion for public-domain classics: faithful, essence-preserving **abridgments** of books from Project Gutenberg / Standard Ebooks, paired with a **character list** (real portraits, sourced from Openverse's public-domain/CC0 image archive) and lightweight **reading progress tracking**.

The full product framing — problem statement, MVP scope, long-term vision, success metrics — lives in [`docs/ReadGrafX_Product_Context.md`](docs/ReadGrafX_Product_Context.md). This README covers running and understanding the codebase.

## How it's put together

Two systems share one Supabase database:

- **`app/`** — the Next.js reader app end users interact with (library, book overview, per-chapter reading view, character list). Uses the Supabase **anon** key, reads-only against published books (RLS-enforced).
- **`pipeline/`** — offline, CLI-only content pipeline (ingest → abridge → chunk → extract characters → source images) run locally per book, before that book is visible to any reader. Uses the Supabase **service-role** key and calls paid/rate-limited APIs (Groq for text, Openverse for images). Never imported by `app/` — kept in a separate top-level directory on purpose.

Full architecture — schema, API surface, pipeline step order — is in [`docs/architecture.md`](docs/architecture.md).

## Getting started

Requires Node 20+ and a Supabase project.

```bash
npm install
cp .env.local.example .env.local   # then fill in the values below
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) — it redirects to `/library`.

### Environment variables

Only two are needed to run the **app**:

| Variable | Used by |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `lib/supabase/client.ts`, `lib/supabase/server.ts` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | same |

The rest of `.env.local.example` (`SUPABASE_SERVICE_ROLE_KEY`, `GROQ_API_KEY`, `IMAGE_API_KEY`, `IMAGE_PROVIDER`) is only needed to run the **pipeline** locally (`pipeline/run.ts` and friends) — never required for `npm run dev`/`build`, and should never be set on a deployed environment.

## Scripts

```bash
npm run dev      # start the dev server (Turbopack)
npm run build    # production build
npm run start    # run a production build locally
npm run lint     # eslint
npx vitest run   # test suite (pipeline + app, fixture-based, no live API calls)
npx tsc --noEmit # typecheck
```

## Docs

- [`docs/ReadGrafX_Product_Context.md`](docs/ReadGrafX_Product_Context.md) — what this is and why, MVP scope, success metrics.
- [`docs/architecture.md`](docs/architecture.md) — schema, API surface, pipeline design.
- [`docs/implementationPlan.md`](docs/implementationPlan.md) — the build log this was implemented against, including deviation notes where shipped behavior diverged from the original design.
- [`docs/improvementAreas.md`](docs/improvementAreas.md) — a standing audit of known gaps, annotated as items get resolved.
- [`docs/deploymentPlan.md`](docs/deploymentPlan.md) — how this deploys to Vercel.

## Deployment

Deploys to Vercel from this repo's `master` branch. See [`docs/deploymentPlan.md`](docs/deploymentPlan.md) for the full walkthrough (env vars, what *not* to set, verification checklist).

# ReadGrafX — Vercel Deployment Plan

Prepared 2026-07-26. Covers taking the current `master` branch live on Vercel for the first time. This is a deploy of the **reader app only** (`app/`, `components/`, `lib/`) — the content pipeline (`pipeline/`) runs locally/offline against Supabase and is not part of what ships to Vercel.

## 0. Readiness check performed before writing this plan

- `npx next build` — succeeds cleanly (Turbopack, Next.js 16.2.10). 8 routes, all dynamic (server-rendered) except `/` and `/_not-found`.
- `npx tsc --noEmit` and `npx vitest run` — clean (71/71 tests pass) as of the last commit (`efe66ad`).
- `git remote -v` — **no remote configured.** This repo has never been pushed anywhere. That decides the deployment path below.
- Only two env vars are read outside `pipeline/`: `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (`lib/supabase/client.ts`, `lib/supabase/server.ts`). Everything else in `.env.local.example` (`SUPABASE_SERVICE_ROLE_KEY`, `GROQ_API_KEY`, `IMAGE_API_KEY`, `IMAGE_PROVIDER`) is pipeline-only and should **not** be added to the Vercel project — the service-role key in particular must never be exposed to a deployed environment that isn't running the trusted pipeline scripts.
- All 3 fast-test books are `is_published = true` in Supabase (verified live), and RLS already restricts anon reads to published content (`docs/implementationPlan.md` Task 1.2) — so pointing production at the existing Supabase project is safe as-is.
- Character portraits and book/author cover art are hotlinked Openverse URLs rendered via plain `<img>` (not `next/image`, not Supabase Storage) — no image-domain allowlist or storage CORS config needed.
- No `middleware.ts`, no auth UI — confirmed nothing in the request path depends on a session existing.

## 1. Blocker: fix before deploying

**`app/page.tsx` (the `/` route) is still the unmodified `create-next-app` scaffold page** — "To get started, edit the page.tsx file," Next.js/Vercel template links, etc. There is no redirect from `/` to `/library`. If deployed as-is, the production URL's homepage is the default Next.js starter, not ReadGrafX.

Fix: replace `app/page.tsx` with a redirect to `/library` (simplest — `redirect('/library')` from `next/navigation`), or make it the actual library listing if you'd rather avoid the extra hop. Recommend doing this as a small separate commit before the first deploy. **I have not made this change — flagging it here for a decision, not assuming the fix.**

## 2. Decision: how should this repo reach Vercel?

Two real options, given there's no git remote yet:

| | Git-integrated (Recommended) | CLI-only |
|---|---|---|
| Setup | Push to GitHub, import repo in Vercel dashboard | Run `vercel` from this directory, no GitHub needed |
| Ongoing deploys | Automatic: every push to `master` → production, every branch/PR → preview URL | Manual: run `vercel --prod` each time |
| Preview URLs for review | Automatic per-branch | Manual (`vercel deploy` without `--prod`) |
| Best fit here | Yes — this is a solo/small project that will keep iterating; git-push deploys remove a manual step you'd otherwise repeat every session | Fine for a one-off "just get it live" deploy, but you'd be back here re-running commands next session |

**Recommendation: Git-integrated.** It also means every future `/deploy` or plan-driven commit in this project ships automatically, consistent with how this session has been working (small scoped commits per task).

## 3. Step-by-step (Git-integrated path)

### 3.1 Push to GitHub
1. Create a new GitHub repo (empty, no README/license — this repo already has history).
2. `git remote add origin <repo-url>`
3. `git push -u origin master`

Note: this project's git history so far has been committed directly to `master` with no PR flow. Nothing about that needs to change for Vercel — Vercel's Git integration works against whatever the default branch is; you don't need to rename `master` to `main` unless you want to.

### 3.2 Install & authenticate the Vercel CLI (optional but useful for step 3.4's env-var work)
```bash
npm i -g vercel
vercel login
```
(Flagged at session start: the Vercel CLI isn't installed in this environment yet.)

### 3.3 Import the project
Via the Vercel dashboard: **Add New → Project → Import** the GitHub repo. Vercel auto-detects Next.js — default build (`next build`) and output settings need no changes; there's no `vercel.json` in this repo and none is required.

Alternative: `vercel link` from this directory achieves the same project linkage from the CLI.

### 3.4 Set environment variables
In Vercel dashboard (Project → Settings → Environment Variables), or via CLI:
```bash
vercel env add NEXT_PUBLIC_SUPABASE_URL production
vercel env add NEXT_PUBLIC_SUPABASE_ANON_KEY production
```
Pull the exact values from this repo's `.env.local` (not committed — gitignored). Add both to **Production**, and also to **Preview**/**Development** if you want preview deployments to work against the same Supabase project (recommended for now, since there's only one Supabase project and it's already publish-gated by RLS).

Do **not** add `SUPABASE_SERVICE_ROLE_KEY`, `GROQ_API_KEY`, `IMAGE_API_KEY`, or `IMAGE_PROVIDER` — those belong only in the local `.env.local` used to run `pipeline/` scripts.

### 3.5 First deploy
Pushing to `master` after the import triggers the first production deployment automatically. Or trigger manually from the dashboard ("Redeploy") if the import happened before you were ready to push.

### 3.6 Verify
Once deployed, run through the same manual checks used earlier this session, against the production URL instead of `localhost:3000`:
- `/library` loads and lists all 3 books with real cover art.
- A book's overview page (`/books/{id}`) shows "Start Reading" / "Continue Reading", the character section, and the new "← Library" link.
- `/books/{id}/read/1` renders chapter text, the scroll progress bar, and correct Previous/Next/Finish wiring at chapter boundaries.
- Reading progress writes to `localStorage` and is reflected back on the library card and overview button (this is 100% client-side — no server/env dependency, so if it worked locally it will work in production).
- `/books/{id}/complete` renders after finishing a book.
- `/` — confirms the Section 1 fix is in place and no longer shows the Next.js starter page.

## 4. Known gaps to be aware of post-launch (not blockers, but will be visible to real visitors)

Carried over from `docs/improvementAreas.md` (2026-07-12 audit) and still true as of this session — not re-litigating these here, just flagging what a visitor could hit:
- No `error.tsx`/`loading.tsx`/`not-found.tsx` boundaries — a Supabase hiccup or bad `bookId` shows Next.js's generic unstyled error page instead of something on-brand.
- `/api/illustrations/[chunkId]` and `/api/progress` are dead/dormant routes (scene illustrations deferred; `/api/progress` requires auth that doesn't exist) — harmless to ship, just unreachable in practice.
- No per-page `<title>`/metadata — every page shares the root layout's generic title.
- Progress/completion state is per-browser `localStorage` only, by design (see [[mvp_scope_decisions]] and the reading-engagement-redesign plan's deviation note) — a visitor who reads on their phone and returns on desktop starts over. Fine for MVP; would need real auth to fix.

## 5. Not covered by this plan (deliberately out of scope)

- CI/CD beyond Vercel's own Git-push deploys (no GitHub Actions test-gate before promote) — worth adding once this has more than one contributor or the test suite catches something that would've been embarrassing in production.
- Custom domain — ships fine on the default `*.vercel.app` URL; add a custom domain later via Project → Settings → Domains whenever you have one.
- Any change to the pipeline's ability to run against production data from CI — pipeline runs stay a local, manual, service-role-key operation per current architecture.

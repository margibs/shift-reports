# Branch Shift Reports

End-of-shift sales and cash reconciliation for a multi-branch gas station business (PH).
Station staff submit shift reports from their phones; accounting reviews and checks them; owners report across branches.

**Stack (Cloudflare only):** React SPA (Vite) served by Workers Static Assets · Hono API on the same Worker under `/api/*` · D1 (SQLite) · Better Auth (username + password, sessions in D1).

## Run locally

Requires Node 22+ (tested on 26). No Docker, no Cloudflare account needed for local dev.

```bash
npm install
npm approve-scripts workerd esbuild   # npm 11 blocks their install scripts by default
npm rebuild workerd esbuild
npm run db:reset                      # create local D1, apply migrations, load demo data
npm run dev                           # http://localhost:5173
```

`npm run db:reset` deletes all local data. Stop `npm run dev` before running it.

### Demo logins (password `demo1234` for all)

| Username     | Role       | Sees                                     |
|--------------|------------|------------------------------------------|
| `admin`      | Owner/admin| Everything, admin screens                |
| `accounting` | Accounting | All branches, review queue, summaries    |
| `cashier.a`  | Staff      | Branch A only (2 shift cutoffs)          |
| `cashier.b`  | Staff      | Branch B only (1 shift cutoff)           |

Demo data: Dec 1–4 2026. Branch A Dec 4 shift 1 is the spec test case (Short ₱50.00).
Branch B Dec 2 is "Returned" with a comment; Dec 3 is a draft.

### `.dev.vars` (local secrets, not committed)

```
BETTER_AUTH_SECRET=<64 hex chars, e.g. `openssl rand -hex 32`>
```

## Scripts

| Command             | What it does                                         |
|---------------------|------------------------------------------------------|
| `npm run dev`       | SPA + Worker + local D1 with hot reload              |
| `npm test`          | Unit tests: calculations, carry-over, permissions, password hashing |
| `npm run typecheck` | Client and Worker TypeScript checks                  |
| `npm run build`     | Production build into `dist/`                        |
| `npm run db:reset`  | Wipe local DB, migrate, seed                         |

## Deploy to Cloudflare

Needs a Cloudflare account. Workers **Paid** ($5/mo) is recommended: password hashing needs more than the Free plan's 10 ms CPU per request.

```bash
npx wrangler login
npx wrangler d1 create shift-reports          # copy the database_id into wrangler.jsonc
npx wrangler d1 migrations apply DB --remote
npx wrangler secret put BETTER_AUTH_SECRET    # paste a fresh `openssl rand -hex 32`
npm run deploy
```

Demo deployment (current): demo data loaded with random passwords instead of `demo1234`:

```bash
SEED_RANDOM_PASSWORDS=1 node scripts/seed.ts > /tmp/seed.sql 2> demo-passwords.txt
npx wrangler d1 execute DB --remote --file /tmp/seed.sql
```

Real production: start from an empty DB and create only the admin user the same way
(keep just the `admin` lines), then add real users in the app. Don't load demo reports.

Live demo: https://shift-reports.rumargibs.com (custom domain route in wrangler.jsonc; workers.dev disabled)

## How it works

- `src/shared/calc.ts` — all money math in integer centavos (no floats). Runs live in the browser and again in the Worker on every save; stored totals always come from the Worker.
- `src/shared/access.ts` — who can see, edit, submit, check, return, delete. The Worker enforces it on every request; the SPA uses it only to hide buttons.
- `src/shared/carryover.ts` — new report copies the previous report's ending readings to beginning readings, and its prices.
- `src/worker/` — Hono API. Every `/api/*` route (except `/api/auth/*`) requires a session; cross-site writes are rejected.
- `src/client/lib/autosave.ts` — every keystroke saved on the phone; server save after 1.5 s idle; offline edits sync on reconnect; version check prevents silent overwrites.
- `migrations/0001_init.sql` — schema. Report body stored as JSON (decimal strings), totals in columns for fast monthly reports.

## Open items for the client

- **Collections**: currently shown separately and **not** added to expected cash (same as the prototype). Confirm. One flag: `COLLECTIONS_IN_EXPECTED_CASH` in `src/shared/calc.ts`.
- Large-jump warning threshold defaults to 5,000 L per pump per shift (Admin → settings).

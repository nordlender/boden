# Scripts

Quality-of-life scripts for local dev. Run from the repo root, or via the
`npm run` aliases below.

## `dev-tunnel.sh` — `npm run dev:tunnel`

Starts the Astro dev server (if it isn't already running) and exposes it to
the internet with a public URL, using localtunnel. Useful for testing on a
phone or sharing a link with someone else.

The dev server keeps running in the background after you stop the tunnel
(Ctrl+C). Stop it separately with `npx astro dev stop`.

## `branch-status.sh` — `npm run branches`

Prints a table of every local branch: whether it's merged into `main`, its
PR number (if it was merged via a "Merge pull request #N" commit), how many
commits ahead of `main` it is, when it was last touched, and which worktree
(if any) has it checked out.

Use this to see what's safe to clean up before running `prune-worktrees.sh`,
or just to get a picture of what's in flight.

```
npm run branches
```

## `prune-worktrees.sh` — `npm run worktrees:prune`

Removes worktrees whose branch has already been merged into `main`, and
deletes the now-unneeded branch. Safe by default:

- **Dry run unless you pass `--yes`** — with no flags it only lists what it
  *would* remove.
- Never touches the main worktree or the one you're currently running from.
- Skips locked worktrees.
- Skips a worktree if it has uncommitted or untracked changes, even if its
  branch is merged — you'll see it listed under "Skipped" with the reason.

```
npm run branches            # see what's merged first (optional)
npm run worktrees:prune     # dry run — lists what would be removed
npm run worktrees:prune -- --yes   # actually remove them
```

## `dev-setup.sh` — `npm run dev-setup`

Bootstraps a fresh worktree: copies `.env` from the main checkout, runs
Drizzle migrations (creating `data/` if needed), downloads the example
product photos (`fetch-product-photos.mjs`, below) and seeds example data via
`seed-example-catalog.mjs` then `seed-example-orders.mjs`. `check-db-baseline.mjs` runs first and moves a
local db that predates the current migration baseline aside to
`data/backups/stale-<timestamp>/` instead of letting the migration fail.
Refuses to run unless dev mode is on (`DEV_MODE=true` in `.env`, or exported).

## `sync-schema-doc.mjs` — `npm run docs:schema`

Rewrites the schema block in `docs/schema.md` so it is a verbatim copy of
`src/db/schema.ts`. Run it after any schema change. `npm run docs:schema:check`
(`--check`) exits non-zero if the block is stale; CI runs it.

## `check-doc-refs.mjs` — `npm run docs:check`

Fails if a doc links to or names a file that doesn't exist (markdown links,
backticked `src/…`/`docs/…`/`scripts/…` paths) or mentions an `npm run`
script that isn't in `package.json`. Fenced code blocks and `*` patterns are
skipped. CI runs it.

## `check-db-drift.mjs` — `npm run db:check`

Runs `drizzle-kit generate` against a scratch copy of `src/db/migrations` and
fails, printing the SQL, if `src/db/schema.ts` has changes no committed
migration contains. Nothing in the repo is modified. Not in CI yet: it
currently fails because the squashed baseline and `0016_add_attribute_key_is_variant`
disagree about `product_attribute_keys.is_variant` (see PR #362).

## `seed-example-catalog.mjs` + `seed-example-orders.mjs` — `npm run db:seed`

Seeds the example catalog (categories, products, items, units, sets), then
example users, orders, pick-up days and messages on top of it, into the local
db. Units and their history are read from the CSV files in `seed-data/`
(format: [docs/unit-import.md](../docs/unit-import.md)): the club's real trad
gear inventory, other real gear (the Rama belay device and carabiner, ropes, shoes), and invented units for the example items
that aren't in the inventory. Units are only added to items that have none
yet, so re-running doesn't duplicate them. Items are named with short
internal handles (`dragon1`, `harness_s`, `rama_orange`); a db seeded
before that rename still holds the old items, so start from a fresh db.
Both are idempotent. CI runs it after migrating, as a smoke test that the seed
still matches the schema.

## `import-units.mjs` — `npm run db:import-units -- <file.csv> [--dry-run]`

Imports units from a CSV in the unit import format
([docs/unit-import.md](../docs/unit-import.md); empty template:
`seed-data/units.template.csv`) into the local db. Validates the whole file
first and writes nothing if a row is wrong or names an item that doesn't
exist. Append-only: importing a file twice duplicates its units, so check
with `--dry-run` first.

## `convert-gear-inventory.mjs`

Converts the club's gear inventory spreadsheet export into the unit import
format, picking each unit's item and cleaning up the data (spelling, colours,
`TOH, 25.04.24` check-up cells → `2025-04-24 TOH`). Produced
`seed-data/units-inventory.csv`:

```
node scripts/convert-gear-inventory.mjs dev/bodengear.csv scripts/seed-data/units-inventory.csv
```


## `fetch-product-photos.mjs` — `npm run photos:fetch [-- --force]`

Downloads the example catalog's product photos into `public/product/`. They
belong to their manufacturers and retailers, so they aren't committed (only
the original Dragon Cam photos are): `seed-data/product-photos.csv` lists
each file (`brand-model[-size|-colour]`) with the URL it comes from and the
sha256 of the image there. Fetches whichever are missing (`--force`: all of
them) and converts each to a square, white-padded webp of at most 1000 px.
`dev-setup` runs it; a source that has moved or changed fails only that
photo.

It's guarded, since it downloads into the served `public/` dir:

- Dev mode only: it refuses unless `DEV_MODE=true` (exported or in `.env`),
  and always with `NODE_ENV=production` (`lib/dev-mode.mjs`).
- The whole list is refused if any row is invalid (`lib/product-photos.mjs`):
  a file name that isn't a lowercase slug, a source that isn't `https` on one
  of `ALLOWED_HOSTS`, or a malformed hash. A test checks the committed list,
  so a bad row fails CI.
- Redirects are only followed to allowed hosts. Only an `image/*` response of
  at most 15 MB whose sha256 matches the list is used, and it's always
  re-encoded to webp.

To add a photo: add its row with the sha256 of the source's bytes
(`curl -s <url> | sha256sum`), and its host to `ALLOWED_HOSTS` if it's a new
site, then run this.

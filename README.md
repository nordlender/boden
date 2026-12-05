# Boden

A gear-rental web shop for a climbing club. Members browse the catalogue and
request a rental online, then pick the gear up in person — a moderator
retrieves it, checks it out, and later checks it back in. Login and
membership status come from [bloc](https://bloc.net) (osiklatring.no's
membership backend), not a separate account system.

## Stack

- [Astro](https://astro.build) (hybrid static/SSR) + [Tailwind CSS](https://tailwindcss.com)
- [Drizzle ORM](https://orm.drizzle.team) over SQLite (`better-sqlite3`)
- [auth-astro](https://github.com/nowaythatworked/auth-astro) with a custom bloc OAuth provider
- [Vitest](https://vitest.dev) for tests, [ESLint](https://eslint.org) for linting

## Terminology

Two concepts are used consistently throughout the code and docs — don't
substitute one for the other:

- **Product** — a category-level listing an admin creates (e.g. "Edelrid
  Harness"). Holds shared info (title, description, category) and the
  option rows (e.g. Size, Color) that define its variants.
- **Item** — one specific permutation of a product's options (e.g. "Edelrid
  Harness, Green, M"). Items are what actually get rented — orders always
  reference items, never products directly.

See [`docs/schema.md`](docs/schema.md) for the full schema.

## Getting started

Requires Node >= 22.12.

```sh
npm ci
cp .env.example .env   # then fill in bloc credentials, see below
npm run dev
```

#### Keeping dependencies in sync across machines

`package-lock.json` is the single source of truth: every machine installs
exactly what it pins, so `npm audit` reports the same thing everywhere.

- Install with `npm ci`, not `npm install`. `npm install` may rewrite the lockfile.
- Change dependencies (including `npm audit fix`) on a branch, commit the
  updated `package-lock.json` and merge it like any other PR. Don't run
  `npm audit fix` locally without committing the result, or that machine drifts.
- The husky `post-merge`, `post-rewrite` and `post-checkout` hooks run
  `scripts/sync-deps.sh`, which runs `npm ci` whenever a pull or branch switch
  changes `package-lock.json`. Set `SKIP_DEPS_SYNC=1` to skip it once.
  The hooks are installed by `npm ci` (via `prepare`), so run it once after
  cloning.

The dev server binds to `localhost:4321` by default. Running inside a
container and need it reachable from outside? See the Development section
in [`AGENTS.md`](AGENTS.md).

#### Setting up a new worktree

Worktrees don't inherit untracked files like `.env`, and won't have
migrations run or the database seeded. Instead of the manual steps above,
run:

```sh
npm run dev-setup
```

This copies `.env` from the main checkout, runs pending Drizzle migrations
(creating `data/` if needed), and seeds the example catalog via
`scripts/seed-example-catalog.mjs`, followed by example orders, pick-up days and
messages via `scripts/seed-example-orders.mjs`. See `scripts/dev-setup.sh` for details.
It only runs with dev mode enabled (`DEV_MODE=true` in `.env`, see "Dev mode"
below) and exits before migrating or seeding otherwise.

### Environment variables

See [`.env.example`](.env.example) for the full list — bloc OAuth app
credentials, the OAuth redirect URI, a session secret, and a temporary
comma-separated admin/board/moderator user-id allowlist (bloc has no role API
yet).

### Dev mode (optional)

To try member/board/moderator/admin pages without bloc credentials, set
`DEV_MODE=true` in `.env` and (re)start the dev server or rebuild. The user
menu in the navbar then gets a **Change user ›** submenu to sign in as one of
four test users — Jane (member), Bob (board), Mandy (moderator) and Amitda
(admin). It works signed out too; `/auth/login` itself still goes to bloc.
Every page shows a warning strip across the top while dev mode is on.

The flag is read at build time only: Astro bakes it into the build, so it
can't be switched on in a running server, and any build made with it set —
including `npm run build` — has the test users. Never set it for a
production build.

### Scripts

| Command | Action |
|---|---|
| `npm run dev-setup` | Bootstrap a fresh worktree: copy `.env` from main, run migrations, seed example data (`db:seed`) |
| `npm run dev` | Start the dev server |
| `npm run build` | Build for production |
| `npm run preview` | Preview a production build locally |
| `npm test` | Run the test suite once |
| `npm run test:watch` | Run tests in watch mode |
| `npm run typecheck` | Run `astro check` |
| `npm run lint` | Run ESLint |
| `npm run db:seed` | Seed the example catalog, orders, pick-up days and messages into the local db |
| `npm run docs:schema` | Regenerate the schema block in `docs/schema.md` from `src/db/schema.ts` (CI runs `docs:schema:check`) |
| `npm run dev:tunnel` | Start the dev server and expose it via a public localtunnel URL (see `scripts/README.md`) |
| `npm run branches` / `npm run worktrees:prune` | List local branches / remove merged worktrees (see `scripts/README.md`) |

## Project structure

```
src/
├── auth.ts              # bloc OAuth provider config (auth-astro)
├── components/
│   ├── shop/             # catalogue grid, product cards
│   ├── cart/             # cart sidebar, checkout form
│   ├── nav/               # navbar, user menu, cart button
│   ├── wizard/            # admin product/item/set wizard
│   ├── moderator/         # order review, blind-count lists
│   └── ui/                # buttons, modal, popovers, callouts
├── db/
│   ├── schema.ts          # Drizzle schema (see docs/schema.md)
│   └── migrations/
├── lib/                  # auth, cart, orders, wizard, shop query helpers
├── middleware/            # session + role-gate middleware
└── pages/
    ├── api/                # cart, orders, moderator, wizard API routes
    ├── products/[slug]     # product detail page
    ├── reservation/         # date picking + order confirmation
    ├── orders/              # a member's own orders
    ├── moderator/           # request queue, review, retrieve, return
    ├── admin/               # products, items, sets, units, orders, pick-up days
    └── auth/                # sign-in page
```

## Documentation

- Tasks are tracked as [GitHub issues](https://github.com/nordlender/boden/issues), not a `TASKS.md` file.
- [`docs/schema.md`](docs/schema.md) — the current database schema and design rationale.
- [`docs/wizard.md`](docs/wizard.md) — the admin product/item wizard design and implementation notes.
- [`docs/icons.md`](docs/icons.md) — icon system (astro-icon + morphicons).
- [`docs/moderator-review.md`](docs/moderator-review.md) — the moderator order-review page.
- [`docs/styling.md`](docs/styling.md) — semantic color tokens and rules.
- [`docs/sizing.md`](docs/sizing.md) — icon and component size scales.
- [`docs/auth-testing.md`](docs/auth-testing.md) — manual bloc-login testing guide and open items.
- [`docs/bloc-api.md`](docs/bloc-api.md) — notes from exploring bloc's API.
- [`docs/rental-shop.md`](docs/rental-shop.md) — the project spec, kept current with what's built.
- [`docs/schema-legacy-fixes.md`](docs/schema-legacy-fixes.md) — historical, superseded by `docs/schema.md`; kept because a few decisions in it are still cited by number elsewhere.

For agent-specific workflow notes (dev server conventions, worktree etiquette), see [`AGENTS.md`](AGENTS.md).

## License
This software is licensed under The Prosperity Public License 3.0.0, permitting non-commercial use, or a trial for commercial users. Please read the full terms under `LICENSE.md`, or at [Prosperity Public License](https://prosperitylicense.com/versions/3.0.0).

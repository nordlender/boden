import { and, eq, ne, sql } from 'drizzle-orm';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { users } from '../db/schema';
import type * as schema from '../db/schema';
import { isUniqueConstraintViolation } from './db-errors';

export type UsersDb = BetterSQLite3Database<typeof schema>;
type UsersTx = Parameters<Parameters<UsersDb['transaction']>[0]>[0];

export interface SignInUser {
  id: string;
  email: string;
  name?: string | null;
}

// Extracted out of src/auth.ts's signIn callback so the upsert logic (and in
// particular the email-collision fallback below) can be exercised directly
// against a real better-sqlite3 db in tests, without going through Auth.js.
//
// `users.id` (the OAuth provider's id) is the primary key, but `users.email`
// is ALSO unique (src/db/schema.ts). A plain `ON CONFLICT (id)` upsert only
// reconciles a collision on `id` — if some *other* row already owns this
// email (a stale row from a colleague's old profile, or an email address
// that got reassigned to a new bloc account with a new id), the INSERT
// still throws `UNIQUE constraint failed: users.email`, which would
// otherwise bubble up and reject the whole sign-in for no reason obvious to
// whoever hits it.
//
// Reconciliation choice: on an email collision, the stale row's email is
// renamed out of the way, never its `id`: `orders` (and other tables)
// reference `users.id` with no ON UPDATE CASCADE, so repointing a row's id
// when it might already have order history throws a foreign-key violation
// (a plain `UPDATE users SET id = ...` was tried first and broke exactly
// that way). Renaming the stale row's email can't violate any constraint
// (the new value is derived from that row's own id, which is already
// guaranteed unique) and keeps that row's id — and thus its order history
// — completely intact; it just stops being reachable by email, which is
// fine since bloc no longer reports that email for it anyway.
//
// Known, deliberate tradeoffs (rare-edge-case territory, not worth more
// machinery for): (1) `users.email`'s UNIQUE index is case-sensitive (no
// COLLATE NOCASE), so this only reconciles byte-identical email strings —
// bloc returning the same address with different casing across sign-ins
// isn't handled, matching how the column is already declared; changing
// that is a schema/migration change, not a signIn-callback fix. (2) a
// vacated row is left behind permanently rather
// than cleaned up — the alternative (an ON UPDATE CASCADE on the FKs into
// users.id) is a schema change too, and this path is expected to be hit
// rarely enough that a stray placeholder row isn't a real cost.
//
// NOTE: see issue #13 — this fallback assumes bloc never
// reports one live email for two live ids; if that assumption breaks, the
// two ids perpetually vacate each other's email on alternating sign-ins.
function upsertUserRow(tx: UsersTx, user: SignInUser, name: string | null): void {
  tx.insert(users)
    .values({ id: user.id, email: user.email, name })
    .onConflictDoUpdate({
      target: users.id,
      set: { email: user.email, name },
    })
    .run();
}

// Stays `async` although better-sqlite3 makes the body synchronous: callers
// (src/auth.ts, tests) use the Promise contract — errors must surface as a
// rejection ("fails closed"), not a synchronous throw — and an async driver
// would not change the signature.
export async function upsertSignedInUser(db: UsersDb, user: SignInUser): Promise<void> {
  const name = user.name ?? null;

  try {
    db.transaction((tx) => {
      upsertUserRow(tx, user, name);
    });
    return;
  } catch (err) {
    if (!isUniqueConstraintViolation(err, 'users.email')) throw err;
  }

  // Some other row (a different id) currently owns this email — vacate it
  // and retry the id-based upsert in one transaction. Both statements run
  // as a single atomic unit (a full rollback on any failure, nothing ever
  // left half-done by a mid-way crash), and — since better-sqlite3 runs the
  // transaction callback synchronously to completion — no other sign-in can
  // interleave between the vacate statement and the retry insert within
  // THIS transaction.
  //
  // That guarantee does NOT extend across the gap between the failed first
  // transaction above and this one: two concurrent signIns can both fail
  // their first attempt against the same stale row, then race each other
  // into this block. Confirmed empirically (two concurrent calls colliding
  // on one stale email, via Promise.all) — whichever's fallback transaction
  // commits first "wins" the email, and the other's fallback then vacates
  // the winner's freshly-claimed row instead of the original stale one,
  // silently stripping the email back off a signIn that itself reported
  // success. Not fixed here — left for the TODO above to resolve, since a
  // schema change removing the UNIQUE constraint would remove this whole
  // fallback (and the race) rather than patch it.
  db.transaction((tx) => {
    tx.update(users)
      .set({ email: sql`'vacated+' || ${users.id} || '@invalid.local'` })
      .where(and(eq(users.email, user.email), ne(users.id, user.id)))
      .run();

    upsertUserRow(tx, user, name);
  });
}

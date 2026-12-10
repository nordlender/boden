# Tests

This file lists every automated test in the repo. Each test has its own entry: a heading with its full name (describe blocks › test), a small table with the function under test, the subset of its return type the test expects (its *expected codomain*), the kind of test and the inputs it uses, then the test's source code and an evaluation of whether it is worth keeping. Tests removed during the audit are listed under **Removed**, with the reason. Tests that were rewritten to cover more are marked **(Refactored)**.

Run them with `npm test` (Vitest; config in `vitest.config.ts`, files matching `src/**/*.{test,spec}.ts`).

**Audit of 2026-12-02:** before: 38 files, 479 tests. After: 37 files, 520 tests. Tests that had been grouped in one table row were split into one entry each, which is why the count went up. 17 tests were removed (one whole file) and 17 were refactored.

**Second pass, same day:** the suite was re-run in 20 random orders, every refactored test was checked by deliberately breaking the code under it, and TESTS.md was cross-checked against the test names in the code. Two tests that only passed in file order were fixed (marked **(Refactored)**). See §11 for the results and §12 for code that has no test.

## Conventions

**Test types**

| Type | Meaning |
|---|---|
| Unit | Pure function. No I/O and no mocks. |
| Unit (fakes) | Pure logic that runs against a hand-made stand-in, such as fake `AstroCookies`, a mocked `fetch` or a stubbed env. |
| Property | A randomised function, checked over a batch of samples. |
| Integration (DB) | Runs against a fresh in-memory SQLite database built by the real migrations (`createTestDb` in `src/db/testDb.ts`) and swapped in for `src/db/client` with `vi.mock`. |
| Integration (FS) | Runs against a real temporary directory (`mkdtemp`). |
| Route | Calls an Astro API route handler (`POST`) with a minimal fake `APIContext`. |
| DOM | Client-side controller under `happy-dom`. |
| Smoke | Checks that something applies or loads at all. |

**Layout of a test entry**

- **Heading**: the test's full name as Vitest reports it, describe blocks first, separated by `›`. `(N cases)` marks an `it.each` or `describe.each` table; the cases share one entry.
- **Source**: a link to the test's first line, then its code. A test from `it.each`/`describe.each` is shown with its case table. Shared setup (fixtures, `beforeEach`, helpers) lives in the test file and is described in the file's heading.
- **Function**: the function called by the test. The section's *Functions* table gives its full return type and that type's bounds, meaning every value the function can return.
- **Expected codomain**: the subset of those values the test expects to see.
- **Inputs**: the values or ranges the test feeds in.
- **Evaluation** (below the code): whether the test is worth keeping. That means: does it catch a fault a user, member or admin would notice, is the behaviour relevant, and is it already covered by another test?

Dates are ISO `YYYY-MM-DD` strings in Europe/Oslo unless noted. Where a test pins "today", the pinned date is given.

---

## 1. Auth and access control

### Functions

| Function | File | Return type | Bounds |
|---|---|---|---|
| `hasRole(role, min)` | `src/lib/auth.ts` | `boolean` | `true` iff `role != null` and rank(role) ≥ rank(min) |
| `getRole(userId)` | `src/lib/auth.ts` | `Role` | `'member' \| 'moderator' \| 'board' \| 'admin'` |
| `findDevUser(id, users?)` | `src/lib/devMode.ts` | `DevUser \| undefined` | an element of `users`, or `undefined` |
| `isStaleDevUserId(id, users?)` | `src/lib/devMode.ts` | `boolean` | |
| `callBlocAsSelf(request, path)` | `src/lib/blocDebug.ts` | `Promise<Response>` | any HTTP status; 404 if not DEV_MODE, 401 if no session, else bloc's response |
| `matchesPrefix(route, prefix)` | `src/middleware/prefixes.ts` | `boolean` | |
| `requiredRole(route)` | `src/middleware/prefixes.ts` | `Role \| null` | `null` = public |
| `isApiRoute(route)` | `src/middleware/prefixes.ts` | `boolean` | |
| `requireUser / requireModerator / requireAdmin(locals)` | `src/lib/http.ts` | `Response \| null` | `null` (allowed), 401 Response (no user), 403 Response (role too low; not returned by `requireUser`) |

### Current tests

#### `src/lib/__tests__/auth.test.ts`

##### `hasRole` › `%s meets minimum %s: %s` (16 cases) **(Refactored)**

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `hasRole` | `{true, false}`, both | Unit | all 4×4 (role, min) pairs |

Source: [src/lib/__tests__/auth.test.ts:10](src/lib/__tests__/auth.test.ts#L10)

```ts
const PAIRS = ROLES.flatMap((role, roleRank) => ROLES.map((min, minRank) => [role, min, roleRank >= minRank] as const));

it.each(PAIRS)('%s meets minimum %s: %s', (role, min, expected) => {
  expect(hasRole(role, min)).toBe(expected);
});
```

**Evaluation:** Keep. Every server-side role gate goes through this function, so a wrong rank either locks staff out or lets members into admin pages. This was 3 hand-picked tests covering 9 of the 16 pairs; it now covers the full table, including `member` as the minimum and the `board`/`moderator` boundaries.

##### `hasRole` › `rejects a missing role, even for the lowest minimum`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `hasRole` | `{false}` | Unit | `undefined`, `null` vs `'member'` |

Source: [src/lib/__tests__/auth.test.ts:14](src/lib/__tests__/auth.test.ts#L14)

```ts
it('rejects a missing role, even for the lowest minimum', () => {
  expect(hasRole(undefined, 'member')).toBe(false);
  expect(hasRole(null, 'member')).toBe(false);
});
```

**Evaluation:** Keep. A signed-out request must never pass a gate.

#### `src/lib/__tests__/devMode.test.ts`

##### `dev mode` › `has one test user per role`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `ALL_DEV_USERS` (constant) | exact list of 4 (name, role) | Unit | none |

Source: [src/lib/__tests__/devMode.test.ts:6](src/lib/__tests__/devMode.test.ts#L6)

```ts
it('has one test user per role', () => {
  expect(ALL_DEV_USERS.map((u) => [u.name, u.role])).toEqual([
    ['Jane', 'member'],
    ['Bob', 'board'],
    ['Mandy', 'moderator'],
    ['Amitda', 'admin'],
  ]);
});
```

**Evaluation:** Keep. The dev login picker relies on there being one user per role.

##### `dev mode` › `finds dev users by id`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `findDevUser` | each user itself; `undefined` | Unit | every dev id, `'12345'`, `undefined` |

Source: [src/lib/__tests__/devMode.test.ts:15](src/lib/__tests__/devMode.test.ts#L15)

```ts
it('finds dev users by id', () => {
  for (const user of ALL_DEV_USERS) {
    expect(findDevUser(user.id, ALL_DEV_USERS)).toBe(user);
  }
  expect(findDevUser('12345', ALL_DEV_USERS)).toBeUndefined();
  expect(findDevUser(undefined, ALL_DEV_USERS)).toBeUndefined();
});
```

**Evaluation:** Keep.

##### `dev mode` › `flags dev ids as stale only when this build has no such dev user`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `isStaleDevUserId` | `{true, false}` | Unit | dev ids with an empty or full list; a bloc id; a seed id |

Source: [src/lib/__tests__/devMode.test.ts:23](src/lib/__tests__/devMode.test.ts#L23)

```ts
it('flags dev ids as stale only when this build has no such dev user', () => {
  expect(isStaleDevUserId('dev-amitda', [])).toBe(true);
  expect(isStaleDevUserId('dev-amitda', ALL_DEV_USERS)).toBe(false);
  expect(isStaleDevUserId('dev-nobody', ALL_DEV_USERS)).toBe(true);
  expect(isStaleDevUserId('12345', [])).toBe(false);
  expect(isStaleDevUserId('example-member-1', [])).toBe(false);
});
```

**Evaluation:** Keep. This is what signs out a leftover dev session on a production build.

##### `dev mode` › `has no dev users and grants them no role when dev mode is off`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `DEV_MODE`, `DEV_USERS`, `findDevUser`, `getRole` | `false`, `[]`, `undefined`, `'member'` | Unit | `'dev-amitda'` |

Source: [src/lib/__tests__/devMode.test.ts:32](src/lib/__tests__/devMode.test.ts#L32)

```ts
it('has no dev users and grants them no role when dev mode is off', () => {
  expect(DEV_MODE).toBe(false);
  expect(DEV_USERS).toEqual([]);
  expect(findDevUser('dev-amitda')).toBeUndefined();
  expect(getRole('dev-amitda')).toBe('member');
});
```

**Evaluation:** Keep. Security: a dev id must never get the admin role in production.

#### `src/lib/__tests__/blocDebug.test.ts`

##### `callBlocAsSelf` › `returns 404 without DEV_MODE, without calling bloc (#246)`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `callBlocAsSelf` | Response status `{404}`; `fetch` not called | Unit (fakes) | env unset |

Source: [src/lib/__tests__/blocDebug.test.ts:19](src/lib/__tests__/blocDebug.test.ts#L19)

```ts
it('returns 404 without DEV_MODE, without calling bloc (#246)', async () => {
  const callBlocAsSelf = await loadCallBlocAsSelf(undefined);
  const fetchSpy = vi.fn();
  vi.stubGlobal('fetch', fetchSpy);

  const res = await callBlocAsSelf(request(), '/api/Account/MyAccount');

  expect(res.status).toBe(404);
  expect(fetchSpy).not.toHaveBeenCalled();
});
```

**Evaluation:** Keep. Security regression test for #246.

##### `callBlocAsSelf` › `still requires a session with DEV_MODE=true`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `callBlocAsSelf` | `{401}` | Unit (fakes) | `DEV_MODE=true`, no cookie |

Source: [src/lib/__tests__/blocDebug.test.ts:30](src/lib/__tests__/blocDebug.test.ts#L30)

```ts
it('still requires a session with DEV_MODE=true', async () => {
  const callBlocAsSelf = await loadCallBlocAsSelf('true');
  vi.stubEnv('AUTH_SECRET', 'test-secret');

  const res = await callBlocAsSelf(request(), '/api/Account/MyAccount');

  expect(res.status).toBe(401);
});
```

**Evaluation:** Keep.

#### `src/middleware/__tests__/prefixes.test.ts`

##### `matchesPrefix` › `matches %s against %s (%s)` (3 cases)

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `matchesPrefix` | `{true}` | Unit | exact match; nested wizard/product routes |

Source: [src/middleware/__tests__/prefixes.test.ts:5](src/middleware/__tests__/prefixes.test.ts#L5)

```ts
it.each([
  ['/admin', '/admin', 'an exact prefix'],
  ['/api/wizard/items', '/api/wizard', 'a nested wizard write route'],
  ['/api/products/[id]/update', '/api/products', 'a nested product write route'],
])('matches %s against %s (%s)', (route, prefix) => {
  expect(matchesPrefix(route, prefix)).toBe(true);
});
```

**Evaluation:** Keep.

##### `matchesPrefix` › `does not match a route that merely shares the prefix string without a boundary`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `matchesPrefix` | `{false}` | Unit | `/api/wizardry` vs `/api/wizard` |

Source: [src/middleware/__tests__/prefixes.test.ts:13](src/middleware/__tests__/prefixes.test.ts#L13)

```ts
it('does not match a route that merely shares the prefix string without a boundary', () => {
  expect(matchesPrefix('/api/wizardry', '/api/wizard')).toBe(false);
});
```

**Evaluation:** Keep. Guards the path-segment boundary, so a route that merely starts with the same text isn't matched by mistake.

##### `requiredRole` › `%s requires %s` (20 cases) **(Refactored)**

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `requiredRole` | `{'admin','moderator','member'}` | Unit | at least one real route per `ROUTE_RULES` entry, including bare prefixes (`/moderator`, `/orders`) |

Source: [src/middleware/__tests__/prefixes.test.ts:21](src/middleware/__tests__/prefixes.test.ts#L21)

```ts
it.each([
  ['/admin', 'admin'],
  ['/admin/items', 'admin'],
  ['/api/wizard/items', 'admin'],
  ['/api/products/create', 'admin'],
  ['/api/products/[id]/update', 'admin'],
  ['/api/admin/pickup-days', 'admin'],
  ['/api/admin/images', 'admin'],
  // Moderators may add/delete messages (#225); pin/unpin stay admin-only.
  ['/api/messages/pin', 'admin'],
  ['/api/messages/unpin', 'admin'],
  ['/moderator', 'moderator'],
  ['/moderator/orders/[id]', 'moderator'],
  ['/api/moderator/retrieve', 'moderator'],
  ['/api/messages/add', 'moderator'],
  ['/api/messages/delete', 'moderator'],
  ['/checkout/confirm', 'member'],
  ['/orders', 'member'],
  ['/orders/[code]', 'member'],
  ['/reservation/confirm', 'member'],
  ['/api/reservation/availability', 'member'],
  ['/api/orders', 'member'],
] as const)('%s requires %s', (route, role) => {
  expect(requiredRole(route)).toBe(role);
});
```

**Evaluation:** Keep. This is the middleware's access table. The old 4 tests missed `/api/reservation`, bare `/moderator` and bare `/orders`; the table now covers every rule. Routes are written out by hand rather than derived from `ROUTE_RULES`, so a rule changed by mistake fails the test.

##### `requiredRole` › `%s is public` (6 cases) **(Refactored)**

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `requiredRole` | `{null}` | Unit | `/`, `/catalogue`, `/products/[slug]`, `/api/wizardry`, `/api/cart/add`, `/administrator` |

Source: [src/middleware/__tests__/prefixes.test.ts:47](src/middleware/__tests__/prefixes.test.ts#L47)

```ts
it.each(['/', '/catalogue', '/products/[slug]', '/api/wizardry', '/api/cart/add', '/administrator'])('%s is public', (route) => {
  expect(requiredRole(route)).toBeNull();
});
```

**Evaluation:** Keep. Public pages must stay reachable without signing in, and `/administrator` checks the boundary on `/admin`.

##### `isApiRoute` › `identifies API routes`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `isApiRoute` | `{true}` | Unit | `/api/wizard/items` |

Source: [src/middleware/__tests__/prefixes.test.ts:53](src/middleware/__tests__/prefixes.test.ts#L53)

```ts
it('identifies API routes', () => {
  expect(isApiRoute('/api/wizard/items')).toBe(true);
});
```

**Evaluation:** Keep. Decides between a 401 response and a login redirect.

##### `isApiRoute` › `does not treat page routes as API routes`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `isApiRoute` | `{false}` | Unit | `/admin`, `/reservation` |

Source: [src/middleware/__tests__/prefixes.test.ts:57](src/middleware/__tests__/prefixes.test.ts#L57)

```ts
it('does not treat page routes as API routes', () => {
  expect(isApiRoute('/admin')).toBe(false);
  expect(isApiRoute('/reservation')).toBe(false);
});
```

**Evaluation:** Keep.

#### `src/lib/__tests__/http.test.ts` (gate helpers only; the rest is in §9)

##### `requireAdmin` › `returns null when the user is an admin`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `requireAdmin` | `null` | Unit | admin |

Source: [src/lib/__tests__/http.test.ts:154](src/lib/__tests__/http.test.ts#L154)

```ts
it('returns null when the user is an admin', () => {
  expect(requireAdmin({ user: { id: '1', email: 'a@b.com', name: null, role: 'admin' } } as never)).toBeNull();
});
```

**Evaluation:** Keep. These helpers are the inline API gates.

##### `requireAdmin` › `returns a 401 Response when there is no user`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `requireAdmin` | 401 | Unit | `null` |

Source: [src/lib/__tests__/http.test.ts:158](src/lib/__tests__/http.test.ts#L158)

```ts
it('returns a 401 Response when there is no user', () => {
  const res = requireAdmin({ user: null } as never);
  expect(res).toBeInstanceOf(Response);
  expect(res?.status).toBe(401);
});
```

**Evaluation:** Keep.

##### `requireAdmin` › `returns a 403 Response when the user is not an admin`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `requireAdmin` | 403 | Unit | member |

Source: [src/lib/__tests__/http.test.ts:164](src/lib/__tests__/http.test.ts#L164)

```ts
it('returns a 403 Response when the user is not an admin', () => {
  const res = requireAdmin({ user: { id: '1', email: 'a@b.com', name: null, role: 'member' } } as never);
  expect(res).toBeInstanceOf(Response);
  expect(res?.status).toBe(403);
});
```

**Evaluation:** Keep.

##### `requireModerator` › `returns null when the user is a moderator`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `requireModerator` | `null` | Unit | moderator |

Source: [src/lib/__tests__/http.test.ts:172](src/lib/__tests__/http.test.ts#L172)

```ts
it('returns null when the user is a moderator', () => {
  expect(
    requireModerator({ user: { id: '1', email: 'a@b.com', name: null, role: 'moderator' } } as never),
  ).toBeNull();
});
```

**Evaluation:** Keep.

##### `requireModerator` › `returns null when the user is an admin, since admins always have at least moderator permissions`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `requireModerator` | `null` | Unit | admin |

Source: [src/lib/__tests__/http.test.ts:178](src/lib/__tests__/http.test.ts#L178)

```ts
it('returns null when the user is an admin, since admins always have at least moderator permissions', () => {
  expect(requireModerator({ user: { id: '1', email: 'a@b.com', name: null, role: 'admin' } } as never)).toBeNull();
});
```

**Evaluation:** Keep. A higher role must pass a lower gate.

##### `requireModerator` › `returns a 401 Response when there is no user`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `requireModerator` | 401 | Unit | `null` |

Source: [src/lib/__tests__/http.test.ts:182](src/lib/__tests__/http.test.ts#L182)

```ts
it('returns a 401 Response when there is no user', () => {
  const res = requireModerator({ user: null } as never);
  expect(res).toBeInstanceOf(Response);
  expect(res?.status).toBe(401);
});
```

**Evaluation:** Keep.

##### `requireModerator` › `returns a 403 Response when the user is a plain member`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `requireModerator` | 403 | Unit | member |

Source: [src/lib/__tests__/http.test.ts:188](src/lib/__tests__/http.test.ts#L188)

```ts
it('returns a 403 Response when the user is a plain member', () => {
  const res = requireModerator({ user: { id: '1', email: 'a@b.com', name: null, role: 'member' } } as never);
  expect(res).toBeInstanceOf(Response);
  expect(res?.status).toBe(403);
});
```

**Evaluation:** Keep.

##### `requireUser` › `returns a 401 Response when there is no user`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `requireUser` | 401 | Unit | `null` |

Source: [src/lib/__tests__/http.test.ts:196](src/lib/__tests__/http.test.ts#L196)

```ts
it('returns a 401 Response when there is no user', () => {
  expect(requireUser({ user: null } as never)?.status).toBe(401);
});
```

**Evaluation:** Keep.

##### `requireUser` › `returns null for a signed-in user`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `requireUser` | `null` | Unit | member |

Source: [src/lib/__tests__/http.test.ts:200](src/lib/__tests__/http.test.ts#L200)

```ts
it('returns null for a signed-in user', () => {
  expect(requireUser({ user: { id: '1', email: 'a@b.com', name: null, role: 'member' } } as never)).toBeNull();
});
```

**Evaluation:** Keep.

### Removed

| Test | Reason |
|---|---|
| `auth.test.ts` › `ranks member < moderator < board < admin` | It tested the private `ROLE_RANK` numbers, not behaviour. The ordering it checked is fully implied by the 16-pair `hasRole` table. |

---

## 2. Bloc integration (external API)

### Functions

| Function | File | Return type | Bounds |
|---|---|---|---|
| `fetchMemberFeeStatus(userId, token, fetch?)` | `src/lib/blocFeeStatus.ts` | `Promise<{ hasUnpaidFees: boolean \| null; userIsMember: boolean \| null }>` | each flag is `true`, `false` or `null` (unknown); never rejects |

### Current tests

#### `src/lib/__tests__/blocFeeStatus.test.ts`

##### `fetchMemberFeeStatus` › `calls the endpoint with userId and bearer token and maps the flags`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `fetchMemberFeeStatus` | `{false, true}` | Unit (fakes) | ok response, `success: true` |

Source: [src/lib/__tests__/blocFeeStatus.test.ts:8](src/lib/__tests__/blocFeeStatus.test.ts#L8)

```ts
it('calls the endpoint with userId and bearer token and maps the flags', async () => {
  const f = json({ userId: 12, siteId: 1, isMember: true, hasUnpaidFees: false, success: true, errorCode: 0 });
  expect(await fetchMemberFeeStatus(12, 'tok', f)).toEqual({ hasUnpaidFees: false, userIsMember: true });
  expect(f).toHaveBeenCalledWith(
    'https://rest.bloc.net/api/fee/GetMemberFeeStatus?userId=12',
    expect.objectContaining({ headers: { Authorization: 'Bearer tok' }, signal: expect.any(AbortSignal) }),
  );
});
```

**Evaluation:** Keep. Checks the request URL, auth header and field mapping.

##### `fetchMemberFeeStatus` › `returns unknown on a non-ok response`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `fetchMemberFeeStatus` | `{null, null}` | Unit (fakes) | `ok: false` |

Source: [src/lib/__tests__/blocFeeStatus.test.ts:17](src/lib/__tests__/blocFeeStatus.test.ts#L17)

```ts
it('returns unknown on a non-ok response', async () => {
  expect(await fetchMemberFeeStatus(1, 't', json({}, false))).toEqual(UNKNOWN);
});
```

**Evaluation:** Keep.

##### `fetchMemberFeeStatus` › `returns unknown unless success is explicitly true`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `fetchMemberFeeStatus` | `{null, null}` | Unit (fakes) | `success: false`; a non-zero `errorCode` |

Source: [src/lib/__tests__/blocFeeStatus.test.ts:21](src/lib/__tests__/blocFeeStatus.test.ts#L21)

```ts
it('returns unknown unless success is explicitly true', async () => {
  const flags = { isMember: true, hasUnpaidFees: false };
  expect(await fetchMemberFeeStatus(1, 't', json({ ...flags, success: false }))).toEqual(UNKNOWN);
  expect(await fetchMemberFeeStatus(1, 't', json({ ...flags, errorCode: 5 }))).toEqual(UNKNOWN);
});
```

**Evaluation:** Keep. Without it, stale flags could be shown as fact.

##### `fetchMemberFeeStatus` › `maps non-boolean flags to null individually`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `fetchMemberFeeStatus` | `{true, null}` | Unit (fakes) | `isMember: 'true'` (a string) |

Source: [src/lib/__tests__/blocFeeStatus.test.ts:27](src/lib/__tests__/blocFeeStatus.test.ts#L27)

```ts
it('maps non-boolean flags to null individually', async () => {
  const f = json({ success: true, isMember: 'true', hasUnpaidFees: true });
  expect(await fetchMemberFeeStatus(1, 't', f)).toEqual({ hasUnpaidFees: true, userIsMember: null });
});
```

**Evaluation:** Keep.

##### `fetchMemberFeeStatus` › `returns unknown on invalid JSON, network error or timeout`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `fetchMemberFeeStatus` | `{null, null}` | Unit (fakes) | bad JSON, rejected fetch, `TimeoutError` |

Source: [src/lib/__tests__/blocFeeStatus.test.ts:32](src/lib/__tests__/blocFeeStatus.test.ts#L32)

```ts
it('returns unknown on invalid JSON, network error or timeout', async () => {
  const badJson = vi.fn().mockResolvedValue({ ok: true, json: async () => { throw new SyntaxError('x'); } }) as any;
  expect(await fetchMemberFeeStatus(1, 't', badJson)).toEqual(UNKNOWN);
  expect(await fetchMemberFeeStatus(1, 't', vi.fn().mockRejectedValue(new Error('x')) as any)).toEqual(UNKNOWN);
  const timeout = vi.fn().mockRejectedValue(new DOMException('timed out', 'TimeoutError')) as any;
  expect(await fetchMemberFeeStatus(1, 't', timeout)).toEqual(UNKNOWN);
});
```

**Evaluation:** Keep. Checkout must not fail when bloc is down.

### Removed

| Test | Reason |
|---|---|
| `blocProfile.test.ts`: all 5 tests (`returns the profile object…`, `returns undefined for undefined input`, `does not throw for null input…`, `does not throw or coerce when userId is missing…`, `passes through an unrelated object shape…`). The file was deleted. | `getBlocProfile(profile)` is `return profile as BlocProfile \| undefined`, an identity cast. Each test only showed that the input comes back unchanged (three of them say so in their names: "it is a plain cast"). Nothing at runtime can break, the type checker already guards the cast, and the real behaviour (reading bloc's `userId` during sign-in) lives in `src/auth.ts`, which these tests never ran. |

---

## 3. Catalogue and admin (products, items, sets, units, files)

### Functions

| Function | File | Return type | Bounds |
|---|---|---|---|
| `createProduct(input)` | `src/lib/products.ts` | `Promise<number>` | new product id ≥ 1; rejects with `ProductInputError` |
| `updateProduct(id, input)` | `src/lib/products.ts` | `Promise<void>` | rejects with `ProductInputError` |
| `getProductForEdit(id)` | `src/lib/products.ts` | `Promise<ProductForEdit \| null>` | |
| `parseProductForm(form)` | `src/lib/productForm.ts` | `{ ok: true; input: ProductInput } \| { ok: false; error: string }` | `input.status ∈ {'published','hidden'}`, `categoryId: number ≥ 1 \| null` |
| `setItemsProduct(ids, productId)` | `src/lib/wizard.ts` | `Promise<void>` | rejects with `ProductKindConflictError` |
| `setBulkAttributeValues(ids, values)` | `src/lib/wizard.ts` | `Promise<{ ok: true } \| { ok: false; error: 'no_shared_product' }>` | |
| `createItem(input)` | `src/lib/wizard.ts` | `Promise<number>` | new item id |
| `updateVariants(kind, ids, patch)` | `src/lib/wizardVariants.ts` | `Promise<void>` | |
| `variantRoute(segment)` | `src/lib/wizardRoutes.ts` | `VariantRoute \| null` | `kind ∈ {'item','set'}` |
| `setSetsProduct(ids, productId)` | `src/lib/setWizard.ts` | `Promise<void>` | rejects with `ProductKindConflictError` |
| `addSetComponent(setId, itemId, qty)` | `src/lib/setWizard.ts` | `Promise<void>` | rejects for an archived or missing item |
| `createUnits / updateUnit / setUnitStatus / getUnit / listUnitsForItem / listAllUnits` | `src/lib/units.ts` | `Promise<number[]>`, `Promise<boolean>`, `Promise<boolean>`, `Promise<Unit \| undefined>`, `Promise<Unit[]>`, `Promise<{unit, item}[]>` | `boolean` = whether the unit existed; `Unit.status ∈ {'active','out_of_service','retired'}` |
| `parseOptsFields(keys, values)` | `src/lib/units.ts` | `Record<string,string>` | throws on a value without a name or a duplicate name |
| `getStockCounts(ids)` | `src/lib/availability.ts` | `Map<number, number>` | count of active units, ≥ 0 |
| `getOverbookedOrders(itemId, days, opts)` | `src/lib/availability.ts` | `{ orderId, orderCode, status, fromDate, toDate }[]` | |
| `sniffImageType(bytes)` | `src/lib/uploads.ts` | `ImageExtension \| null` | `'png'\|'jpg'\|'gif'\|'webp'\|'avif'` or `null` |
| `uploadFilename(name, ext)` | `src/lib/uploads.ts` | `string` | `/^[a-z0-9-]+-[0-9a-f]{6}\.<ext>$/` |
| `saveImageUpload(file, dir)` | `src/lib/uploads.ts` | `Promise<{ ok: true; url; name } \| { ok: false; error: 'too_large'\|'unsupported_type'\|'empty' }>` | |
| `contentTypeForUpload(name)` | `src/lib/uploads.ts` | `string \| null` | `image/*` MIME type or `null` |
| `buildFileTree(root, filter?)`, `listChildren(root, sub, filter?)` | `src/lib/fileExplorer.ts` | `FileNode[]` | `listChildren` throws on traversal, a missing path or a non-directory |
| `isFileRootKey(v)` / `fileUrl(key, path)` | `src/lib/fileExplorer.ts` | `boolean` / `string` | |
| `groupShopItemsByProduct(items)` | `src/lib/shop.ts` | `ShopGridProduct[]` | one entry per distinct `productId`, in order of first appearance |
| `pickInitialVariant(product, params)` | `src/lib/shop.ts` | `{ kind: 'item'\|'set'; id; imageUrl } \| null` | |
| `computeSetAvailability(children, reserved)` | `src/lib/sets.ts` | `{ stockCount: number; inStock: number }` | both ≥ 0; `inStock ≤ stockCount` |
| `getSetChildren(id)` | `src/lib/sets.ts` | `Promise<{ itemId; quantity }[]>` | |
| `getValidSetIds(ids)` | `src/lib/sets.ts` | `Promise<Set<number>>` | a subset of the input |
| `resolveEntriesToItemQuantities(entries)` | `src/lib/sets.ts` | `Promise<{ itemId; quantity }[]>` | one row per distinct item |
| `getSetComponentDisplayBulk(ids)` / `getSetComponentDisplay(id)` | `src/lib/sets.ts` | `Promise<Map<number, SetComponentDisplay[]>>` / `Promise<SetComponentDisplay[]>` | display kind `'table' \| 'line'` |
| `getProductVariantCalendars(productId)` | `src/lib/availabilityCalendar.ts` | `Promise<{ start: string; calendars: VariantCalendar[] }>` | each `daily.length === CALENDAR_DAYS` (28) |

### Current tests

#### `src/lib/__tests__/products.test.ts` (all Integration (DB), fresh DB per test)

##### `products` › `variant attribute keys` › `flags the named key on create and leaves the others unflagged`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createProduct` | `isVariant` flags `{true,false}` | Integration (DB) | keys `[Size, Weight]`, variant `[Size]` |

Source: [src/lib/__tests__/products.test.ts:35](src/lib/__tests__/products.test.ts#L35)

```ts
it('flags the named key on create and leaves the others unflagged', async () => {
	const id = await createProduct({ title: 'Cams', links: [], attributeKeys: ['Size', 'Weight'], variantAttributeKeys: ['Size'] });
	expect(flags(id)).toEqual({ Size: true, Weight: false });
});
```

**Evaluation:** Keep. The variant key decides which attribute the shop lets members choose between.

##### `products` › `variant attribute keys` › `moves the flag on update, and leaves it alone when the input omits it`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `updateProduct` | flag maps | Integration (DB) | 3 updates: omitted, moved, cleared |

Source: [src/lib/__tests__/products.test.ts:40](src/lib/__tests__/products.test.ts#L40)

```ts
it('moves the flag on update, and leaves it alone when the input omits it', async () => {
	const id = await createProduct({ title: 'Cams', links: [], attributeKeys: ['Size', 'Weight'], variantAttributeKeys: ['Size'] });

	await updateProduct(id, { title: 'Cams', links: [], attributeKeys: [] });
	expect(flags(id)).toEqual({ Size: true, Weight: false });

	await updateProduct(id, { title: 'Cams', links: [], attributeKeys: ['Color'], variantAttributeKeys: ['Color'] });
	expect(flags(id)).toEqual({ Size: false, Weight: false, Color: true });

	await updateProduct(id, { title: 'Cams', links: [], attributeKeys: [], variantAttributeKeys: [] });
	expect(flags(id)).toEqual({ Size: false, Weight: false, Color: false });
});
```

**Evaluation:** Keep.

##### `products` › `updatedAt` › `is refreshed on update and leaves createdAt alone`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `updateProduct` | `updatedAt > stale`, `createdAt === stale` | Integration (DB) | stale 2020 timestamps |

Source: [src/lib/__tests__/products.test.ts:55](src/lib/__tests__/products.test.ts#L55)

```ts
it('is refreshed on update and leaves createdAt alone', async () => {
	const id = await createProduct({ title: 'Rope', links: [], attributeKeys: [] });
	const stale = new Date('2020-01-01T00:00:00Z');
	testDb.update(schema.products).set({ createdAt: stale, updatedAt: stale }).where(eq(schema.products.id, id)).run();

	await updateProduct(id, { title: 'Dynamic rope', links: [], attributeKeys: [] });

	const row = testDb.select().from(schema.products).where(eq(schema.products.id, id)).get()!;
	expect(row.updatedAt.getTime()).toBeGreaterThan(stale.getTime());
	expect(row.createdAt.getTime()).toBe(stale.getTime());
});
```

**Evaluation:** Keep.

##### `products` › `createProduct` › `creates the product with a slug derived from the title`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createProduct` | slug `'edelrid-harness'`, status `'hidden'` | Integration (DB) | `'Edelrid Harness'` |

Source: [src/lib/__tests__/products.test.ts:69](src/lib/__tests__/products.test.ts#L69)

```ts
it('creates the product with a slug derived from the title', async () => {
	const id = await createProduct({
		title: 'Edelrid Harness',
		links: [],
		attributeKeys: [],
	});

	const row = testDb.select().from(schema.products).where(eq(schema.products.id, id)).get();
	expect(row?.slug).toBe('edelrid-harness');
	expect(row?.status).toBe('hidden');
});
```

**Evaluation:** Keep. New products start hidden from the shop.

##### `products` › `createProduct` › `dedupes a title collision by appending a numeric suffix`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createProduct` | `'edelrid-harness-2'` | Integration (DB) | duplicate title |

Source: [src/lib/__tests__/products.test.ts:81](src/lib/__tests__/products.test.ts#L81)

```ts
it('dedupes a title collision by appending a numeric suffix', async () => {
	await createProduct({ title: 'Edelrid Harness', links: [], attributeKeys: [] });
	const secondId = await createProduct({ title: 'Edelrid Harness', links: [], attributeKeys: [] });

	const row = testDb.select().from(schema.products).where(eq(schema.products.id, secondId)).get();
	expect(row?.slug).toBe('edelrid-harness-2');
});
```

**Evaluation:** Keep. Without it the second product would fail with a unique-constraint error.

##### `products` › `createProduct` › `creates product links and a deduped attribute-key template`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createProduct`, `getProductForEdit` | links; keys `[Size, Color]` | Integration (DB) | keys with a duplicate `Size` |

Source: [src/lib/__tests__/products.test.ts:89](src/lib/__tests__/products.test.ts#L89)

```ts
it('creates product links and a deduped attribute-key template', async () => {
	const id = await createProduct({
		title: 'Rain Jacket',
		links: [{ label: 'Manual', url: 'https://example.com/manual' }],
		attributeKeys: ['Size', 'Color', 'Size'],
	});

	const product = await getProductForEdit(id);
	expect(product?.links).toEqual([{ id: expect.any(Number), label: 'Manual', url: 'https://example.com/manual' }]);
	expect(product?.attributeKeys.map((k) => k.name)).toEqual(['Size', 'Color']);
});
```

**Evaluation:** Keep.

##### `products` › `updateProduct` › `replaces links and only adds attribute keys that are new`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `updateProduct` | new links; `[Diameter, Length]` | Integration (DB) |  |

Source: [src/lib/__tests__/products.test.ts:103](src/lib/__tests__/products.test.ts#L103)

```ts
it('replaces links and only adds attribute keys that are new', async () => {
	const id = await createProduct({
		title: 'Climbing Rope',
		links: [{ label: 'Old link', url: 'https://old.example.com' }],
		attributeKeys: ['Diameter'],
	});

	await updateProduct(id, {
		title: 'Climbing Rope',
		links: [{ label: 'New link', url: 'https://new.example.com' }],
		attributeKeys: ['Diameter', 'Length'],
	});

	const product = await getProductForEdit(id);
	expect(product?.links).toEqual([{ id: expect.any(Number), label: 'New link', url: 'https://new.example.com' }]);
	expect(product?.attributeKeys.map((k) => k.name)).toEqual(['Diameter', 'Length']);
});
```

**Evaluation:** Keep.

##### `products` › `updateProduct` › `fans a blank value out to existing items when a new attribute key is added`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `updateProduct` | `[{Color, ''}]` | Integration (DB) | 1 item, key added |

Source: [src/lib/__tests__/products.test.ts:121](src/lib/__tests__/products.test.ts#L121)

```ts
it('fans a blank value out to existing items when a new attribute key is added', async () => {
	const id = await createProduct({ title: 'Harness', links: [], attributeKeys: ['Size'] });
	const [item] = testDb.insert(schema.items).values({ slug: 'harness-m', name: 'Harness M', productId: id }).returning({ id: schema.items.id }).all();

	await updateProduct(id, { title: 'Harness', links: [], attributeKeys: ['Size', 'Color'] });

	const values = testDb
		.select({ name: schema.productAttributeKeys.name, value: schema.itemAttributeValues.value })
		.from(schema.itemAttributeValues)
		.innerJoin(schema.productAttributeKeys, eq(schema.productAttributeKeys.id, schema.itemAttributeValues.attributeId))
		.where(eq(schema.itemAttributeValues.itemId, item.id))
		.all();

	expect(values).toEqual([{ name: 'Color', value: '' }]);
});
```

**Evaluation:** Keep. Every item gets a value row for the new key.

##### `products` › `updateProduct` › `gives keys added on edit distinct sortOrders after the existing ones`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `updateProduct` | sortOrder 0..3 | Integration (DB) | 2 keys, then 2 more |

Source: [src/lib/__tests__/products.test.ts:137](src/lib/__tests__/products.test.ts#L137)

```ts
it('gives keys added on edit distinct sortOrders after the existing ones', async () => {
	const id = await createProduct({ title: 'Harness', links: [], attributeKeys: ['Size', 'Color'] });

	await updateProduct(id, { title: 'Harness', links: [], attributeKeys: ['Size', 'Color', 'Weight', 'Length'] });

	const keys = testDb
		.select({ name: schema.productAttributeKeys.name, sortOrder: schema.productAttributeKeys.sortOrder })
		.from(schema.productAttributeKeys)
		.where(eq(schema.productAttributeKeys.productId, id))
		.orderBy(schema.productAttributeKeys.sortOrder)
		.all();
	expect(keys).toEqual([
		{ name: 'Size', sortOrder: 0 },
		{ name: 'Color', sortOrder: 1 },
		{ name: 'Weight', sortOrder: 2 },
		{ name: 'Length', sortOrder: 3 },
	]);
});
```

**Evaluation:** Keep.

##### `products` › `classification validation` › `rejects an unknown category`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createProduct` | rejects with `ProductInputError` | Integration (DB) | categoryId 999 |

Source: [src/lib/__tests__/products.test.ts:169](src/lib/__tests__/products.test.ts#L169)

```ts
it('rejects an unknown category', async () => {
	await expect(createProduct({ title: 'X', categoryId: 999, links: [], attributeKeys: [] })).rejects.toBeInstanceOf(ProductInputError);
});
```

**Evaluation:** Keep.

##### `products` › `classification validation` › `rejects a subcategory from a different category, on create and update`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createProduct`, `updateProduct` | rejects with `ProductInputError` | Integration (DB) | mismatched ids |

Source: [src/lib/__tests__/products.test.ts:173](src/lib/__tests__/products.test.ts#L173)

```ts
it('rejects a subcategory from a different category, on create and update', async () => {
	const ids = seedCategories();
	const mismatched = { title: 'X', categoryId: ids.apparel, subcategoryId: ids.cams, links: [], attributeKeys: [] };

	await expect(createProduct(mismatched)).rejects.toBeInstanceOf(ProductInputError);

	const id = await createProduct({ title: 'X', categoryId: ids.protection, subcategoryId: ids.cams, links: [], attributeKeys: [] });
	await expect(updateProduct(id, mismatched)).rejects.toBeInstanceOf(ProductInputError);
});
```

**Evaluation:** Keep.

##### `products` › `classification validation` › `rejects a subcategory with no category`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createProduct` | rejects with `ProductInputError` | Integration (DB) |  |

Source: [src/lib/__tests__/products.test.ts:183](src/lib/__tests__/products.test.ts#L183)

```ts
it('rejects a subcategory with no category', async () => {
	const ids = seedCategories();
	await expect(createProduct({ title: 'X', subcategoryId: ids.cams, links: [], attributeKeys: [] })).rejects.toBeInstanceOf(ProductInputError);
});
```

**Evaluation:** Keep.

#### `src/lib/__tests__/productForm.test.ts` (Unit)

##### `parseProductForm` › `rejects a missing title`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `parseProductForm` | `{ok:false, error}` | Unit | empty form |

Source: [src/lib/__tests__/productForm.test.ts:11](src/lib/__tests__/productForm.test.ts#L11)

```ts
it('rejects a missing title', () => {
	const result = parseProductForm(formWith([]));
	expect(result).toEqual({ ok: false, error: 'Product title is required' });
});
```

**Evaluation:** Keep.

##### `parseProductForm` › `pairs linkLabel[]/linkUrl[] by index and drops fully-empty rows`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `parseProductForm` | `links` of length 1 | Unit | 2 rows, 1 empty |

Source: [src/lib/__tests__/productForm.test.ts:16](src/lib/__tests__/productForm.test.ts#L16)

```ts
it('pairs linkLabel[]/linkUrl[] by index and drops fully-empty rows', () => {
	const result = parseProductForm(
		formWith([
			['title', 'Harness'],
			['linkLabel[]', 'Manual'],
			['linkUrl[]', 'https://example.com/manual'],
			['linkLabel[]', ''],
			['linkUrl[]', ''],
		]),
	);
	expect(result.ok).toBe(true);
	if (!result.ok) return;
	expect(result.input.links).toEqual([{ label: 'Manual', url: 'https://example.com/manual' }]);
});
```

**Evaluation:** Keep.

##### `parseProductForm` › `trims and drops empty attribute-key rows`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `parseProductForm` | `['Size']` | Unit | `'  Size '`, `''` |

Source: [src/lib/__tests__/productForm.test.ts:31](src/lib/__tests__/productForm.test.ts#L31)

```ts
it('trims and drops empty attribute-key rows', () => {
	const result = parseProductForm(
		formWith([
			['title', 'Harness'],
			['attributeKey[]', '  Size '],
			['attributeKey[]', ''],
		]),
	);
	expect(result.ok).toBe(true);
	if (!result.ok) return;
	expect(result.input.attributeKeys).toEqual(['Size']);
});
```

**Evaluation:** Keep.

##### `parseProductForm` › `collects variantAttributeKey selections, trimmed and without blanks`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `parseProductForm` | `['#n']`; `[]` | Unit | `' #n '`, `''` |

Source: [src/lib/__tests__/productForm.test.ts:44](src/lib/__tests__/productForm.test.ts#L44)

```ts
it('collects variantAttributeKey selections, trimmed and without blanks', () => {
	const result = parseProductForm(
		formWith([
			['title', 'Cams'],
			['variantAttributeKey', ' #n '],
		]),
	);
	expect(result.ok).toBe(true);
	if (!result.ok) return;
	expect(result.input.variantAttributeKeys).toEqual(['#n']);

	const none = parseProductForm(formWith([['title', 'Cams'], ['variantAttributeKey', '']]));
	expect(none.ok && none.input.variantAttributeKeys).toEqual([]);
});
```

**Evaluation:** Keep.

##### `parseProductForm` › `reads status %j as %s (hidden unless exactly "published")` (5 cases) **(Refactored)**

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `parseProductForm` | `{'published','hidden'}` | Unit | `'published'`, missing, `'hidden'`, `'Published'`, `'archived'` |

Source: [src/lib/__tests__/productForm.test.ts:59](src/lib/__tests__/productForm.test.ts#L59)

```ts
it.each([
	['published', 'published'],
	[undefined, 'hidden'],
	['hidden', 'hidden'],
	['Published', 'hidden'],
	['archived', 'hidden'],
])('reads status %j as %s (hidden unless exactly "published")', (raw, expected) => {
	const entries: [string, string][] = [['title', 'Harness']];
	if (raw !== undefined) entries.push(['status', raw]);
	const result = parseProductForm(formWith(entries));
	expect(result.ok && result.input.status).toBe(expected);
});
```

**Evaluation:** Keep. This was one test that only covered a missing status, so the "published" branch was never run. It now covers both outcomes, a case-mismatch and an unknown value.

##### `parseProductForm` › `parses a positive-integer categoryId and rejects non-positive input`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `parseProductForm` | `3`; `null` | Unit | `'3'`, `'0'` |

Source: [src/lib/__tests__/productForm.test.ts:72](src/lib/__tests__/productForm.test.ts#L72)

```ts
it('parses a positive-integer categoryId and rejects non-positive input', () => {
	const valid = parseProductForm(
		formWith([
			['title', 'Harness'],
			['categoryId', '3'],
		]),
	);
	expect(valid.ok && valid.input.categoryId).toBe(3);

	const invalid = parseProductForm(
		formWith([
			['title', 'Harness'],
			['categoryId', '0'],
		]),
	);
	expect(invalid.ok && invalid.input.categoryId).toBeNull();
});
```

**Evaluation:** Keep.

#### `src/lib/__tests__/wizard.test.ts` (Integration (DB), fresh DB per test)

##### `wizard` › `setItemsProduct` › `wipes and re-blanks attribute values when reassigning from product X to product Y`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `setItemsProduct` | values replaced by Y's keys, all `''` | Integration (DB) | item moved X→Y |

Source: [src/lib/__tests__/wizard.test.ts:67](src/lib/__tests__/wizard.test.ts#L67)

```ts
it('wipes and re-blanks attribute values when reassigning from product X to product Y', async () => {
	const productX = seedProduct(testDb, { slug: 'product-x', title: 'Product X', keys: ['Weight'] });
	const productY = seedProduct(testDb, { slug: 'product-y', title: 'Product Y', keys: ['Color', 'Size'] });
	const itemId = seedItem(testDb, { slug: 'item-1', name: 'Item 1', productId: productX.id });
	for (const keyId of productX.keyIds) {
		testDb.insert(schema.itemAttributeValues).values({ itemId, attributeId: keyId, value: 'old-weight' }).run();
	}

	await setItemsProduct([itemId], productY.id);

	const [row] = testDb.select({ productId: schema.items.productId }).from(schema.items).where(eq(schema.items.id, itemId)).all();
	expect(row.productId).toBe(productY.id);

	const values = attributeValues(testDb, itemId).sort((a, b) => a.name.localeCompare(b.name));
	expect(values).toEqual([
		{ name: 'Color', value: '' },
		{ name: 'Size', value: '' },
	]);
});
```

**Evaluation:** Keep. Stops an item keeping attribute values from its old product.

##### `wizard` › `setItemsProduct` › `in one call mixing an already-on-target item with a reassigning item, only wipes the reassigning one`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `setItemsProduct` | staying item keeps `'kept'`; moving item gets `''` | Integration (DB) | 2 items |

Source: [src/lib/__tests__/wizard.test.ts:87](src/lib/__tests__/wizard.test.ts#L87)

```ts
it('in one call mixing an already-on-target item with a reassigning item, only wipes the reassigning one', async () => {
	const productX = seedProduct(testDb, { slug: 'product-x', title: 'Product X', keys: ['Weight'] });
	const productY = seedProduct(testDb, { slug: 'product-y', title: 'Product Y', keys: ['Color'] });
	// `staying` is already on productY (the target of this call); `moving`
	// is on productX and is actually being reassigned to productY.
	const staying = seedItem(testDb, { slug: 'staying', name: 'Staying', productId: productY.id });
	const moving = seedItem(testDb, { slug: 'moving', name: 'Moving', productId: productX.id });
	for (const keyId of productY.keyIds) {
		testDb.insert(schema.itemAttributeValues).values({ itemId: staying, attributeId: keyId, value: 'kept' }).run();
	}
	for (const keyId of productX.keyIds) {
		testDb.insert(schema.itemAttributeValues).values({ itemId: moving, attributeId: keyId, value: 'old-weight' }).run();
	}

	await setItemsProduct([staying, moving], productY.id);

	const stayingValues = attributeValues(testDb, staying);
	expect(stayingValues).toEqual([{ name: 'Color', value: 'kept' }]);

	const movingValues = attributeValues(testDb, moving);
	expect(movingValues).toEqual([{ name: 'Color', value: '' }]);

	const rows = testDb
		.select({ id: schema.items.id, productId: schema.items.productId })
		.from(schema.items)
		.where(inArray(schema.items.id, [staying, moving]))
		.all();
	expect(rows.every((r) => r.productId === productY.id)).toBe(true);
});
```

**Evaluation:** Keep. Also covers "re-assigning an item to its current product keeps its values" (see Removed).

##### `wizard` › `setItemsProduct` › `rejects assigning an item to a product that already has a non-archived set`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `setItemsProduct` | rejects with `ProductKindConflictError {existing:'set'}`; `productId` stays null | Integration (DB) |  |

Source: [src/lib/__tests__/wizard.test.ts:117](src/lib/__tests__/wizard.test.ts#L117)

```ts
it('rejects assigning an item to a product that already has a non-archived set', async () => {
	const productX = seedProduct(testDb, { slug: 'product-x', title: 'Product X' });
	const itemId = seedItem(testDb, { slug: 'item-1', name: 'Item 1' });
	testDb.insert(schema.sets).values({ slug: 'set-1', name: 'Set 1', productId: productX.id }).run();

	const error = await setItemsProduct([itemId], productX.id).catch((e: unknown) => e);
	expect(error).toBeInstanceOf(ProductKindConflictError);
	expect(error).toMatchObject({ existing: 'set', reason: 'product_has_sets' });

	const [row] = testDb.select({ productId: schema.items.productId }).from(schema.items).where(eq(schema.items.id, itemId)).all();
	expect(row.productId).toBeNull();
});
```

**Evaluation:** Keep. Enforces that a product has either items or sets, never both.

##### `wizard` › `setItemsProduct` › `still allows assigning an item to a product whose only set is archived`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `setItemsProduct` | assignment succeeds | Integration (DB) | archived set |

Source: [src/lib/__tests__/wizard.test.ts:130](src/lib/__tests__/wizard.test.ts#L130)

```ts
it('still allows assigning an item to a product whose only set is archived', async () => {
	const productX = seedProduct(testDb, { slug: 'product-x', title: 'Product X' });
	const itemId = seedItem(testDb, { slug: 'item-1', name: 'Item 1' });
	testDb.insert(schema.sets).values({ slug: 'set-1', name: 'Set 1', productId: productX.id, archived: true }).run();

	await setItemsProduct([itemId], productX.id);

	const [row] = testDb.select({ productId: schema.items.productId }).from(schema.items).where(eq(schema.items.id, itemId)).all();
	expect(row.productId).toBe(productX.id);
});
```

**Evaluation:** Keep.

##### `wizard` › `setBulkAttributeValues` › `applies every key/value pair to every selected item (batched insert produces correct final values)`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `setBulkAttributeValues` | `{ok:true}`; upsert, no duplicates | Integration (DB) | 3 items, 2 pairs, then a re-apply |

Source: [src/lib/__tests__/wizard.test.ts:143](src/lib/__tests__/wizard.test.ts#L143)

```ts
it('applies every key/value pair to every selected item (batched insert produces correct final values)', async () => {
	const product = seedProduct(testDb, { slug: 'product-a', title: 'Product A', keys: ['Weight'] });
	const item1 = seedItem(testDb, { slug: 'item-1', name: 'Item 1', productId: product.id });
	const item2 = seedItem(testDb, { slug: 'item-2', name: 'Item 2', productId: product.id });
	const item3 = seedItem(testDb, { slug: 'item-3', name: 'Item 3', productId: product.id });

	const result = await setBulkAttributeValues([item1, item2, item3], [
		{ key: 'Weight', value: '250g' },
		{ key: 'Color', value: 'Red' },
	]);

	expect(result).toEqual({ ok: true });

	for (const itemId of [item1, item2, item3]) {
		const values = attributeValues(testDb, itemId).sort((a, b) => a.name.localeCompare(b.name));
		expect(values).toEqual([
			{ name: 'Color', value: 'Red' },
			{ name: 'Weight', value: '250g' },
		]);
	}

	// Applying again with a different value should update in place
	// (onConflictDoUpdate), not duplicate rows.
	await setBulkAttributeValues([item1], [{ key: 'Weight', value: '300g' }]);
	const item1Values = attributeValues(testDb, item1).sort((a, b) => a.name.localeCompare(b.name));
	expect(item1Values).toEqual([
		{ name: 'Color', value: 'Red' },
		{ name: 'Weight', value: '300g' },
	]);
});
```

**Evaluation:** Keep.

##### `wizard` › `setBulkAttributeValues` › `returns no_shared_product when items span more than one product`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `setBulkAttributeValues` | `{ok:false,'no_shared_product'}` | Integration (DB) | 2 products |

Source: [src/lib/__tests__/wizard.test.ts:174](src/lib/__tests__/wizard.test.ts#L174)

```ts
it('returns no_shared_product when items span more than one product', async () => {
	const productX = seedProduct(testDb, { slug: 'product-x', title: 'Product X' });
	const productY = seedProduct(testDb, { slug: 'product-y', title: 'Product Y' });
	const item1 = seedItem(testDb, { slug: 'item-1', name: 'Item 1', productId: productX.id });
	const item2 = seedItem(testDb, { slug: 'item-2', name: 'Item 2', productId: productY.id });

	const result = await setBulkAttributeValues([item1, item2], [{ key: 'Weight', value: '1kg' }]);
	expect(result).toEqual({ ok: false, error: 'no_shared_product' });
});
```

**Evaluation:** Keep.

#### `src/lib/__tests__/wizardVariants.test.ts`

##### `wizardVariants` › `updateVariants` › `archives only rows of the given kind`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `updateVariants` | set archived, item not | Integration (DB) | item and set that share id 1 |

Source: [src/lib/__tests__/wizardVariants.test.ts:31](src/lib/__tests__/wizardVariants.test.ts#L31)

```ts
it('archives only rows of the given kind', async () => {
	const { itemId, setId } = seedRows(testDb);

	await updateVariants('set', [setId], { archived: true });

	const [set] = testDb.select({ archived: schema.sets.archived }).from(schema.sets).where(inArray(schema.sets.id, [setId])).all();
	const [item] = testDb.select({ archived: schema.items.archived }).from(schema.items).where(inArray(schema.items.id, [itemId])).all();
	expect(set.archived).toBe(true);
	expect(item.archived).toBe(false);
});
```

**Evaluation:** Keep. Item and set ids overlap, so the kind must decide which table is updated.

##### `wizardVariants` › `updateVariants` › `sets the image only on rows of the given kind`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `updateVariants` | item image set; set image `null` | Integration (DB) |  |

Source: [src/lib/__tests__/wizardVariants.test.ts:42](src/lib/__tests__/wizardVariants.test.ts#L42)

```ts
it('sets the image only on rows of the given kind', async () => {
	const { itemId, setId } = seedRows(testDb);

	await updateVariants('item', [itemId], { imageUrl: '/img/a.jpg' });

	const [item] = testDb.select({ imageUrl: schema.items.imageUrl }).from(schema.items).where(inArray(schema.items.id, [itemId])).all();
	const [set] = testDb.select({ imageUrl: schema.sets.imageUrl }).from(schema.sets).where(inArray(schema.sets.id, [setId])).all();
	expect(item.imageUrl).toBe('/img/a.jpg');
	expect(set.imageUrl).toBeNull();
});
```

**Evaluation:** Keep.

##### `wizardVariants` › `variantRoute` › `maps the URL segment to its kind and rejects anything else`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `variantRoute` | `'item'`, `'set'`, `null` | Unit | `'items'`, `'sets'`, `'constructor'`, `undefined` |

Source: [src/lib/__tests__/wizardVariants.test.ts:55](src/lib/__tests__/wizardVariants.test.ts#L55)

```ts
it('maps the URL segment to its kind and rejects anything else', () => {
	expect(variantRoute('items')?.kind).toBe('item');
	expect(variantRoute('sets')?.kind).toBe('set');
	expect(variantRoute('constructor')).toBeNull();
	expect(variantRoute(undefined)).toBeNull();
});
```

**Evaluation:** Keep. `'constructor'` checks that `Object.prototype` keys aren't treated as routes.

#### `src/lib/__tests__/setWizard.test.ts` (Integration (DB))

##### `setWizard` › `setSetsProduct` › `assigns the set to the product when the product has no items`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `setSetsProduct` | `productId` set | Integration (DB) |  |

Source: [src/lib/__tests__/setWizard.test.ts:41](src/lib/__tests__/setWizard.test.ts#L41)

```ts
it('assigns the set to the product when the product has no items', async () => {
	const productId = seedProduct(testDb, 'product-x');
	const setId = seedSet(testDb, { slug: 'set-1' });

	await setSetsProduct([setId], productId);

	const [row] = testDb.select({ productId: schema.sets.productId }).from(schema.sets).where(eq(schema.sets.id, setId)).all();
	expect(row.productId).toBe(productId);
});
```

**Evaluation:** Keep.

##### `setWizard` › `setSetsProduct` › `rejects assigning a set to a product that already has a non-archived item`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `setSetsProduct` | rejects with `ProductKindConflictError {existing:'item'}`; no write | Integration (DB) |  |

Source: [src/lib/__tests__/setWizard.test.ts:51](src/lib/__tests__/setWizard.test.ts#L51)

```ts
it('rejects assigning a set to a product that already has a non-archived item', async () => {
	const productId = seedProduct(testDb, 'product-x');
	testDb.insert(schema.items).values({ slug: 'item-1', name: 'Item 1', productId }).run();
	const setId = seedSet(testDb, { slug: 'set-1' });

	const error = await setSetsProduct([setId], productId).catch((e: unknown) => e);
	expect(error).toBeInstanceOf(ProductKindConflictError);
	expect(error).toMatchObject({ existing: 'item', reason: 'product_has_items' });

	const [row] = testDb.select({ productId: schema.sets.productId }).from(schema.sets).where(eq(schema.sets.id, setId)).all();
	expect(row.productId).toBeNull();
});
```

**Evaluation:** Keep.

##### `setWizard` › `setSetsProduct` › `still allows assigning a set to a product whose only item is archived`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `setSetsProduct` | success | Integration (DB) |  |

Source: [src/lib/__tests__/setWizard.test.ts:64](src/lib/__tests__/setWizard.test.ts#L64)

```ts
it('still allows assigning a set to a product whose only item is archived', async () => {
	const productId = seedProduct(testDb, 'product-x');
	testDb.insert(schema.items).values({ slug: 'item-1', name: 'Item 1', productId, archived: true }).run();
	const setId = seedSet(testDb, { slug: 'set-1' });

	await setSetsProduct([setId], productId);

	const [row] = testDb.select({ productId: schema.sets.productId }).from(schema.sets).where(eq(schema.sets.id, setId)).all();
	expect(row.productId).toBe(productId);
});
```

**Evaluation:** Keep.

##### `setWizard` › `addSetComponent` › `adds an item, then bumps its quantity when added again`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `addSetComponent` | one row, qty 3 | Integration (DB) | 1 + 2 |

Source: [src/lib/__tests__/setWizard.test.ts:77](src/lib/__tests__/setWizard.test.ts#L77)

```ts
it('adds an item, then bumps its quantity when added again', async () => {
	const [item] = testDb.insert(schema.items).values({ slug: 'item-1', name: 'Item 1' }).returning({ id: schema.items.id }).all();
	const setId = seedSet(testDb, { slug: 'set-1' });

	await addSetComponent(setId, item.id, 1);
	await addSetComponent(setId, item.id, 2);

	const rows = testDb.select({ quantity: schema.setItems.quantity }).from(schema.setItems).where(eq(schema.setItems.setId, setId)).all();
	expect(rows).toEqual([{ quantity: 3 }]);
});
```

**Evaluation:** Keep.

##### `setWizard` › `addSetComponent` › `rejects an archived item`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `addSetComponent` | rejects; no rows | Integration (DB) |  |

Source: [src/lib/__tests__/setWizard.test.ts:88](src/lib/__tests__/setWizard.test.ts#L88)

```ts
it('rejects an archived item', async () => {
	const [item] = testDb
		.insert(schema.items)
		.values({ slug: 'item-1', name: 'Item 1', archived: true })
		.returning({ id: schema.items.id })
		.all();
	const setId = seedSet(testDb, { slug: 'set-1' });

	await expect(addSetComponent(setId, item.id, 1)).rejects.toThrow();
	expect(testDb.select().from(schema.setItems).all()).toEqual([]);
});
```

**Evaluation:** Keep.

##### `setWizard` › `addSetComponent` › `rejects an item that does not exist`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `addSetComponent` | rejects | Integration (DB) | id 999 |

Source: [src/lib/__tests__/setWizard.test.ts:100](src/lib/__tests__/setWizard.test.ts#L100)

```ts
it('rejects an item that does not exist', async () => {
	const setId = seedSet(testDb, { slug: 'set-1' });
	await expect(addSetComponent(setId, 999, 1)).rejects.toThrow();
});
```

**Evaluation:** Keep.

#### `src/lib/__tests__/units.test.ts` (Integration (DB), fresh DB per test **(Refactored)**)

Second pass: the file used to share one database across all its tests, and three of them read state left by earlier ones, so they failed when run in a different order (1 to 5 failures in 3 random orders). Each test now gets a fresh database seeded with item 1 and its 3 units, and sets up anything else it needs itself.

##### `stock derived from units` › `counts only active units, so out-of-service and retired units leave stock`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `setUnitStatus`, `getStockCounts` | 3→2→1→2 | Integration (DB) | status changes |

Source: [src/lib/__tests__/units.test.ts:30](src/lib/__tests__/units.test.ts#L30)

```ts
it('counts only active units, so out-of-service and retired units leave stock', async () => {
	expect(getStockCounts([1]).get(1)).toBe(3);
	await setUnitStatus(1, 'out_of_service', ADMIN, 'Sling worn');
	expect(getStockCounts([1]).get(1)).toBe(2);
	await setUnitStatus(2, 'retired', ADMIN);
	expect(getStockCounts([1]).get(1)).toBe(1);
	await setUnitStatus(1, 'active', ADMIN, 'Sling replaced');
	expect(getStockCounts([1]).get(1)).toBe(2);
});
```

**Evaluation:** Keep. Stock comes from units.

##### `stock derived from units` › `posts every status change as a note on the unit, newest first` **(Refactored)**

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `setUnitStatus`, `listUnitNotes` | exact note texts | Integration (DB) | its own 3 status changes |

Source: [src/lib/__tests__/units.test.ts:40](src/lib/__tests__/units.test.ts#L40)

```ts
it('posts every status change as a note on the unit, newest first', async () => {
	await setUnitStatus(1, 'out_of_service', ADMIN, 'Sling worn');
	await setUnitStatus(2, 'retired', ADMIN);
	await setUnitStatus(1, 'active', ADMIN, 'Sling replaced');
	expect((await notesOf(1)).map((note) => note.content)).toEqual([
		'Status: Out of service → Active — Sling replaced',
		'Status: Active → Out of service — Sling worn',
	]);
	expect((await notesOf(1))[0]).toMatchObject({ authorId: 'admin-1', authorName: 'Ada Admin', unitId: 1, pinnedAt: null });
	expect((await notesOf(2)).map((note) => note.content)).toEqual(['Status: Active → Retired']);
});
```

**Evaluation:** Keep. It used to read the notes written by the previous test; it now makes its own status changes.

##### `stock derived from units` › `createUnits adds a batch sharing the given fields` **(Refactored)**

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createUnits` | 2 ids; blank serial → `null`; stock 3→5 | Integration (DB) | count 2 |

Source: [src/lib/__tests__/units.test.ts:52](src/lib/__tests__/units.test.ts#L52)

```ts
it('createUnits adds a batch sharing the given fields', async () => {
	const ids = await createUnits(1, 2, { brand: 'DMM', model: 'Dragon 2', purchasedAt: '2026-05-01', serialNumber: '  ' });
	expect(ids).toHaveLength(2);
	const rows = await listUnitsForItem(1);
	expect(rows.filter((row) => ids.includes(row.id))).toEqual([
		expect.objectContaining({ brand: 'DMM', model: 'Dragon 2', purchasedAt: '2026-05-01', serialNumber: null, status: 'active', opts: {} }),
		expect.objectContaining({ brand: 'DMM', model: 'Dragon 2', purchasedAt: '2026-05-01', serialNumber: null, status: 'active', opts: {} }),
	]);
	expect(getStockCounts([1]).get(1)).toBe(5);
});
```

**Evaluation:** Keep. The expected stock used to depend on the previous test having retired a unit.

##### `stock derived from units` › `createItem gives a new item one placeholder unit by default`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createItem` | stock 1; 3 | Integration (DB) | default; `unitCount: 3` |

Source: [src/lib/__tests__/units.test.ts:63](src/lib/__tests__/units.test.ts#L63)

```ts
it('createItem gives a new item one placeholder unit by default', async () => {
	const itemId = await createItem({ name: 'Ice Axe' });
	expect(getStockCounts([itemId]).get(itemId)).toBe(1);
	const withThree = await createItem({ name: 'Rope', unitCount: 3 });
	expect(getStockCounts([withThree]).get(withThree)).toBe(3);
});
```

**Evaluation:** Keep.

##### `getOverbookedOrders` › `lists the orders a lowered stock no longer covers, and nothing while stock suffices`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getOverbookedOrders` | `[]`, then `['11AAM','22BBM']` | Integration (DB) | stock 2→1; 3 orders |

Source: [src/lib/__tests__/units.test.ts:72](src/lib/__tests__/units.test.ts#L72)

```ts
it('lists the orders a lowered stock no longer covers, and nothing while stock suffices', async () => {
	const TODAY = '2026-10-12';
	const [item] = await insertItems(db, { slug: 'harness', name: 'Harness', stockCount: 2 });
	const [harnessUnitA] = await listUnitsForItem(item.id);
	await db.insert(users).values({ id: 'member', email: 'm@example.com' });
	const [early] = await db
		.insert(orders)
		.values({ orderCode: '11AAM', userId: 'member', status: 'scheduled', fromDate: '2026-10-20', toDate: '2026-10-22' })
		.returning();
	const [overlapping] = await db
		.insert(orders)
		.values({ orderCode: '22BBM', userId: 'member', status: 'requested', fromDate: '2026-10-21', toDate: '2026-10-25' })
		.returning();
	await db.insert(orders).values({ orderCode: '33CCM', userId: 'member', status: 'requested', fromDate: '2026-11-10', toDate: '2026-11-11' });
	await db.insert(orderItems).values([
		{ orderId: early.id, itemId: item.id, requestedQuantity: 1 },
		{ orderId: overlapping.id, itemId: item.id, requestedQuantity: 1 },
		{ orderId: 3, itemId: item.id, requestedQuantity: 1 },
	]);

	expect(getOverbookedOrders(item.id, 60, { today: TODAY })).toEqual([]);

	await setUnitStatus(harnessUnitA.id, 'out_of_service', ADMIN, 'Inspection');
	// One unit left: the two overlapping orders collide on 21–22 Oct; the
	// November order alone fits.
	expect(getOverbookedOrders(item.id, 60, { today: TODAY }).map((o) => o.orderCode)).toEqual(['11AAM', '22BBM']);
});
```

**Evaluation:** Keep. Warns the admin before a unit is taken out of service.

##### `unit notes are messages` › `keeps unit notes off the hub board, and hub posts out of unit notes`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `listMessages`, `listUnitNotes` | disjoint lists | Integration (DB) |  |

Source: [src/lib/__tests__/units.test.ts:102](src/lib/__tests__/units.test.ts#L102)

```ts
it('keeps unit notes off the hub board, and hub posts out of unit notes', async () => {
	await createMessage('Hub: closed Friday', 'Mod', 'mod-1');
	await createMessage('Inspected, OK', ADMIN.name, ADMIN.id, 3);
	expect((await listMessages()).map((m) => m.content)).toEqual(['Hub: closed Friday']);
	expect((await notesOf(3)).map((m) => m.content)).toEqual(['Inspected, OK']);
});
```

**Evaluation:** Keep.

##### `unit notes are messages` › `posts the reason as a note even when the status is unchanged, and nothing without one`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `setUnitStatus` | note added / not added | Integration (DB) |  |

Source: [src/lib/__tests__/units.test.ts:109](src/lib/__tests__/units.test.ts#L109)

```ts
it('posts the reason as a note even when the status is unchanged, and nothing without one', async () => {
	await setUnitStatus(3, 'active', ADMIN, 'Re-inspected, still fine');
	expect((await notesOf(3))[0].content).toBe('Re-inspected, still fine');
	const before = (await notesOf(3)).length;
	await setUnitStatus(3, 'active', ADMIN);
	expect(await notesOf(3)).toHaveLength(before);
});
```

**Evaluation:** Keep.

##### `unit notes are messages` › `a note must point at a real unit`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createMessage` | rejects (foreign key) | Integration (DB) | unitId 9999 |

Source: [src/lib/__tests__/units.test.ts:117](src/lib/__tests__/units.test.ts#L117)

```ts
it('a note must point at a real unit', async () => {
	await expect(createMessage('Orphan', ADMIN.name, ADMIN.id, 9999)).rejects.toThrow();
});
```

**Evaluation:** Keep.

##### `unit fields` › `stores opts as a key/value object, e.g. a cut rope length`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `updateUnit`, `getUnit` | `{length:'58 m'}` | Integration (DB) | keys and values padded with spaces; an empty key |

Source: [src/lib/__tests__/units.test.ts:123](src/lib/__tests__/units.test.ts#L123)

```ts
it('stores opts as a key/value object, e.g. a cut rope length', async () => {
	await updateUnit(3, { marking: 'Red and white tape', opts: { ' length ': ' 58 m ', '': 'dropped' } });
	expect(await getUnit(3)).toMatchObject({ marking: 'Red and white tape', opts: { length: '58 m' } });
});
```

**Evaluation:** Keep. Also covers `normalizeOpts`, which only `updateUnit` uses.

##### `unit fields` › `rejects malformed, impossible and future dates`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `updateUnit` | rejects with `/real date/`, `/future/` | Integration (DB) | `2026/01/01`, `2026-02-31`, `2999-01-01` |

Source: [src/lib/__tests__/units.test.ts:128](src/lib/__tests__/units.test.ts#L128)

```ts
it('rejects malformed, impossible and future dates', async () => {
	await expect(updateUnit(3, { manufacturedAt: '2026/01/01' })).rejects.toThrow(/real date/);
	await expect(updateUnit(3, { purchasedAt: '2026-02-31' })).rejects.toThrow(/real date/);
	await expect(updateUnit(3, { purchasedAt: '2999-01-01' })).rejects.toThrow(/future/);
});
```

**Evaluation:** Keep.

##### `unit fields` › `reports a missing unit instead of silently doing nothing`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `updateUnit`, `setUnitStatus` | `false`, `false`, `true` | Integration (DB) | 9999; 3 |

Source: [src/lib/__tests__/units.test.ts:134](src/lib/__tests__/units.test.ts#L134)

```ts
it('reports a missing unit instead of silently doing nothing', async () => {
	expect(await updateUnit(9999, { brand: 'X' })).toBe(false);
	expect(await setUnitStatus(9999, 'retired', ADMIN)).toBe(false);
	expect(await updateUnit(3, { brand: 'DMM' })).toBe(true);
});
```

**Evaluation:** Keep.

##### `unit fields` › `the db itself rejects an unknown status or non-object opts`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| DB CHECK constraints | constraint errors | Integration (DB) | raw SQL |

Source: [src/lib/__tests__/units.test.ts:140](src/lib/__tests__/units.test.ts#L140)

```ts
it('the db itself rejects an unknown status or non-object opts', () => {
	// Drizzle wraps the sqlite error; the CHECK failure is its cause.
	const sqliteError = (run: () => unknown) => {
		try {
			run();
		} catch (error) {
			return String((error as { cause?: unknown }).cause ?? error);
		}
		return 'did not throw';
	};
	expect(sqliteError(() => db.run(sql`update units set status = 'lost' where id = 3`))).toMatch(/CHECK constraint failed: units_status_valid/);
	expect(sqliteError(() => db.update(units).set({ opts: [] as unknown as Record<string, string> }).where(eq(units.id, 3)).run())).toMatch(
		/CHECK constraint failed: units_opts_is_object/,
	);
});
```

**Evaluation:** Keep. Checks the schema's safety net.

##### `unit fields` › `listAllUnits lists every unit across items, by id, with its item` **(Refactored)**

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `listAllUnits` | ids `[1..5]`; each unit paired with its item | Integration (DB) | 2 items (3 + 2 units) |

Source: [src/lib/__tests__/units.test.ts:156](src/lib/__tests__/units.test.ts#L156)

```ts
it('listAllUnits lists every unit across items, by id, with its item', async () => {
	await insertItems(db, { slug: 'harness', name: 'Harness', stockCount: 2 });
	const rows = await listAllUnits();
	const ids = rows.map((row) => row.unit.id);
	expect(ids).toEqual([...ids].sort((a, b) => a - b));
	expect(ids).toHaveLength(db.select().from(units).all().length);
	expect(ids).toEqual([1, 2, 3, 4, 5]);
	expect(new Set(rows.map((row) => row.item.name))).toEqual(new Set(['Dragon Cam #2', 'Harness']));
	// Full unit rows (what UnitRow renders), each paired with its own item.
	const unit3 = rows.find((row) => row.unit.id === 3);
	expect(unit3?.unit).toEqual(await getUnit(3));
	expect(unit3?.item).toEqual({ id: 1, name: 'Dragon Cam #2', archived: false });
	expect(rows.every((row) => row.item.id === row.unit.itemId)).toBe(true);
});
```

**Evaluation:** Keep. It used to expect items created by four earlier tests; it now seeds its own second item.

##### `unit fields` › `parseOptsFields pairs names with values and skips fully blank rows`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `parseOptsFields` | records | Integration (DB) |  |

Source: [src/lib/__tests__/units.test.ts:171](src/lib/__tests__/units.test.ts#L171)

```ts
it('parseOptsFields pairs names with values and skips fully blank rows', () => {
	expect(parseOptsFields([' Length ', '', 'Colour'], [' 58 m ', '', 'red'])).toEqual({ Length: '58 m', Colour: 'red' });
	expect(parseOptsFields([], [])).toEqual({});
});
```

**Evaluation:** Keep.

##### `unit fields` › `parseOptsFields rejects a value without a name, or the same name twice`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `parseOptsFields` | throws | Integration (DB) |  |

Source: [src/lib/__tests__/units.test.ts:176](src/lib/__tests__/units.test.ts#L176)

```ts
it('parseOptsFields rejects a value without a name, or the same name twice', () => {
	expect(() => parseOptsFields(['', 'x'], ['58 m', '1'])).toThrow(/needs a name/);
	expect(() => parseOptsFields(['Length', ' Length'], ['58 m', '60 m'])).toThrow(/twice/);
});
```

**Evaluation:** Keep.

#### `src/lib/__tests__/uploads.test.ts`

##### `sniffImageType` › `recognises supported raster formats by their leading bytes`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `sniffImageType` | all 5 extensions | Unit | magic bytes for each format |

Source: [src/lib/__tests__/uploads.test.ts:11](src/lib/__tests__/uploads.test.ts#L11)

```ts
it('recognises supported raster formats by their leading bytes', () => {
  expect(sniffImageType(PNG)).toBe('png');
  expect(sniffImageType(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpg');
  expect(sniffImageType(bytes('GIF89a....'))).toBe('gif');
  expect(sniffImageType(bytes('RIFF\0\0\0\0WEBPVP8 '))).toBe('webp');
  expect(sniffImageType(bytes('\0\0\0\x1cftypavif'))).toBe('avif');
});
```

**Evaluation:** Keep.

##### `sniffImageType` › `rejects SVG, HTML and other non-images regardless of filename`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `sniffImageType` | `null` | Unit | SVG, HTML, empty |

Source: [src/lib/__tests__/uploads.test.ts:19](src/lib/__tests__/uploads.test.ts#L19)

```ts
it('rejects SVG, HTML and other non-images regardless of filename', () => {
  expect(sniffImageType(bytes('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
  expect(sniffImageType(bytes('<!doctype html><script>'))).toBeNull();
  expect(sniffImageType(new Uint8Array())).toBeNull();
});
```

**Evaluation:** Keep. Security: blocks stored XSS through uploads.

##### `uploadFilename` › `slugifies the base name, adds a random suffix and the sniffed extension`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `uploadFilename` | regex | Unit | a name with non-ASCII characters and `.JPEG` |

Source: [src/lib/__tests__/uploads.test.ts:27](src/lib/__tests__/uploads.test.ts#L27)

```ts
it('slugifies the base name, adds a random suffix and the sniffed extension', () => {
  expect(uploadFilename('Edelrid Harness (grønn).JPEG', 'jpg')).toMatch(/^edelrid-harness-gr-nn-[0-9a-f]{6}\.jpg$/);
});
```

**Evaluation:** Keep.

##### `uploadFilename` › `ignores the client extension and strips path tricks`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `uploadFilename` | regex | Unit | `../../evil.svg`, `....` |

Source: [src/lib/__tests__/uploads.test.ts:31](src/lib/__tests__/uploads.test.ts#L31)

```ts
it('ignores the client extension and strips path tricks', () => {
  expect(uploadFilename('../../evil.svg', 'png')).toMatch(/^evil-[0-9a-f]{6}\.png$/);
  expect(uploadFilename('....', 'gif')).toMatch(/^image-[0-9a-f]{6}\.gif$/);
});
```

**Evaluation:** Keep. Security: path traversal.

##### `saveImageUpload` › `stores a valid image and returns its /media URL`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `saveImageUpload` | `{ok:true}`; file on disk matches | Integration (FS) | PNG |

Source: [src/lib/__tests__/uploads.test.ts:46](src/lib/__tests__/uploads.test.ts#L46)

```ts
it('stores a valid image and returns its /media URL', async () => {
  const result = await saveImageUpload(new File([PNG], 'Rope.png'), dir);
  expect(result.ok).toBe(true);
  if (!result.ok) return;
  expect(result.url).toBe(`/media/${result.name}`);
  expect(readdirSync(dir)).toEqual([result.name]);
  expect(new Uint8Array(readFileSync(join(dir, result.name)))).toEqual(PNG);
});
```

**Evaluation:** Keep.

##### `saveImageUpload` › `rejects unsupported, empty and oversized files without writing`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `saveImageUpload` | all 3 error codes; directory empty | Integration (FS) | SVG, 0 bytes, `MAX+header` |

Source: [src/lib/__tests__/uploads.test.ts:55](src/lib/__tests__/uploads.test.ts#L55)

```ts
it('rejects unsupported, empty and oversized files without writing', async () => {
  expect(await saveImageUpload(new File([bytes('<svg/>')], 'x.png'), dir)).toEqual({ ok: false, error: 'unsupported_type' });
  expect(await saveImageUpload(new File([], 'x.png'), dir)).toEqual({ ok: false, error: 'empty' });
  const huge = new File([PNG, new Uint8Array(MAX_UPLOAD_BYTES)], 'big.png');
  expect(await saveImageUpload(huge, dir)).toEqual({ ok: false, error: 'too_large' });
  expect(readdirSync(dir)).toEqual([]);
});
```

**Evaluation:** Keep.

##### `contentTypeForUpload` › `maps served extensions and refuses anything else`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `contentTypeForUpload` | `image/png`, `image/jpeg`, `null` | Unit |  |

Source: [src/lib/__tests__/uploads.test.ts:65](src/lib/__tests__/uploads.test.ts#L65)

```ts
it('maps served extensions and refuses anything else', () => {
  expect(contentTypeForUpload('a.png')).toBe('image/png');
  expect(contentTypeForUpload('a.JPEG')).toBe('image/jpeg');
  expect(contentTypeForUpload('a.svg')).toBeNull();
  expect(contentTypeForUpload('noext')).toBeNull();
});
```

**Evaluation:** Keep.

#### `src/lib/__tests__/fileExplorer.test.ts` (Integration (FS), except the `FILE_ROOTS` tests)

##### `buildFileTree` › `lists files and directories, directories first then alphabetically`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `buildFileTree` | ordered nodes | Integration (FS) | 2 dirs, 2 files |

Source: [src/lib/__tests__/fileExplorer.test.ts:21](src/lib/__tests__/fileExplorer.test.ts#L21)

```ts
it('lists files and directories, directories first then alphabetically', () => {
  writeFileSync(join(root, 'b.txt'), '');
  writeFileSync(join(root, 'a.txt'), '');
  mkdirSync(join(root, 'zeta'));
  mkdirSync(join(root, 'alpha'));

  const tree = buildFileTree(root);

  expect(tree.map((n) => [n.name, n.type])).toEqual([
    ['alpha', 'directory'],
    ['zeta', 'directory'],
    ['a.txt', 'file'],
    ['b.txt', 'file'],
  ]);
});
```

**Evaluation:** Keep.

##### `buildFileTree` › `lists only the top level, flagging directories with public children via hasChildren`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `buildFileTree` | `hasChildren` true/false | Integration (FS) |  |

Source: [src/lib/__tests__/fileExplorer.test.ts:37](src/lib/__tests__/fileExplorer.test.ts#L37)

```ts
it('lists only the top level, flagging directories with public children via hasChildren', () => {
  mkdirSync(join(root, 'sub'));
  writeFileSync(join(root, 'sub', 'nested.txt'), '');
  mkdirSync(join(root, 'empty-dir'));

  const tree = buildFileTree(root);

  expect(tree).toEqual([
    { name: 'empty-dir', path: 'empty-dir', type: 'directory', hasChildren: false },
    { name: 'sub', path: 'sub', type: 'directory', hasChildren: true },
  ]);
});
```

**Evaluation:** Keep.

##### `buildFileTree` › `excludes dotfiles and dotdirs ("public" items only)`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `buildFileTree` | only visible files | Integration (FS) | `.env`, `.git` |

Source: [src/lib/__tests__/fileExplorer.test.ts:50](src/lib/__tests__/fileExplorer.test.ts#L50)

```ts
it('excludes dotfiles and dotdirs ("public" items only)', () => {
  writeFileSync(join(root, '.env'), 'SECRET=1');
  mkdirSync(join(root, '.git'));
  writeFileSync(join(root, '.git', 'config'), '');
  writeFileSync(join(root, 'visible.txt'), '');

  const tree = buildFileTree(root);

  expect(tree).toEqual([{ name: 'visible.txt', path: 'visible.txt', type: 'file' }]);
});
```

**Evaluation:** Keep. Security: `.env` must never be listed.

##### `buildFileTree` › `drops a symlink that resolves outside the fixed root`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `buildFileTree` | `[]` | Integration (FS) | file symlink out of root |

Source: [src/lib/__tests__/fileExplorer.test.ts:61](src/lib/__tests__/fileExplorer.test.ts#L61)

```ts
it('drops a symlink that resolves outside the fixed root', () => {
  writeFileSync(join(outsideRoot, 'secret.txt'), 'nope');
  symlinkSync(join(outsideRoot, 'secret.txt'), join(root, 'escape.txt'));

  const tree = buildFileTree(root);

  expect(tree).toEqual([]);
});
```

**Evaluation:** Keep. Security.

##### `buildFileTree` › `drops a symlinked directory that resolves outside the fixed root`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `buildFileTree` | `[]` | Integration (FS) | dir symlink out of root |

Source: [src/lib/__tests__/fileExplorer.test.ts:70](src/lib/__tests__/fileExplorer.test.ts#L70)

```ts
it('drops a symlinked directory that resolves outside the fixed root', () => {
  symlinkSync(outsideRoot, join(root, 'escape-dir'), 'dir');

  const tree = buildFileTree(root);

  expect(tree).toEqual([]);
});
```

**Evaluation:** Keep. Security.

##### `buildFileTree` › `follows a symlink that stays inside the fixed root`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `buildFileTree` | node with the resolved path | Integration (FS) |  |

Source: [src/lib/__tests__/fileExplorer.test.ts:78](src/lib/__tests__/fileExplorer.test.ts#L78)

```ts
it('follows a symlink that stays inside the fixed root', () => {
  mkdirSync(join(root, 'real'));
  writeFileSync(join(root, 'real', 'file.txt'), 'ok');
  symlinkSync(join(root, 'real', 'file.txt'), join(root, 'link.txt'));

  const tree = buildFileTree(root);
  const link = tree.find((n) => n.name === 'link.txt');

  expect(link).toEqual({ name: 'link.txt', path: 'real/file.txt', type: 'file' });
});
```

**Evaluation:** Keep.

##### `listChildren` › `lists a subdirectory's immediate children, relative to root`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `listChildren` | 2 nodes | Integration (FS) |  |

Source: [src/lib/__tests__/fileExplorer.test.ts:104](src/lib/__tests__/fileExplorer.test.ts#L104)

```ts
it("lists a subdirectory's immediate children, relative to root", () => {
  mkdirSync(join(root, 'sub'));
  writeFileSync(join(root, 'sub', 'nested.txt'), '');
  mkdirSync(join(root, 'sub', 'deeper'));
  writeFileSync(join(root, 'sub', 'deeper', 'ignored.txt'), '');

  expect(listChildren(root, 'sub')).toEqual([
    { name: 'deeper', path: 'sub/deeper', type: 'directory', hasChildren: true },
    { name: 'nested.txt', path: 'sub/nested.txt', type: 'file' },
  ]);
});
```

**Evaluation:** Keep.

##### `listChildren` › `rejects a path containing a ".." segment`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `listChildren` | throws | Integration (FS) | `sub/../..` |

Source: [src/lib/__tests__/fileExplorer.test.ts:116](src/lib/__tests__/fileExplorer.test.ts#L116)

```ts
it('rejects a path containing a ".." segment', () => {
  mkdirSync(join(root, 'sub'));

  expect(() => listChildren(root, 'sub/../..')).toThrow();
});
```

**Evaluation:** Keep. Security.

##### `listChildren` › `rejects a subPath that resolves outside root via a symlink`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `listChildren` | throws | Integration (FS) |  |

Source: [src/lib/__tests__/fileExplorer.test.ts:122](src/lib/__tests__/fileExplorer.test.ts#L122)

```ts
it('rejects a subPath that resolves outside root via a symlink', () => {
  symlinkSync(outsideRoot, join(root, 'escape-dir'), 'dir');

  expect(() => listChildren(root, 'escape-dir')).toThrow();
});
```

**Evaluation:** Keep. Security.

##### `listChildren` › `rejects a subPath that points at a file, not a directory`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `listChildren` | throws | Integration (FS) |  |

Source: [src/lib/__tests__/fileExplorer.test.ts:128](src/lib/__tests__/fileExplorer.test.ts#L128)

```ts
it('rejects a subPath that points at a file, not a directory', () => {
  writeFileSync(join(root, 'a.txt'), '');

  expect(() => listChildren(root, 'a.txt')).toThrow();
});
```

**Evaluation:** Keep.

##### `listChildren` › `rejects a subPath that does not exist`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `listChildren` | throws | Integration (FS) |  |

Source: [src/lib/__tests__/fileExplorer.test.ts:134](src/lib/__tests__/fileExplorer.test.ts#L134)

```ts
it('rejects a subPath that does not exist', () => {
  expect(() => listChildren(root, 'nope')).toThrow();
});
```

**Evaluation:** Keep.

##### `listChildren` › `lists the root itself for an empty subPath`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `listChildren` | 1 node | Integration (FS) | `''` |

Source: [src/lib/__tests__/fileExplorer.test.ts:138](src/lib/__tests__/fileExplorer.test.ts#L138)

```ts
it('lists the root itself for an empty subPath', () => {
  writeFileSync(join(root, 'a.txt'), '');

  expect(listChildren(root, '')).toEqual([{ name: 'a.txt', path: 'a.txt', type: 'file' }]);
});
```

**Evaluation:** Keep.

##### `listChildren` › `lists only image files (but every directory) with imagesOnly`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `listChildren` | `[sub, logo.svg, photo.JPG]` | Integration (FS) |  |

Source: [src/lib/__tests__/fileExplorer.test.ts:144](src/lib/__tests__/fileExplorer.test.ts#L144)

```ts
it('lists only image files (but every directory) with imagesOnly', () => {
  writeFileSync(join(root, 'notes.txt'), '');
  writeFileSync(join(root, 'photo.JPG'), '');
  writeFileSync(join(root, 'logo.svg'), '');
  mkdirSync(join(root, 'sub'));

  expect(listChildren(root, '', { imagesOnly: true }).map((n) => n.name)).toEqual(['sub', 'logo.svg', 'photo.JPG']);
});
```

**Evaluation:** Keep.

##### `FILE_ROOTS` › `only accepts known root keys`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `isFileRootKey` | `{true,false}` | Unit | `'../etc'`, `'constructor'` |

Source: [src/lib/__tests__/fileExplorer.test.ts:155](src/lib/__tests__/fileExplorer.test.ts#L155)

```ts
it('only accepts known root keys', () => {
  expect(isFileRootKey('uploads')).toBe(true);
  expect(isFileRootKey('site-images')).toBe(true);
  expect(isFileRootKey('../etc')).toBe(false);
  expect(isFileRootKey('constructor')).toBe(false);
});
```

**Evaluation:** Keep (Unit).

##### `FILE_ROOTS` › `builds served URLs from a root-relative path`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `fileUrl` | encoded URLs | Unit | a name with a space |

Source: [src/lib/__tests__/fileExplorer.test.ts:162](src/lib/__tests__/fileExplorer.test.ts#L162)

```ts
it('builds served URLs from a root-relative path', () => {
  expect(fileUrl('uploads', 'rope 60m.png')).toBe('/media/rope%2060m.png');
  expect(fileUrl('site-images', 'product/dragon1.webp')).toBe('/product/dragon1.webp');
});
```

**Evaluation:** Keep (Unit).

#### `src/lib/__tests__/shop.test.ts` (Unit)

##### `groupShopItemsByProduct` › `preserves the order of first appearance across distinct products`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `groupShopItemsByProduct` | `[20, 10]` | Unit | 3 items over 2 products |

Source: [src/lib/__tests__/shop.test.ts:22](src/lib/__tests__/shop.test.ts#L22)

```ts
it('preserves the order of first appearance across distinct products', () => {
	const items = [
		makeItem({ id: 1, productId: 20, productTitle: 'Rope' }),
		makeItem({ id: 2, productId: 10, productTitle: 'Cam' }),
		makeItem({ id: 3, productId: 20, productTitle: 'Rope' }),
	];

	const grouped = groupShopItemsByProduct(items);
	expect(grouped.map((g) => g.productId)).toEqual([20, 10]);
});
```

**Evaluation:** Keep. Also shows that items of one product collapse into one row (see Removed).

##### `groupShopItemsByProduct` › `picks the first in-stock item as the representative`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `groupShopItemsByProduct` | id 2 and its image | Unit |  |

Source: [src/lib/__tests__/shop.test.ts:33](src/lib/__tests__/shop.test.ts#L33)

```ts
it('picks the first in-stock item as the representative', () => {
	const items = [
		makeItem({ id: 1, productId: 10, inStock: 0, imageUrl: 'out-of-stock.jpg' }),
		makeItem({ id: 2, productId: 10, inStock: 3, imageUrl: 'in-stock.jpg' }),
	];

	const grouped = groupShopItemsByProduct(items);
	expect(grouped[0].representativeItemId).toBe(2);
	expect(grouped[0].imageUrl).toBe('in-stock.jpg');
});
```

**Evaluation:** Keep. The shop card shows a variant the member can actually rent.

##### `groupShopItemsByProduct` › `falls back to the first item when none are in stock`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `groupShopItemsByProduct` | id 1 | Unit |  |

Source: [src/lib/__tests__/shop.test.ts:44](src/lib/__tests__/shop.test.ts#L44)

```ts
it('falls back to the first item when none are in stock', () => {
	const items = [
		makeItem({ id: 1, productId: 10, inStock: 0, imageUrl: 'first.jpg' }),
		makeItem({ id: 2, productId: 10, inStock: 0, imageUrl: 'second.jpg' }),
	];

	const grouped = groupShopItemsByProduct(items);
	expect(grouped[0].representativeItemId).toBe(1);
	expect(grouped[0].imageUrl).toBe('first.jpg');
});
```

**Evaluation:** Keep.

##### `groupShopItemsByProduct` › `sums inStock across every item in the group`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `groupShopItemsByProduct` | `inStock 7`, `variantCount 3` | Unit |  |

Source: [src/lib/__tests__/shop.test.ts:55](src/lib/__tests__/shop.test.ts#L55)

```ts
it('sums inStock across every item in the group', () => {
	const items = [
		makeItem({ id: 1, productId: 10, inStock: 2 }),
		makeItem({ id: 2, productId: 10, inStock: 0 }),
		makeItem({ id: 3, productId: 10, inStock: 5 }),
	];

	const grouped = groupShopItemsByProduct(items);
	expect(grouped[0].inStock).toBe(7);
	expect(grouped[0].variantCount).toBe(3);
});
```

**Evaluation:** Keep.

##### `pickInitialVariant` › `defaults to the first item, else the first set, else null`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `pickInitialVariant` | item / set / `null` | Unit |  |

Source: [src/lib/__tests__/shop.test.ts:75](src/lib/__tests__/shop.test.ts#L75)

```ts
it('defaults to the first item, else the first set, else null', () => {
	expect(pick({ items, sets: [] }, '')).toEqual({ kind: 'item', id: 1, imageUrl: null });
	expect(pick({ items: [], sets }, '')).toMatchObject({ kind: 'set', id: 7 });
	expect(pick({ items: [], sets: [] }, '?item=1')).toBeNull();
});
```

**Evaluation:** Keep.

##### `pickInitialVariant` › `preselects a matching ?item= or ?set=`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `pickInitialVariant` | the matching variant | Unit |  |

Source: [src/lib/__tests__/shop.test.ts:81](src/lib/__tests__/shop.test.ts#L81)

```ts
it('preselects a matching ?item= or ?set=', () => {
	expect(pick({ items, sets: [] }, '?item=2')).toEqual({ kind: 'item', id: 2, imageUrl: '/two.jpg' });
	expect(pick({ items: [], sets }, '?set=8')).toMatchObject({ kind: 'set', id: 8 });
});
```

**Evaluation:** Keep.

##### `pickInitialVariant` › `falls back to the first variant for an unknown id or the other kind`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `pickInitialVariant` | the first variant | Unit | `99`, `abc`, the wrong kind |

Source: [src/lib/__tests__/shop.test.ts:86](src/lib/__tests__/shop.test.ts#L86)

```ts
it('falls back to the first variant for an unknown id or the other kind', () => {
	expect(pick({ items, sets: [] }, '?item=99')).toMatchObject({ kind: 'item', id: 1 });
	expect(pick({ items, sets: [] }, '?item=abc')).toMatchObject({ kind: 'item', id: 1 });
	expect(pick({ items, sets }, '?set=8')).toMatchObject({ kind: 'item', id: 1 });
	expect(pick({ items: [], sets }, '?item=8')).toMatchObject({ kind: 'set', id: 7 });
});
```

**Evaluation:** Keep.

#### `src/lib/__tests__/sets.test.ts`

##### `computeSetAvailability` › `returns 0/0 for a set with no children`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `computeSetAvailability` | `{0,0}` | Unit | `[]` |

Source: [src/lib/__tests__/sets.test.ts:87](src/lib/__tests__/sets.test.ts#L87)

```ts
it('returns 0/0 for a set with no children', () => {
	expect(computeSetAvailability([], new Map())).toEqual({ stockCount: 0, inStock: 0 });
});
```

**Evaluation:** Keep. An empty set must never look orderable.

##### `computeSetAvailability` › `caps stockCount/inStock by whichever component has the least room`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `computeSetAvailability` | `{1,1}` | Unit |  |

Source: [src/lib/__tests__/sets.test.ts:91](src/lib/__tests__/sets.test.ts#L91)

```ts
it('caps stockCount/inStock by whichever component has the least room', () => {
	const children = [
		{ itemId: 1, quantity: 1, stockCount: 5 }, // floor(5/1) = 5
		{ itemId: 2, quantity: 2, stockCount: 2 }, // floor(2/2) = 1, the binding constraint
	];
	expect(computeSetAvailability(children, new Map())).toEqual({ stockCount: 1, inStock: 1 });
});
```

**Evaluation:** Keep.

##### `computeSetAvailability` › `subtracts reservations per component before taking the minimum`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `computeSetAvailability` | `{5,2}` | Unit |  |

Source: [src/lib/__tests__/sets.test.ts:99](src/lib/__tests__/sets.test.ts#L99)

```ts
it('subtracts reservations per component before taking the minimum', () => {
	const children = [
		{ itemId: 1, quantity: 1, stockCount: 5 },
		{ itemId: 2, quantity: 1, stockCount: 5 },
	];
	const reserved = new Map([[1, 3]]); // item 1 has only 2 free, item 2 has 5 free
	expect(computeSetAvailability(children, reserved)).toEqual({ stockCount: 5, inStock: 2 });
});
```

**Evaluation:** Keep.

##### `computeSetAvailability` › `never returns a negative inStock when reservations exceed stock`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `computeSetAvailability` | `inStock 0` | Unit | reserved 9 > stock 5 |

Source: [src/lib/__tests__/sets.test.ts:108](src/lib/__tests__/sets.test.ts#L108)

```ts
it('never returns a negative inStock when reservations exceed stock', () => {
	const children = [{ itemId: 1, quantity: 1, stockCount: 5 }];
	const reserved = new Map([[1, 9]]);
	expect(computeSetAvailability(children, reserved)).toEqual({ stockCount: 5, inStock: 0 });
});
```

**Evaluation:** Keep. Checks the lower bound.

##### `getSetChildren` › `returns a set’s components with their per-set quantities`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getSetChildren` | 2 rows | Integration (DB) |  |

Source: [src/lib/__tests__/sets.test.ts:116](src/lib/__tests__/sets.test.ts#L116)

```ts
it('returns a set’s components with their per-set quantities', async () => {
	expect(await getSetChildren(1)).toEqual([
		{ itemId: 1, quantity: 1 },
		{ itemId: 2, quantity: 2 },
	]);
});
```

**Evaluation:** Keep.

##### `getSetChildren` › `returns [] for a set with no components`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getSetChildren` | `[]` | Integration (DB) |  |

Source: [src/lib/__tests__/sets.test.ts:123](src/lib/__tests__/sets.test.ts#L123)

```ts
it('returns [] for a set with no components', async () => {
	expect(await getSetChildren(2)).toEqual([]);
});
```

**Evaluation:** Keep.

##### `getSetChildren` › `returns [] for a set id that does not exist`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getSetChildren` | `[]` | Integration (DB) | 999 |

Source: [src/lib/__tests__/sets.test.ts:127](src/lib/__tests__/sets.test.ts#L127)

```ts
it('returns [] for a set id that does not exist', async () => {
	expect(await getSetChildren(999)).toEqual([]);
});
```

**Evaluation:** Keep.

##### `getValidSetIds` › `returns [] for an empty input`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getValidSetIds` | empty `Set` | Integration (DB) | `[]` |

Source: [src/lib/__tests__/sets.test.ts:133](src/lib/__tests__/sets.test.ts#L133)

```ts
it('returns [] for an empty input', async () => {
	expect(await getValidSetIds([])).toEqual(new Set());
});
```

**Evaluation:** Keep. Guards the empty `IN ()` edge case.

##### `getValidSetIds` › `includes a non-archived set and excludes an archived one`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getValidSetIds` | `{1}` | Integration (DB) | `[1,2,999]` |

Source: [src/lib/__tests__/sets.test.ts:137](src/lib/__tests__/sets.test.ts#L137)

```ts
it('includes a non-archived set and excludes an archived one', async () => {
	expect(await getValidSetIds([1, 2, 999])).toEqual(new Set([1]));
});
```

**Evaluation:** Keep.

##### `getValidSetIds` › `excludes a non-archived set that has an archived component`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getValidSetIds` | `{1}` | Integration (DB) |  |

Source: [src/lib/__tests__/sets.test.ts:141](src/lib/__tests__/sets.test.ts#L141)

```ts
it('excludes a non-archived set that has an archived component', async () => {
	// Set 5 (id 6) isn't archived itself, but one of its two components
	// (item 8) is — the whole set must still come back invalid, same as
	// orders.ts's resolveOrderableEntries already does for a plain
	// archived item entry (drop the whole line, not a partial resolve).
	expect(await getValidSetIds([1, 6])).toEqual(new Set([1]));
});
```

**Evaluation:** Keep.

##### `getValidSetIds` › `excludes a non-archived set that has no components at all`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getValidSetIds` | `{1}` | Integration (DB) |  |

Source: [src/lib/__tests__/sets.test.ts:149](src/lib/__tests__/sets.test.ts#L149)

```ts
it('excludes a non-archived set that has no components at all', async () => {
	expect(await getValidSetIds([1, 7])).toEqual(new Set([1]));
});
```

**Evaluation:** Keep.

##### `resolveEntriesToItemQuantities` › `passes plain item entries through unchanged`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `resolveEntriesToItemQuantities` | the input entries, unchanged | Integration (DB) |  |

Source: [src/lib/__tests__/sets.test.ts:155](src/lib/__tests__/sets.test.ts#L155)

```ts
it('passes plain item entries through unchanged', async () => {
	const result = await resolveEntriesToItemQuantities([{ itemId: 3, quantity: 4 }]);
	expect(result).toEqual([{ itemId: 3, quantity: 4 }]);
});
```

**Evaluation:** Keep.

##### `resolveEntriesToItemQuantities` › `expands a set entry into its components, multiplying by the set quantity`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `resolveEntriesToItemQuantities` | 3, 6 | Integration (DB) | set × 3 |

Source: [src/lib/__tests__/sets.test.ts:160](src/lib/__tests__/sets.test.ts#L160)

```ts
it('expands a set entry into its components, multiplying by the set quantity', async () => {
	const result = await resolveEntriesToItemQuantities([{ setId: 1, quantity: 3 }]);
	expect(result.sort((a, b) => a.itemId - b.itemId)).toEqual([
		{ itemId: 1, quantity: 3 }, // 1 per set × 3 sets
		{ itemId: 2, quantity: 6 }, // 2 per set × 3 sets
	]);
});
```

**Evaluation:** Keep.

##### `resolveEntriesToItemQuantities` › `merges a direct item entry with the same item pulled in via a set into one summed quantity`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `resolveEntriesToItemQuantities` | 7 | Integration (DB) |  |

Source: [src/lib/__tests__/sets.test.ts:168](src/lib/__tests__/sets.test.ts#L168)

```ts
it('merges a direct item entry with the same item pulled in via a set into one summed quantity', async () => {
	const result = await resolveEntriesToItemQuantities([
		{ itemId: 1, quantity: 5 },
		{ setId: 1, quantity: 2 }, // also resolves to 2× item 1
	]);
	const item1 = result.find((r) => r.itemId === 1);
	expect(item1?.quantity).toBe(7);
});
```

**Evaluation:** Keep.

##### `resolveEntriesToItemQuantities` › `returns [] for an empty input`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `resolveEntriesToItemQuantities` | `[]` | Integration (DB) |  |

Source: [src/lib/__tests__/sets.test.ts:177](src/lib/__tests__/sets.test.ts#L177)

```ts
it('returns [] for an empty input', async () => {
	expect(await resolveEntriesToItemQuantities([])).toEqual([]);
});
```

**Evaluation:** Keep.

##### `resolveEntriesToItemQuantities` › `contributes nothing for a set that no longer has any components`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `resolveEntriesToItemQuantities` | `[]` | Integration (DB) |  |

Source: [src/lib/__tests__/sets.test.ts:181](src/lib/__tests__/sets.test.ts#L181)

```ts
it('contributes nothing for a set that no longer has any components', async () => {
	const result = await resolveEntriesToItemQuantities([{ setId: 2, quantity: 5 }]);
	expect(result).toEqual([]);
});
```

**Evaluation:** Keep.

##### `getSetComponentDisplayBulk` › `groups components sharing an identical attribute-key signature into one table, dropping all-blank columns`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getSetComponentDisplayBulk` | 1 table | Integration (DB) |  |

Source: [src/lib/__tests__/sets.test.ts:188](src/lib/__tests__/sets.test.ts#L188)

```ts
it('groups components sharing an identical attribute-key signature into one table, dropping all-blank columns', async () => {
	const result = await getSetComponentDisplayBulk([3]);
	expect(result.get(3)).toEqual([
		{
			kind: 'table',
			// Color dropped: both rows left it blank.
			keys: ['Size'],
			rows: [
				{ productTitle: 'Widget', quantity: 1, values: ['S'] },
				{ productTitle: 'Widget', quantity: 2, values: ['M'] },
			],
		},
	]);
});
```

**Evaluation:** Keep.

##### `getSetComponentDisplayBulk` › `renders a lone component (no signature siblings) as a plain line with its non-blank attributes`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getSetComponentDisplayBulk` | 1 line | Integration (DB) |  |

Source: [src/lib/__tests__/sets.test.ts:203](src/lib/__tests__/sets.test.ts#L203)

```ts
it('renders a lone component (no signature siblings) as a plain line with its non-blank attributes', async () => {
	const result = await getSetComponentDisplayBulk([4]);
	expect(result.get(4)).toEqual([{ kind: 'line', productTitle: 'Gadget', quantity: 1, attributes: [{ key: 'Type', value: 'Standard' }] }]);
});
```

**Evaluation:** Keep.

##### `getSetComponentDisplayBulk` › `falls back to the item’s own internal name only for an unassigned component with no product`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getSetComponentDisplayBulk` | a line with the internal name | Integration (DB) |  |

Source: [src/lib/__tests__/sets.test.ts:208](src/lib/__tests__/sets.test.ts#L208)

```ts
it('falls back to the item’s own internal name only for an unassigned component with no product', async () => {
	const result = await getSetComponentDisplayBulk([5]);
	expect(result.get(5)).toEqual([{ kind: 'line', productTitle: 'Item 7 (internal)', quantity: 1, attributes: [] }]);
});
```

**Evaluation:** Keep.

##### `getSetComponentDisplayBulk` › `returns [] for a set with no components`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getSetComponentDisplayBulk` | `[]` | Integration (DB) |  |

Source: [src/lib/__tests__/sets.test.ts:213](src/lib/__tests__/sets.test.ts#L213)

```ts
it('returns [] for a set with no components', async () => {
	const result = await getSetComponentDisplayBulk([2]);
	expect(result.get(2)).toEqual([]);
});
```

**Evaluation:** Keep.

##### `getSetComponentDisplayBulk` › `returns an empty map for an empty input`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getSetComponentDisplayBulk` | empty `Map` | Integration (DB) |  |

Source: [src/lib/__tests__/sets.test.ts:218](src/lib/__tests__/sets.test.ts#L218)

```ts
it('returns an empty map for an empty input', async () => {
	expect(await getSetComponentDisplayBulk([])).toEqual(new Map());
});
```

**Evaluation:** Keep.

##### `getSetComponentDisplay` › `matches the bulk result for set %i` (4 cases) **(Refactored)**

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getSetComponentDisplay` | the same as bulk | Integration (DB) | sets 3 (table), 4 (line), 5 (no product), 2 (empty) |

Source: [src/lib/__tests__/sets.test.ts:226](src/lib/__tests__/sets.test.ts#L226)

```ts
it.each([3, 4, 5, 2])('matches the bulk result for set %i', async (setId) => {
	expect(await getSetComponentDisplay(setId)).toEqual((await getSetComponentDisplayBulk([setId])).get(setId));
});
```

**Evaluation:** Keep. Previously one test that re-typed the bulk fixture for set 3 only. It now checks that the wrapper agrees with the bulk function for every display shape.

##### `getSetComponentDisplay` › `returns [] for a set id that does not exist` **(Refactored)**

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getSetComponentDisplay` | `[]` | Integration (DB) | 999 |

Source: [src/lib/__tests__/sets.test.ts:230](src/lib/__tests__/sets.test.ts#L230)

```ts
it('returns [] for a set id that does not exist', async () => {
	expect(await getSetComponentDisplay(999)).toEqual([]);
});
```

**Evaluation:** New case: the wrapper's `?? []` fallback was never run before.

#### `src/lib/__tests__/availabilityCalendar.test.ts`

##### `getProductVariantCalendars` › `returns four weeks per non-archived variant, starting today`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getProductVariantCalendars` | keys `[item-1,item-2,set-1]`; daily counts | Integration (DB) | today pinned to 2026-03-10; 1 booking |

Source: [src/lib/__tests__/availabilityCalendar.test.ts:41](src/lib/__tests__/availabilityCalendar.test.ts#L41)

```ts
it('returns four weeks per non-archived variant, starting today', async () => {
	const { start, calendars } = await getProductVariantCalendars(1);
	expect(start).toBe('2026-03-10');
	expect(calendars.map((c) => c.key)).toEqual(['item-1', 'item-2', 'set-1']);
	expect(calendars.every((c) => c.daily.length === CALENDAR_DAYS)).toBe(true);

	const [a, b, set] = calendars;
	expect(a.total).toBe(3);
	expect(a.daily.slice(0, 4)).toEqual([3, 1, 1, 3]);
	expect(b.daily.slice(0, 4)).toEqual([2, 2, 2, 2]);
	// A set needs 2x A: one fits normally, none while A is booked.
	expect(set.total).toBe(1);
	expect(set.daily.slice(0, 4)).toEqual([1, 0, 0, 1]);
});
```

**Evaluation:** Keep. Feeds the per-variant availability calendar on the product page; the archived variant is excluded.

### Removed

| Test | Reason |
|---|---|
| `wizard.test.ts` › `does NOT wipe an item's attribute values when re-assigned to its current product` | Fully covered by `in one call mixing an already-on-target item…`: its `staying` item is re-assigned to its current product and asserts the values are kept and `productId` is unchanged. |
| `units.test.ts` › `normalizeOpts trims and drops empty keys` | `normalizeOpts` has only one caller, `updateUnit`. `stores opts as a key/value object` feeds the same kinds of input (padded key and value, empty key) through `updateUnit` and checks the stored result. |
| `fileExplorer.test.ts` › `returns an empty array for an empty directory` | Trivial. Both "drops a symlink…outside the fixed root" tests already assert `[]` for a root with nothing visible in it. |
| `shop.test.ts` › `collapses multiple items of the same product into one row` | Covered twice: `preserves the order of first appearance` asserts `[20, 10]` for 3 items (so the two product-20 items collapsed into one row), and `sums inStock` asserts `variantCount: 3` for one product. |

---

## 4. Cart and checkout

### Functions

| Function | File | Return type | Bounds |
|---|---|---|---|
| `parseCartEntries(raw)` / `toCartEntries(v)` | `src/lib/cartEntries.ts` | `CartEntry[] \| null` | each entry has exactly one of `itemId`/`setId`; ids and quantities are safe integers ≥ 1; no duplicate lines; `null` if anything is invalid |
| `entryKey(ref)` | `src/lib/cartEntries.ts` | `string` | `item:<id>` or `set:<id>` |
| `isCartId(v)` | `src/lib/cartEntries.ts` | `boolean` (type guard) | lower-case UUID v4 |
| `sameEntries(a,b)` / `sameSnapshot(a,b)` | `src/lib/cartEntries.ts` | `boolean` | |
| `parseCartCookie(raw)` | `src/lib/cart.ts` | `{ id: string \| null; entries: CartEntry[] } \| null` | |
| `getCart(cookies)` | `src/lib/cart.ts` | `Cart` | never null; an invalid cookie reads as `{id:null, entries:[]}` |
| `setCart / addToCart / setCartQuantities / wipeCart` | `src/lib/cart.ts` | `void` (writes the cookie) | |
| `getCartLines(entries)` | `src/lib/cart.ts` | `Promise<CartLine[]>` | a subset of the input, in input order |
| `loadCart(cookies)` | `src/lib/cart.ts` | `Promise<{ cartId: string \| null; entries; lines }>` | |
| `isCartEntryAvailable(kind, id)` | `src/lib/cart-http.ts` | `Promise<boolean>` | |
| `POST /api/orders/create` | `src/pages/api/orders/create.ts` | `Promise<Response>` | 303 → `/checkout/success?order=…` or `/reservation?error=…`; 401 |
| `POST /api/cart/update-all` | `src/pages/api/cart/update-all.ts` | `Promise<Response>` | 204, 400, 404 |
| `getCartView(root)` | `src/components/cart/cartView.ts` | `CartView` controller | DOM side effects plus a `CART_VIEW_CHANGE` event |

### Current tests

#### `src/lib/__tests__/cartEntries.test.ts` (Unit)

##### `parseCartEntries` › `parses item and set entries`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `parseCartEntries` | 2 entries | Unit |  |

Source: [src/lib/__tests__/cartEntries.test.ts:7](src/lib/__tests__/cartEntries.test.ts#L7)

```ts
it('parses item and set entries', () => {
  expect(parseCartEntries('[{"itemId":1,"quantity":2},{"setId":3,"quantity":1}]')).toEqual([
    { itemId: 1, quantity: 2 },
    { setId: 3, quantity: 1 },
  ]);
});
```

**Evaluation:** Keep.

##### `parseCartEntries` › `accepts an empty array`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `parseCartEntries` | `[]` | Unit | `'[]'` |

Source: [src/lib/__tests__/cartEntries.test.ts:14](src/lib/__tests__/cartEntries.test.ts#L14)

```ts
it('accepts an empty array', () => {
  expect(parseCartEntries('[]')).toEqual([]);
});
```

**Evaluation:** Keep.

##### `parseCartEntries` › `rejects %s` (23 cases)

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `parseCartEntries` | `null` | Unit | empty, malformed, non-array, wrong types, `__proto__`, zero/negative/fractional/huge quantity, unsafe id, duplicate |

Source: [src/lib/__tests__/cartEntries.test.ts:18](src/lib/__tests__/cartEntries.test.ts#L18)

```ts
it.each([
  ['empty string', ''],
  ['malformed JSON', '{nope'],
  ['non-array', '{"itemId":1,"quantity":1}'],
  ['JSON null', 'null'],
  ['JSON string', '"x"'],
  ['JSON number', '42'],
  ['null entry', '[null]'],
  ['number entry', '[1]'],
  ['array entry', '[[1,1]]'],
  ['both ids', '[{"itemId":1,"setId":1,"quantity":1}]'],
  ['no id', '[{"quantity":1}]'],
  ['no quantity', '[{"itemId":1}]'],
  ['unknown field', '[{"itemId":1,"quantity":1,"extra":true}]'],
  ['__proto__ field', '[{"itemId":1,"quantity":1,"__proto__":{"setId":1}}]'],
  ['zero quantity', '[{"itemId":1,"quantity":0}]'],
  ['negative quantity', '[{"itemId":1,"quantity":-2}]'],
  ['fractional quantity', '[{"itemId":1,"quantity":1.5}]'],
  ['string quantity', '[{"itemId":1,"quantity":"2"}]'],
  ['unsafe integer quantity', '[{"itemId":1,"quantity":1e300}]'],
  ['string id', '[{"itemId":"1","quantity":1}]'],
  ['negative id', '[{"setId":-1,"quantity":1}]'],
  ['unsafe integer id', '[{"itemId":9007199254740993,"quantity":1}]'],
  ['duplicate line', '[{"itemId":1,"quantity":1},{"itemId":1,"quantity":2}]'],
])('rejects %s', (_label, raw) => {
  expect(parseCartEntries(raw)).toBeNull();
});
```

**Evaluation:** Keep. Security: the cookie is controlled by the client.

##### `parseCartEntries` › `toCartEntries applies the same rules to an already-parsed value`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `toCartEntries` | entries; `null` | Unit |  |

Source: [src/lib/__tests__/cartEntries.test.ts:46](src/lib/__tests__/cartEntries.test.ts#L46)

```ts
it('toCartEntries applies the same rules to an already-parsed value', () => {
  expect(toCartEntries([{ itemId: 1, quantity: 1 }])).toEqual([{ itemId: 1, quantity: 1 }]);
  expect(toCartEntries([{ itemId: 1, quantity: 0 }])).toBeNull();
  expect(toCartEntries(undefined)).toBeNull();
});
```

**Evaluation:** Keep.

##### `entryKey` › `keeps an item and a set sharing an id apart`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `entryKey` | `item:1`, `set:1` | Unit |  |

Source: [src/lib/__tests__/cartEntries.test.ts:54](src/lib/__tests__/cartEntries.test.ts#L54)

```ts
it('keeps an item and a set sharing an id apart', () => {
  expect(entryKey({ itemId: 1 })).toBe('item:1');
  expect(entryKey({ setId: 1 })).toBe('set:1');
});
```

**Evaluation:** Keep.

##### `isCartId` › `accepts a randomUUID-style id and rejects anything else`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `isCartId` | `{true,false}` | Unit | upper-case, `'abc'`, `undefined`, `42` |

Source: [src/lib/__tests__/cartEntries.test.ts:61](src/lib/__tests__/cartEntries.test.ts#L61)

```ts
it('accepts a randomUUID-style id and rejects anything else', () => {
  expect(isCartId(ID)).toBe(true);
  expect(isCartId(crypto.randomUUID())).toBe(true);
  expect(isCartId(ID.toUpperCase())).toBe(false);
  expect(isCartId('abc')).toBe(false);
  expect(isCartId(undefined)).toBe(false);
  expect(isCartId(42)).toBe(false);
});
```

**Evaluation:** Keep.

##### `sameEntries / sameSnapshot` › `ignores line order`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `sameEntries` | `true` | Unit | reversed |

Source: [src/lib/__tests__/cartEntries.test.ts:77](src/lib/__tests__/cartEntries.test.ts#L77)

```ts
it('ignores line order', () => {
  expect(sameEntries(a, [...a].reverse())).toBe(true);
});
```

**Evaluation:** Keep.

##### `sameEntries / sameSnapshot` › `notices a changed quantity, an added line, or a removed line`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `sameEntries` | `false` | Unit |  |

Source: [src/lib/__tests__/cartEntries.test.ts:81](src/lib/__tests__/cartEntries.test.ts#L81)

```ts
it('notices a changed quantity, an added line, or a removed line', () => {
  expect(sameEntries(a, [{ itemId: 1, quantity: 3 }, { setId: 1, quantity: 1 }])).toBe(false);
  expect(sameEntries(a, [...a, { itemId: 2, quantity: 1 }])).toBe(false);
  expect(sameEntries(a, [a[0]])).toBe(false);
});
```

**Evaluation:** Keep.

##### `sameEntries / sameSnapshot` › `does not treat an item and a set sharing an id as the same line`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `sameEntries` | `false` | Unit |  |

Source: [src/lib/__tests__/cartEntries.test.ts:87](src/lib/__tests__/cartEntries.test.ts#L87)

```ts
it('does not treat an item and a set sharing an id as the same line', () => {
  expect(sameEntries([{ itemId: 1, quantity: 1 }], [{ setId: 1, quantity: 1 }])).toBe(false);
});
```

**Evaluation:** Keep.

##### `sameEntries / sameSnapshot` › `treats a different cart id as a different cart even with the same lines`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `sameSnapshot` | `true`, `false` | Unit |  |

Source: [src/lib/__tests__/cartEntries.test.ts:91](src/lib/__tests__/cartEntries.test.ts#L91)

```ts
it('treats a different cart id as a different cart even with the same lines', () => {
  expect(sameSnapshot({ cartId: ID, entries: a }, { cartId: ID, entries: [...a] })).toBe(true);
  expect(sameSnapshot({ cartId: ID, entries: a }, { cartId: crypto.randomUUID(), entries: a })).toBe(false);
});
```

**Evaluation:** Keep. Stops an old checkout form from ordering a newer cart.

#### `src/lib/__tests__/cart.test.ts`

##### `parseCartCookie` › `parses { id, entries }`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `parseCartCookie` | cart | Unit |  |

Source: [src/lib/__tests__/cart.test.ts:120](src/lib/__tests__/cart.test.ts#L120)

```ts
it('parses { id, entries }', () => {
  expect(parseCartCookie(JSON.stringify({ id: ID, entries: [{ itemId: 1, quantity: 2 }, { setId: 3, quantity: 1 }] }))).toEqual({
    id: ID,
    entries: [
      { itemId: 1, quantity: 2 },
      { setId: 3, quantity: 1 },
    ],
  });
});
```

**Evaluation:** Keep.

##### `parseCartCookie` › `parses a cart without an id (wiped after an order)`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `parseCartCookie` | `{id:null, entries:[]}` | Unit |  |

Source: [src/lib/__tests__/cart.test.ts:130](src/lib/__tests__/cart.test.ts#L130)

```ts
it('parses a cart without an id (wiped after an order)', () => {
  expect(parseCartCookie('{"id":null,"entries":[]}')).toEqual({ id: null, entries: [] });
});
```

**Evaluation:** Keep.

##### `parseCartCookie` › `rejects %s` (13 cases)

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `parseCartCookie` | `null` | Unit | old format, a bad id, an unknown field, one bad line… |

Source: [src/lib/__tests__/cart.test.ts:135](src/lib/__tests__/cart.test.ts#L135)

```ts
it.each([
  ['malformed JSON', '{not valid json'],
  ['the old bare-array format', '[{"itemId":1,"quantity":1}]'],
  ['JSON null', 'null'],
  ['missing id', '{"entries":[]}'],
  ['missing entries', `{"id":"${ID}"}`],
  ['a non-uuid id', '{"id":"abc","entries":[]}'],
  ['a numeric id', '{"id":1,"entries":[]}'],
  ['an unknown field', `{"id":"${ID}","entries":[],"extra":1}`],
  ['non-array entries', `{"id":"${ID}","entries":{}}`],
  ['a null entry', `{"id":"${ID}","entries":[null]}`],
  ['a string quantity', `{"id":"${ID}","entries":[{"itemId":1,"quantity":"2"}]}`],
  ['a duplicate line', `{"id":"${ID}","entries":[{"itemId":1,"quantity":1},{"itemId":1,"quantity":2}]}`],
  ['one bad line among good ones', `{"id":"${ID}","entries":[{"itemId":1,"quantity":1},{"itemId":2,"quantity":0}]}`],
])('rejects %s', (_label, raw) => {
  expect(parseCartCookie(raw)).toBeNull();
});
```

**Evaluation:** Keep.

##### `getCart / setCart` › `reads a missing cookie as an empty cart without an id`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getCart` | empty cart | Unit (fakes) |  |

Source: [src/lib/__tests__/cart.test.ts:155](src/lib/__tests__/cart.test.ts#L155)

```ts
it('reads a missing cookie as an empty cart without an id', () => {
  const { cookies } = setup();
  expect(getCart(cookies)).toEqual({ id: null, entries: [] });
});
```

**Evaluation:** Keep.

##### `getCart / setCart` › `reads a malformed cookie as an empty cart`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getCart` | `entries: []` | Unit (fakes) |  |

Source: [src/lib/__tests__/cart.test.ts:160](src/lib/__tests__/cart.test.ts#L160)

```ts
it('reads a malformed cookie as an empty cart', () => {
  const { fake, cookies } = setup();
  fake.set('cart', '[{"itemId":1,"quantity":1}]');
  expect(getCart(cookies).entries).toEqual([]);
});
```

**Evaluation:** Keep.

##### `getCart / setCart` › `round-trips a cart through the cookie`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `setCart`/`getCart` | the same cart | Unit (fakes) |  |

Source: [src/lib/__tests__/cart.test.ts:166](src/lib/__tests__/cart.test.ts#L166)

```ts
it('round-trips a cart through the cookie', () => {
  const { cookies } = setup();
  const cart = { id: ID, entries: [{ itemId: 1, quantity: 2 }, { setId: 5, quantity: 1 }] };
  setCart(cookies, cart);
  expect(getCart(cookies)).toEqual(cart);
});
```

**Evaluation:** Keep.

##### `addToCart` › `adds new item and set entries, keeping them apart when they share an id`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `addToCart` | 2 entries | Unit (fakes) |  |

Source: [src/lib/__tests__/cart.test.ts:175](src/lib/__tests__/cart.test.ts#L175)

```ts
it('adds new item and set entries, keeping them apart when they share an id', () => {
  const { cookies } = setup();
  addToCart(cookies, { itemId: 1, quantity: 1 });
  addToCart(cookies, { setId: 1, quantity: 2 });
  expect(getCart(cookies).entries).toEqual([
    { itemId: 1, quantity: 1 },
    { setId: 1, quantity: 2 },
  ]);
});
```

**Evaluation:** Keep.

##### `addToCart` › `increments an existing line rather than duplicating it`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `addToCart` | qty 5 | Unit (fakes) | 3 + 2 |

Source: [src/lib/__tests__/cart.test.ts:185](src/lib/__tests__/cart.test.ts#L185)

```ts
it('increments an existing line rather than duplicating it', () => {
  const { cookies } = setup();
  addToCart(cookies, { itemId: 42, quantity: 3 });
  addToCart(cookies, { itemId: 42, quantity: 2 });
  expect(getCart(cookies).entries).toEqual([{ itemId: 42, quantity: 5 }]);
});
```

**Evaluation:** Keep.

##### `addToCart` › `gives a cart without an id a fresh one, then keeps it across additions`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `addToCart` | a stable UUID | Unit (fakes) |  |

Source: [src/lib/__tests__/cart.test.ts:192](src/lib/__tests__/cart.test.ts#L192)

```ts
it('gives a cart without an id a fresh one, then keeps it across additions', () => {
  const { cookies } = setup();
  addToCart(cookies, { itemId: 1, quantity: 1 });
  const { id } = getCart(cookies);
  expect(isCartId(id)).toBe(true);
  addToCart(cookies, { itemId: 2, quantity: 1 });
  expect(getCart(cookies).id).toBe(id);
});
```

**Evaluation:** Keep.

##### `addToCart` › `replaces a malformed cookie with a valid cart`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `addToCart` | 1 entry | Unit (fakes) |  |

Source: [src/lib/__tests__/cart.test.ts:201](src/lib/__tests__/cart.test.ts#L201)

```ts
it('replaces a malformed cookie with a valid cart', () => {
  const { fake, cookies } = setup();
  fake.set('cart', '{"id":"x","entries":[{"itemId":1,"quantity":"2"}]}');
  addToCart(cookies, { itemId: 1, quantity: 1 });
  expect(getCart(cookies).entries).toEqual([{ itemId: 1, quantity: 1 }]);
});
```

**Evaluation:** Keep.

##### `setCartQuantities` › `sets quantities outright, adds missing lines and removes lines set to 0 or below — all in one write`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `setCartQuantities` | the resulting cart | Unit (fakes) | 5, 0, −2, a new line |

Source: [src/lib/__tests__/cart.test.ts:210](src/lib/__tests__/cart.test.ts#L210)

```ts
it('sets quantities outright, adds missing lines and removes lines set to 0 or below — all in one write', () => {
  const { cookies } = setup();
  setCart(cookies, { id: ID, entries: [{ itemId: 1, quantity: 2 }, { setId: 1, quantity: 1 }, { itemId: 3, quantity: 1 }] });
  setCartQuantities(cookies, [
    { ref: { itemId: 1 }, quantity: 5 },
    { ref: { setId: 1 }, quantity: 0 },
    { ref: { itemId: 3 }, quantity: -2 },
    { ref: { setId: 9 }, quantity: 4 },
  ]);
  expect(getCart(cookies)).toEqual({ id: ID, entries: [{ itemId: 1, quantity: 5 }, { setId: 9, quantity: 4 }] });
});
```

**Evaluation:** Keep.

##### `setCartQuantities` › `gives a cart without an id a fresh one`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `setCartQuantities` | a UUID | Unit (fakes) |  |

Source: [src/lib/__tests__/cart.test.ts:222](src/lib/__tests__/cart.test.ts#L222)

```ts
it('gives a cart without an id a fresh one', () => {
  const { cookies } = setup();
  setCart(cookies, { id: null, entries: [] });
  setCartQuantities(cookies, [{ ref: { itemId: 1 }, quantity: 2 }]);
  const cart = getCart(cookies);
  expect(isCartId(cart.id)).toBe(true);
  expect(cart.entries).toEqual([{ itemId: 1, quantity: 2 }]);
});
```

**Evaluation:** Keep.

##### `setCartQuantities` › `removing a line that is not in the cart is a no-op`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `setCartQuantities` | unchanged | Unit (fakes) |  |

Source: [src/lib/__tests__/cart.test.ts:231](src/lib/__tests__/cart.test.ts#L231)

```ts
it('removing a line that is not in the cart is a no-op', () => {
  const { cookies } = setup();
  setCart(cookies, { id: ID, entries: [{ itemId: 1, quantity: 1 }] });
  setCartQuantities(cookies, [{ ref: { itemId: 42 }, quantity: 0 }]);
  expect(getCart(cookies).entries).toEqual([{ itemId: 1, quantity: 1 }]);
});
```

**Evaluation:** Keep.

##### `wipeCart` › `a wiped cart gets a new id on its next write, never the ordered one again`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `wipeCart`, `addToCart` | a new UUID ≠ the old one; only the new line | Unit (fakes) |  |

Source: [src/lib/__tests__/cart.test.ts:240](src/lib/__tests__/cart.test.ts#L240)

```ts
it('a wiped cart gets a new id on its next write, never the ordered one again', () => {
  const { cookies } = setup();
  setCart(cookies, { id: ID, entries: [{ itemId: 1, quantity: 1 }] });
  wipeCart(cookies);
  addToCart(cookies, { itemId: 2, quantity: 1 });
  const cart = getCart(cookies);
  expect(isCartId(cart.id)).toBe(true);
  expect(cart.id).not.toBe(ID);
  expect(cart.entries).toEqual([{ itemId: 2, quantity: 1 }]);
});
```

**Evaluation:** Keep. Also shows the wipe emptied the cart.

##### `getCartLines` › `returns [] for no entries`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getCartLines` | `[]` | Integration (DB) |  |

Source: [src/lib/__tests__/cart.test.ts:253](src/lib/__tests__/cart.test.ts#L253)

```ts
it('returns [] for no entries', async () => {
  expect(await getCartLines([])).toEqual([]);
});
```

**Evaluation:** Keep.

##### `getCartLines` › `joins an item entry against items/products for display`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getCartLines` | the full line | Integration (DB) |  |

Source: [src/lib/__tests__/cart.test.ts:257](src/lib/__tests__/cart.test.ts#L257)

```ts
it('joins an item entry against items/products for display', async () => {
  expect(await getCartLines([{ itemId: 1, quantity: 2 }])).toEqual([
    {
      itemId: 1,
      productSlug: 'test-rope',
      productTitle: 'Test Rope',
      imageUrl: '/rope-60.jpg',
      quantity: 2,
      attributes: [{ key: 'Length', value: '60m' }],
    },
  ]);
});
```

**Evaluation:** Keep.

##### `getCartLines` › `falls back to the product thumbnail when the item has no image of its own`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getCartLines` | the thumbnail URL | Integration (DB) |  |

Source: [src/lib/__tests__/cart.test.ts:270](src/lib/__tests__/cart.test.ts#L270)

```ts
it('falls back to the product thumbnail when the item has no image of its own', async () => {
  const [result] = await getCartLines([{ itemId: 2, quantity: 1 }]);
  expect(result).toMatchObject({ imageUrl: '/rope-thumb.jpg' });
});
```

**Evaluation:** Keep.

##### `getCartLines` › `drops %s` (7 cases)

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getCartLines` | `[]` | Integration (DB) | missing, archived or unpublished items and sets; an empty set; a set with an archived component |

Source: [src/lib/__tests__/cart.test.ts:275](src/lib/__tests__/cart.test.ts#L275)

```ts
it.each([
  ['items that no longer exist', { itemId: 999, quantity: 1 }],
  ['items that have since been archived', { itemId: 3, quantity: 1 }],
  ['items whose product has since been unpublished', { itemId: 4, quantity: 1 }],
  ['sets that have since been archived', { setId: 2, quantity: 1 }],
  ['sets whose product has since been unpublished', { setId: 3, quantity: 1 }],
  ['sets with no components (checkout would drop them)', { setId: 4, quantity: 1 }],
  ['sets with an archived component (checkout would drop them)', { setId: 5, quantity: 1 }],
])('drops %s', async (_label, entry) => {
  expect(await getCartLines([entry])).toEqual([]);
});
```

**Evaluation:** Keep. The cart must never show a line that checkout would drop.

##### `getCartLines` › `sorts attributes by sortOrder, not by insertion/query order`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getCartLines` | `[Length, Color]` | Integration (DB) |  |

Source: [src/lib/__tests__/cart.test.ts:287](src/lib/__tests__/cart.test.ts#L287)

```ts
it('sorts attributes by sortOrder, not by insertion/query order', async () => {
  const [result] = await getCartLines([{ itemId: 5, quantity: 1 }]);
  expect(result).toMatchObject({
    attributes: [
      { key: 'Length', value: '80m' },
      { key: 'Color', value: 'Red' },
    ],
  });
});
```

**Evaluation:** Keep.

##### `getCartLines` › `joins a set entry against sets/products for display, with resolved children`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getCartLines` | a set line | Integration (DB) |  |

Source: [src/lib/__tests__/cart.test.ts:297](src/lib/__tests__/cart.test.ts#L297)

```ts
it('joins a set entry against sets/products for display, with resolved children', async () => {
  expect(await getCartLines([{ setId: 1, quantity: 1 }])).toEqual([
    {
      setId: 1,
      productSlug: 'test-rope',
      productTitle: 'Test Rope',
      imageUrl: '/rope-thumb.jpg',
      quantity: 1,
      label: 'M',
      children: [
        { itemId: 1, productTitle: 'Test Rope', quantityPerSet: 1 },
        { itemId: 2, productTitle: 'Test Rope', quantityPerSet: 2 },
      ],
    },
  ]);
});
```

**Evaluation:** Keep.

##### `getCartLines` › `preserves cart order when items and sets are mixed`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getCartLines` | the input order | Integration (DB) |  |

Source: [src/lib/__tests__/cart.test.ts:314](src/lib/__tests__/cart.test.ts#L314)

```ts
it('preserves cart order when items and sets are mixed', async () => {
  const result = await getCartLines([
    { itemId: 2, quantity: 1 },
    { setId: 1, quantity: 2 },
    { itemId: 1, quantity: 3 },
  ]);
  expect(result.map((line) => ('itemId' in line ? `item:${line.itemId}` : `set:${line.setId}`))).toEqual(['item:2', 'set:1', 'item:1']);
  expect(result.map((line) => line.quantity)).toEqual([1, 2, 3]);
});
```

**Evaluation:** Keep.

##### `loadCart` › `returns the shown lines and a snapshot of exactly those lines under the cookie id`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `loadCart` | 2 entries / 2 lines | Integration (DB) | an archived item in the cookie |

Source: [src/lib/__tests__/cart.test.ts:326](src/lib/__tests__/cart.test.ts#L326)

```ts
it('returns the shown lines and a snapshot of exactly those lines under the cookie id', async () => {
  const { cookies } = setup();
  setCart(cookies, { id: ID, entries: [{ itemId: 1, quantity: 2 }, { itemId: 3, quantity: 1 }, { setId: 1, quantity: 1 }] });
  const cart = await loadCart(cookies);
  expect(cart.cartId).toBe(ID);
  // Item 3 is archived: hidden, so it's not in the snapshot either.
  expect(cart.entries).toEqual([{ itemId: 1, quantity: 2 }, { setId: 1, quantity: 1 }]);
  expect(cart.lines).toHaveLength(2);
});
```

**Evaluation:** Keep.

##### `loadCart` › `returns an empty, id-less snapshot for a malformed cookie instead of throwing`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `loadCart` | empty | Integration (DB) | `'{}'` |

Source: [src/lib/__tests__/cart.test.ts:336](src/lib/__tests__/cart.test.ts#L336)

```ts
it('returns an empty, id-less snapshot for a malformed cookie instead of throwing', async () => {
  const { fake, cookies } = setup();
  fake.set('cart', '{}');
  expect(await loadCart(cookies)).toEqual({ cartId: null, entries: [], lines: [] });
});
```

**Evaluation:** Keep.

#### `src/lib/__tests__/cartRoutes.test.ts` (Route plus Integration (DB); today pinned to 2025-12-01)

##### `POST /api/orders/create` › `orders the confirmed cart, then wipes the cookie (no lines, no id)`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `/api/orders/create` | 303 to success; cookie `{id:null,entries:[]}` | Route + Integration (DB) |  |

Source: [src/lib/__tests__/cartRoutes.test.ts:109](src/lib/__tests__/cartRoutes.test.ts#L109)

```ts
it('orders the confirmed cart, then wipes the cookie (no lines, no id)', async () => {
	const { cookies, cartId, form } = cartWith([{ itemId: 1, quantity: 2 }]);
	const res = await createOrderRoute(context(form, cookies));

	expect(res.status).toBe(303);
	expect(location(res)).toMatch(/^\/checkout\/success\?order=\w+$/);
	const [order] = await ordersForCart(cartId);
	expect(order.orderItems).toMatchObject([{ itemId: 1, requestedQuantity: 2 }]);
	expect(getCart(cookies)).toEqual({ id: null, entries: [] });
});
```

**Evaluation:** Keep. The happy path end to end.

##### `POST /api/orders/create` › `wipes a cookie that still holds an ordered cart id, so the member isn't stuck on that order`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `/api/orders/create` | the same success redirect; the next cart gets a new id | Route + Integration (DB) |  |

Source: [src/lib/__tests__/cartRoutes.test.ts:120](src/lib/__tests__/cartRoutes.test.ts#L120)

```ts
it("wipes a cookie that still holds an ordered cart id, so the member isn't stuck on that order", async () => {
	const { cookies, cartId, form } = cartWith([{ itemId: 1, quantity: 1 }]);
	const placed = await createOrderRoute(context(form, cookies));
	// The order's response never reached the browser (or a cart write that
	// raced it put the old id back): the cookie still holds the ordered id.
	setCart(cookies, { id: cartId, entries: [{ itemId: 1, quantity: 2 }] });

	const resubmit = await createOrderRoute(context(checkoutForm(cartId, [{ itemId: 1, quantity: 2 }]), cookies));
	expect(location(resubmit)).toBe(location(placed));
	expect(getCart(cookies)).toEqual({ id: null, entries: [] });

	// The next cart is a new one and can be ordered.
	addToCart(cookies, { itemId: 1, quantity: 1 });
	const next = getCart(cookies);
	expect(next.id).not.toBe(cartId);
	const again = await createOrderRoute(context(checkoutForm(next.id!, next.entries), cookies));
	expect(again.status).toBe(303);
	expect(location(again)).not.toBe(location(placed));
});
```

**Evaluation:** Keep.

##### `POST /api/orders/create` › `doesn't wipe a newer cart when an old checkout form is resubmitted`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `/api/orders/create` | the cookie is unchanged | Route + Integration (DB) |  |

Source: [src/lib/__tests__/cartRoutes.test.ts:140](src/lib/__tests__/cartRoutes.test.ts#L140)

```ts
it("doesn't wipe a newer cart when an old checkout form is resubmitted", async () => {
	const { cookies, form } = cartWith([{ itemId: 1, quantity: 1 }]);
	await createOrderRoute(context(form, cookies));
	addToCart(cookies, { itemId: 1, quantity: 3 });
	const newer = getCart(cookies);

	await createOrderRoute(context(form, cookies));
	expect(getCart(cookies)).toEqual(newer);
});
```

**Evaluation:** Keep.

##### `POST /api/orders/create` › `sends a resubmitted checkout to the order it already created, without a second order`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `/api/orders/create` | the same redirect; 1 order | Route + Integration (DB) | sequential resubmit |

Source: [src/lib/__tests__/cartRoutes.test.ts:150](src/lib/__tests__/cartRoutes.test.ts#L150)

```ts
it('sends a resubmitted checkout to the order it already created, without a second order', async () => {
	const { cookies, cartId, form } = cartWith([{ itemId: 1, quantity: 1 }]);
	const first = await createOrderRoute(context(form, cookies));
	const second = await createOrderRoute(context(form, cookies));

	expect(second.status).toBe(303);
	expect(location(second)).toBe(location(first));
	expect(await ordersForCart(cartId)).toHaveLength(1);
});
```

**Evaluation:** Keep. Idempotency.

##### `POST /api/orders/create` › `creates one order when the same checkout is submitted twice at once`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `/api/orders/create` | 1 order | Route + Integration (DB) | 2 concurrent submits |

Source: [src/lib/__tests__/cartRoutes.test.ts:160](src/lib/__tests__/cartRoutes.test.ts#L160)

```ts
it('creates one order when the same checkout is submitted twice at once', async () => {
	const { cookies, cartId, form } = cartWith([{ itemId: 1, quantity: 1 }]);
	const [a, b] = await Promise.all([createOrderRoute(context(form, cookies)), createOrderRoute(context(form, cookies))]);

	expect(location(a)).toMatch(/^\/checkout\/success/);
	expect(location(b)).toBe(location(a));
	expect(await ordersForCart(cartId)).toHaveLength(1);
});
```

**Evaluation:** Keep. Race condition; this is different from the sequential case.

##### `POST /api/orders/create` › `rejects a confirmed cart that no longer matches the cookie (changed in another tab)`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `/api/orders/create` | `error=cart_changed`; no order | Route + Integration (DB) |  |

Source: [src/lib/__tests__/cartRoutes.test.ts:169](src/lib/__tests__/cartRoutes.test.ts#L169)

```ts
it('rejects a confirmed cart that no longer matches the cookie (changed in another tab)', async () => {
	const { cookies, cartId } = cartWith([{ itemId: 1, quantity: 3 }]);
	const res = await createOrderRoute(context(checkoutForm(cartId, [{ itemId: 1, quantity: 1 }]), cookies));

	expect(location(res)).toBe('/reservation?error=cart_changed');
	expect(await ordersForCart(cartId)).toHaveLength(0);
	expect(getCart(cookies).entries).toEqual([{ itemId: 1, quantity: 3 }]);
});
```

**Evaluation:** Keep.

##### `POST /api/orders/create` › `rejects the right lines under a different cart id`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `/api/orders/create` | `cart_changed` | Route + Integration (DB) |  |

Source: [src/lib/__tests__/cartRoutes.test.ts:178](src/lib/__tests__/cartRoutes.test.ts#L178)

```ts
it('rejects the right lines under a different cart id', async () => {
	const { cookies } = cartWith([{ itemId: 1, quantity: 1 }]);
	const otherId = newCartId();
	const res = await createOrderRoute(context(checkoutForm(otherId, [{ itemId: 1, quantity: 1 }]), cookies));
	expect(location(res)).toBe('/reservation?error=cart_changed');
});
```

**Evaluation:** Keep.

##### `POST /api/orders/create` › `rejects a line the confirm page could not have shown (archived item)`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `/api/orders/create` | `cart_changed` | Route + Integration (DB) |  |

Source: [src/lib/__tests__/cartRoutes.test.ts:185](src/lib/__tests__/cartRoutes.test.ts#L185)

```ts
it('rejects a line the confirm page could not have shown (archived item)', async () => {
	const { cookies, cartId } = cartWith([{ itemId: 1, quantity: 1 }, { itemId: 2, quantity: 1 }]);
	const res = await createOrderRoute(context(checkoutForm(cartId, [{ itemId: 1, quantity: 1 }, { itemId: 2, quantity: 1 }]), cookies));
	expect(location(res)).toBe('/reservation?error=cart_changed');
});
```

**Evaluation:** Keep.

##### `POST /api/orders/create` › `fails with order_failed for %s` (3 cases)

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `/api/orders/create` | `order_failed` | Route + Integration (DB) | a missing or malformed cart id; malformed entries |

Source: [src/lib/__tests__/cartRoutes.test.ts:192](src/lib/__tests__/cartRoutes.test.ts#L192)

```ts
it.each([
	['a missing cart id', (form: Record<string, string>) => void delete form.cartId],
	['a malformed cart id', (form: Record<string, string>) => void (form.cartId = 'not-a-uuid')],
	['malformed cart entries', (form: Record<string, string>) => void (form.cartEntries = '[{"itemId":1,"quantity":"1"}]')],
])('fails with order_failed for %s', async (_label, breakForm) => {
	const { cookies, form } = cartWith([{ itemId: 1, quantity: 1 }]);
	const broken: Record<string, string> = { ...form };
	breakForm(broken);
	const res = await createOrderRoute(context(broken, cookies));
	expect(location(res)).toBe('/reservation?error=order_failed');
});
```

**Evaluation:** Keep.

##### `POST /api/orders/create` › `doesn't send another member to an order placed from a cart id they posted`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `/api/orders/create` | `cart_changed` | Route + Integration (DB) | member-2 |

Source: [src/lib/__tests__/cartRoutes.test.ts:204](src/lib/__tests__/cartRoutes.test.ts#L204)

```ts
it("doesn't send another member to an order placed from a cart id they posted", async () => {
	const { cookies, form } = cartWith([{ itemId: 1, quantity: 1 }]);
	const placed = await createOrderRoute(context(form, cookies));
	expect(placed.status).toBe(303);

	const res = await createOrderRoute(context(form, fakeCookies(), 'member-2'));
	expect(location(res)).not.toBe(location(placed));
	expect(location(res)).toBe('/reservation?error=cart_changed');
});
```

**Evaluation:** Keep. Security: no information leaks across members.

##### `POST /api/orders/create` › `keeps the cart (and its id) when the order fails, so the member can retry`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `/api/orders/create` | `unavailable`; the cart is kept | Route + Integration (DB) | stock 1 |

Source: [src/lib/__tests__/cartRoutes.test.ts:214](src/lib/__tests__/cartRoutes.test.ts#L214)

```ts
it('keeps the cart (and its id) when the order fails, so the member can retry', async () => {
	// Item 3 has a single unit — booked first, so the second cart can't get it.
	const first = cartWith([{ itemId: 3, quantity: 1 }]);
	expect((await createOrderRoute(context(first.form, first.cookies))).status).toBe(303);

	const second = cartWith([{ itemId: 3, quantity: 1 }]);
	const res = await createOrderRoute(context(second.form, second.cookies));
	expect(location(res)).toBe('/reservation?error=unavailable');
	expect(getCart(second.cookies)).toEqual({ id: second.cartId, entries: [{ itemId: 3, quantity: 1 }] });
});
```

**Evaluation:** Keep.

##### `POST /api/orders/create` › `requires a signed-in member`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `/api/orders/create` | 401 | Route + Integration (DB) | no user |

Source: [src/lib/__tests__/cartRoutes.test.ts:225](src/lib/__tests__/cartRoutes.test.ts#L225)

```ts
it('requires a signed-in member', async () => {
	const { cookies, form } = cartWith([{ itemId: 1, quantity: 1 }]);
	expect((await createOrderRoute(context(form, cookies, null))).status).toBe(401);
});
```

**Evaluation:** Keep.

##### `POST /api/cart/update-all` › `applies every changed quantity in one go, 0 removing a line, and keeps the cart id`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `/api/cart/update-all` | 204 | Route + Integration (DB) |  |

Source: [src/lib/__tests__/cartRoutes.test.ts:232](src/lib/__tests__/cartRoutes.test.ts#L232)

```ts
it('applies every changed quantity in one go, 0 removing a line, and keeps the cart id', async () => {
	const { cookies, cartId } = cartWith([{ itemId: 1, quantity: 1 }, { setId: 1, quantity: 2 }]);
	const res = await updateAllRoute(context({ quantity_1: '4', quantity_set_1: '0' }, cookies));
	expect(res.status).toBe(204);
	expect(getCart(cookies)).toEqual({ id: cartId, entries: [{ itemId: 1, quantity: 4 }] });
});
```

**Evaluation:** Keep.

##### `POST /api/cart/update-all` › `doesn't let an unchanged line for a since-archived item block the rest`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `/api/cart/update-all` | 204 | Route + Integration (DB) |  |

Source: [src/lib/__tests__/cartRoutes.test.ts:239](src/lib/__tests__/cartRoutes.test.ts#L239)

```ts
it("doesn't let an unchanged line for a since-archived item block the rest", async () => {
	const { cookies } = cartWith([{ itemId: 1, quantity: 1 }, { itemId: 2, quantity: 1 }]);
	const res = await updateAllRoute(context({ quantity_1: '2', quantity_2: '1' }, cookies));
	expect(res.status).toBe(204);
	expect(getCart(cookies).entries).toEqual([{ itemId: 1, quantity: 2 }, { itemId: 2, quantity: 1 }]);
});
```

**Evaluation:** Keep.

##### `POST /api/cart/update-all` › `rejects %s and changes nothing` (3 cases)

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `/api/cart/update-all` | 404, 404, 400 | Route + Integration (DB) |  |

Source: [src/lib/__tests__/cartRoutes.test.ts:246](src/lib/__tests__/cartRoutes.test.ts#L246)

```ts
it.each([
	['raising an archived item', { quantity_1: '3', quantity_2: '2' }, 404],
	['a set that can no longer be ordered', { quantity_1: '3', quantity_set_2: '1' }, 404],
	['a non-numeric quantity', { quantity_1: 'abc' }, 400],
])('rejects %s and changes nothing', async (_label, form, status) => {
	const entries = [{ itemId: 1, quantity: 1 }, { itemId: 2, quantity: 1 }];
	const { cookies } = cartWith(entries);
	const res = await updateAllRoute(context(form, cookies));
	expect(res.status).toBe(status);
	expect(getCart(cookies).entries).toEqual(entries);
});
```

**Evaluation:** Keep.

##### `isCartEntryAvailable` › `%s → %s` (6 cases)

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `isCartEntryAvailable` | `{true,false}` | Route + Integration (DB) | live, archived, unpublished, missing |

Source: [src/lib/__tests__/cartRoutes.test.ts:260](src/lib/__tests__/cartRoutes.test.ts#L260)

```ts
it.each([
	['a live item', 'item', 1, true],
	['an archived item', 'item', 2, false],
	['an orderable set', 'set', 1, true],
	['a set with an archived component', 'set', 2, false],
	["a set whose product isn't published", 'set', 3, false],
	['a missing set', 'set', 99, false],
] as const)('%s → %s', async (_label, kind, id, expected) => {
	expect(await isCartEntryAvailable(kind, id)).toBe(expected);
});
```

**Evaluation:** Keep.

#### `src/components/cart/__tests__/cartView.test.ts` (DOM, happy-dom)

##### `cartView` › `fills the hidden snapshot fields from the rendered cart`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getCartView` | hidden fields | DOM |  |

Source: [src/components/cart/__tests__/cartView.test.ts:58](src/components/cart/__tests__/cartView.test.ts#L58)

```ts
it('fills the hidden snapshot fields from the rendered cart', () => {
	const { $ } = mount();
	expect($<HTMLInputElement>('[name="cartId"]').value).toBe(ID);
	expect(JSON.parse($<HTMLInputElement>('[name="cartEntries"]').value)).toEqual([{ itemId: 1, quantity: 2 }]);
});
```

**Evaluation:** Keep.

##### `cartView` › `swaps the next button for "Update cart" while a quantity has unsaved changes`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getCartView` | visibility toggles | DOM | edit, then revert |

Source: [src/components/cart/__tests__/cartView.test.ts:64](src/components/cart/__tests__/cartView.test.ts#L64)

```ts
it('swaps the next button for "Update cart" while a quantity has unsaved changes', () => {
	const { $ } = mount();
	const input = $<HTMLInputElement>('[data-cart-quantity]');
	input.value = '5';
	input.dispatchEvent(new Event('input', { bubbles: true }));
	expect($('[data-cart-next]').hidden).toBe(true);
	expect($('[data-cart-update]').hidden).toBe(false);

	input.value = '2';
	input.dispatchEvent(new Event('input', { bubbles: true }));
	expect($('[data-cart-next]').hidden).toBe(false);
	expect($('[data-cart-update]').hidden).toBe(true);
});
```

**Evaluation:** Keep.

##### `cartView` › `"Update cart" saves every quantity, then shows the saved cart and announces it`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getCartView` | POST body; re-render; event | DOM |  |

Source: [src/components/cart/__tests__/cartView.test.ts:78](src/components/cart/__tests__/cartView.test.ts#L78)

```ts
it('"Update cart" saves every quantity, then shows the saved cart and announces it', async () => {
	const { root, $ } = mount();
	const changes: unknown[] = [];
	root.addEventListener(CART_VIEW_CHANGE, (event) => changes.push((event as CustomEvent).detail));
	fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 })).mockResolvedValueOnce(cartResponse(ID, [{ itemId: 1, quantity: 5 }]));

	const input = $<HTMLInputElement>('[data-cart-quantity]');
	input.value = '5';
	input.dispatchEvent(new Event('input', { bubbles: true }));
	$<HTMLButtonElement>('[data-cart-update]').click();
	await flush();
	await flush();

	const [url, init] = fetchMock.mock.calls[0];
	expect(url).toBe('/api/cart/update-all');
	expect((init.body as FormData).get('quantity_1')).toBe('5');
	expect($<HTMLInputElement>('[data-cart-quantity]').defaultValue).toBe('5');
	expect($('[data-cart-next]').hidden).toBe(false);
	expect(JSON.parse($<HTMLInputElement>('[name="cartEntries"]').value)).toEqual([{ itemId: 1, quantity: 5 }]);
	expect(changes).toEqual([{ cartId: ID, entries: [{ itemId: 1, quantity: 5 }] }]);
});
```

**Evaluation:** Keep.

##### `cartView` › `shows a notice when the update is rejected, with the cart as it is`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getCartView` | notice; the old quantity | DOM | 404 |

Source: [src/components/cart/__tests__/cartView.test.ts:100](src/components/cart/__tests__/cartView.test.ts#L100)

```ts
it('shows a notice when the update is rejected, with the cart as it is', async () => {
	const { $ } = mount();
	fetchMock.mockResolvedValueOnce(new Response('Item not available', { status: 404 })).mockResolvedValueOnce(cartResponse(ID, [{ itemId: 1, quantity: 2 }]));
	const input = $<HTMLInputElement>('[data-cart-quantity]');
	input.value = '3';
	input.dispatchEvent(new Event('input', { bubbles: true }));
	$<HTMLButtonElement>('[data-cart-update]').click();
	await flush();
	await flush();
	expect($('[data-cart-notice]').hidden).toBe(false);
	expect($<HTMLInputElement>('[data-cart-quantity]').value).toBe('2');
});
```

**Evaluation:** Keep.

##### `cartView` › `saves unsaved quantity edits and stays when the form is submitted anyway (Enter in another field)`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getCartView` | no submit; saved | DOM | Enter pressed in another field |

Source: [src/components/cart/__tests__/cartView.test.ts:113](src/components/cart/__tests__/cartView.test.ts#L113)

```ts
it('saves unsaved quantity edits and stays when the form is submitted anyway (Enter in another field)', async () => {
	const { $ } = mount();
	const submit = vi.spyOn(HTMLFormElement.prototype, 'submit').mockImplementation(() => {});
	fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 })).mockResolvedValueOnce(cartResponse(ID, [{ itemId: 1, quantity: 5 }]));

	const input = $<HTMLInputElement>('[data-cart-quantity]');
	input.value = '5';
	input.dispatchEvent(new Event('input', { bubbles: true }));
	$<HTMLFormElement>('#f').requestSubmit();
	await flush();
	await flush();

	expect(submit).not.toHaveBeenCalled();
	expect(fetchMock.mock.calls[0][0]).toBe('/api/cart/update-all');
	expect((fetchMock.mock.calls[0][1].body as FormData).get('quantity_1')).toBe('5');
	expect(JSON.parse($<HTMLInputElement>('[name="cartEntries"]').value)).toEqual([{ itemId: 1, quantity: 5 }]);
	expect($('[data-cart-next]').hidden).toBe(false);
});
```

**Evaluation:** Keep.

##### `cartView` › `submits the form when the cart is unchanged — only once, however often it is clicked`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getCartView` | `submit` called once | DOM | 3 clicks |

Source: [src/components/cart/__tests__/cartView.test.ts:132](src/components/cart/__tests__/cartView.test.ts#L132)

```ts
it('submits the form when the cart is unchanged — only once, however often it is clicked', async () => {
	const { $ } = mount();
	const submit = vi.spyOn(HTMLFormElement.prototype, 'submit').mockImplementation(() => {});
	fetchMock.mockImplementation(async () => cartResponse(ID, [{ itemId: 1, quantity: 2 }]));
	const form = $<HTMLFormElement>('#f');
	form.requestSubmit();
	form.requestSubmit();
	await flush();
	await flush();
	form.requestSubmit();
	await flush();
	expect(submit).toHaveBeenCalledTimes(1);
});
```

**Evaluation:** Keep. Stops double orders.

##### `cartView` › `stays on the page and shows the new cart when it changed elsewhere`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getCartView` | no submit; 2 rows | DOM |  |

Source: [src/components/cart/__tests__/cartView.test.ts:146](src/components/cart/__tests__/cartView.test.ts#L146)

```ts
it('stays on the page and shows the new cart when it changed elsewhere', async () => {
	const { $ } = mount();
	const submit = vi.spyOn(HTMLFormElement.prototype, 'submit').mockImplementation(() => {});
	fetchMock.mockResolvedValueOnce(cartResponse(ID, [{ itemId: 1, quantity: 2 }, { itemId: 7, quantity: 1 }]));
	$<HTMLFormElement>('#f').requestSubmit();
	await flush();
	await flush();
	expect(submit).not.toHaveBeenCalled();
	expect($('[data-cart-notice]').hidden).toBe(false);
	expect(document.querySelectorAll('[data-cart-row]')).toHaveLength(2);
	expect(JSON.parse($<HTMLInputElement>('[name="cartEntries"]').value)).toHaveLength(2);
});
```

**Evaluation:** Keep.

##### `cartView` › `treats a new cart id (the cart was ordered meanwhile) as a change`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getCartView` | no submit | DOM |  |

Source: [src/components/cart/__tests__/cartView.test.ts:159](src/components/cart/__tests__/cartView.test.ts#L159)

```ts
it('treats a new cart id (the cart was ordered meanwhile) as a change', async () => {
	const { $ } = mount();
	const submit = vi.spyOn(HTMLFormElement.prototype, 'submit').mockImplementation(() => {});
	fetchMock.mockResolvedValueOnce(cartResponse(OTHER_ID, [{ itemId: 1, quantity: 2 }]));
	$<HTMLFormElement>('#f').requestSubmit();
	await flush();
	await flush();
	expect(submit).not.toHaveBeenCalled();
	expect($<HTMLInputElement>('[name="cartId"]').value).toBe(OTHER_ID);
});
```

**Evaluation:** Keep.

##### `cartView` › `moves on anyway when the check itself fails (the server re-checks)`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getCartView` | submit once | DOM | fetch rejects |

Source: [src/components/cart/__tests__/cartView.test.ts:170](src/components/cart/__tests__/cartView.test.ts#L170)

```ts
it('moves on anyway when the check itself fails (the server re-checks)', async () => {
	const { $ } = mount();
	const submit = vi.spyOn(HTMLFormElement.prototype, 'submit').mockImplementation(() => {});
	fetchMock.mockRejectedValueOnce(new TypeError('offline'));
	$<HTMLFormElement>('#f').requestSubmit();
	await flush();
	await flush();
	expect(submit).toHaveBeenCalledTimes(1);
});
```

**Evaluation:** Keep.

##### `cartView` › `follows a next link only after the check passes`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getCartView` | `location.assign` | DOM | link mode |

Source: [src/components/cart/__tests__/cartView.test.ts:180](src/components/cart/__tests__/cartView.test.ts#L180)

```ts
it('follows a next link only after the check passes', async () => {
	const { $ } = mount({ mode: 'link' });
	const assign = vi.fn();
	vi.stubGlobal('location', { ...window.location, assign });
	fetchMock.mockResolvedValueOnce(cartResponse(ID, [{ itemId: 1, quantity: 2 }]));
	$<HTMLAnchorElement>('[data-cart-next]').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
	await flush();
	await flush();
	expect(assign).toHaveBeenCalledWith(expect.stringContaining('/reservation'));
});
```

**Evaluation:** Keep.

##### `cartView` › `read-only (the confirm step)` › `never adopts a changed cart: keeps the reviewed lines and snapshot, says so, and never submits`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getCartView` | no submit; the reviewed snapshot is kept | DOM |  |

Source: [src/components/cart/__tests__/cartView.test.ts:192](src/components/cart/__tests__/cartView.test.ts#L192)

```ts
it('never adopts a changed cart: keeps the reviewed lines and snapshot, says so, and never submits', async () => {
	const { $ } = mount({ editable: false });
	const submit = vi.spyOn(HTMLFormElement.prototype, 'submit').mockImplementation(() => {});
	fetchMock.mockImplementation(async () => cartResponse(ID, [{ itemId: 1, quantity: 3 }]));

	$<HTMLFormElement>('#f').requestSubmit();
	await flush();
	await flush();
	$<HTMLFormElement>('#f').requestSubmit();
	await flush();
	await flush();

	expect(submit).not.toHaveBeenCalled();
	expect($('[data-cart-notice]').hidden).toBe(false);
	expect($('[data-cart-notice-text]').textContent).toMatch(/go back/i);
	expect(document.querySelectorAll('[data-cart-row]')).toHaveLength(1);
	expect(JSON.parse($<HTMLInputElement>('[name="cartEntries"]').value)).toEqual([{ itemId: 1, quantity: 2 }]);
});
```

**Evaluation:** Keep. The confirm step must order exactly what the member reviewed.

##### `cartView` › `read-only (the confirm step)` › `submits when the cart is still the reviewed one`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getCartView` | submit once | DOM |  |

Source: [src/components/cart/__tests__/cartView.test.ts:211](src/components/cart/__tests__/cartView.test.ts#L211)

```ts
it('submits when the cart is still the reviewed one', async () => {
	const { $ } = mount({ editable: false });
	const submit = vi.spyOn(HTMLFormElement.prototype, 'submit').mockImplementation(() => {});
	fetchMock.mockResolvedValueOnce(cartResponse(ID, [{ itemId: 1, quantity: 2 }]));
	$<HTMLFormElement>('#f').requestSubmit();
	await flush();
	await flush();
	expect(submit).toHaveBeenCalledTimes(1);
});
```

**Evaluation:** Keep.

##### `cartView` › `read-only (the confirm step)` › `flags (without re-rendering) a change made in the sidebar on the same page`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getCartView` | notice; quantity unchanged | DOM |  |

Source: [src/components/cart/__tests__/cartView.test.ts:221](src/components/cart/__tests__/cartView.test.ts#L221)

```ts
it('flags (without re-rendering) a change made in the sidebar on the same page', async () => {
	const { $ } = mount({ editable: false });
	// Not Once: controllers mounted by earlier tests still listen on document.
	fetchMock.mockImplementation(async () => cartResponse(ID, [{ itemId: 1, quantity: 3 }]));
	document.dispatchEvent(new CustomEvent('cart:changed', { detail: { source: document.body } }));
	await flush();
	await flush();
	expect($('[data-cart-notice]').hidden).toBe(false);
	expect($<HTMLInputElement>('[data-cart-quantity]').value).toBe('2');
	expect(JSON.parse($<HTMLInputElement>('[name="cartEntries"]').value)).toEqual([{ itemId: 1, quantity: 2 }]);
});
```

**Evaluation:** Keep.

##### `cartView` › `an editable view shows the new cart after a change elsewhere on the page`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getCartView` | re-rendered with qty 3 | DOM |  |

Source: [src/components/cart/__tests__/cartView.test.ts:234](src/components/cart/__tests__/cartView.test.ts#L234)

```ts
it('an editable view shows the new cart after a change elsewhere on the page', async () => {
	const { $ } = mount();
	// Not Once: controllers mounted by earlier tests still listen on document.
	fetchMock.mockImplementation(async () => cartResponse(ID, [{ itemId: 1, quantity: 3 }]));
	document.dispatchEvent(new CustomEvent('cart:changed', { detail: { source: document.body } }));
	await flush();
	await flush();
	expect($<HTMLInputElement>('[data-cart-quantity]').value).toBe('3');
});
```

**Evaluation:** Keep.

##### `cartView` › `accepts a cart without an id (wiped after an order) and shows it as empty`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `reload` | empty state | DOM |  |

Source: [src/components/cart/__tests__/cartView.test.ts:244](src/components/cart/__tests__/cartView.test.ts#L244)

```ts
it('accepts a cart without an id (wiped after an order) and shows it as empty', async () => {
	const { root, $ } = mount();
	fetchMock.mockResolvedValueOnce(cartResponse(null, []));
	await getCartView(root).reload();
	expect($<HTMLInputElement>('[name="cartId"]').value).toBe('');
	expect($('[data-cart-empty]').hidden).toBe(false);
	expect($('[data-cart-next]').hidden).toBe(true);
});
```

**Evaluation:** Keep.

##### `cartView` › `hides the next button and "Empty cart" for an empty cart`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getCartView` | hidden | DOM | 0 entries |

Source: [src/components/cart/__tests__/cartView.test.ts:253](src/components/cart/__tests__/cartView.test.ts#L253)

```ts
it('hides the next button and "Empty cart" for an empty cart', () => {
	const { $ } = mount({ entries: [] });
	expect($('[data-cart-next]').hidden).toBe(true);
	expect($('[data-cart-clear]').hidden).toBe(true);
	expect($('[data-cart-empty]').hidden).toBe(false);
});
```

**Evaluation:** Keep.

### Removed

| Test | Reason |
|---|---|
| `cart.test.ts` › `wipeCart` › `empties the cart and drops its id` | Covered by `cartRoutes.test.ts` › `orders the confirmed cart, then wipes the cookie`, which asserts exactly `{id:null, entries:[]}` through the real route. `a wiped cart gets a new id…` covers the rest of `wipeCart`'s contract. |

---

## 5. Availability, reservation and pick-up days

### Functions

| Function | File | Return type | Bounds |
|---|---|---|---|
| `getDailyAvailability(ids, from, days, opts)` | `src/lib/availability.ts` | `Map<number, number[]>` | arrays of length `max(days,0)`; values in `[0, stock]` |
| `getAvailableForRange(ids, from, to, opts)` | `src/lib/availability.ts` | `Map<number, number>` | the minimum daily value; `0` for a reversed range |
| `getClaims(ids, from, to, opts)` | `src/lib/availability.ts` | `Claim[]` | |
| `getHandedOut(ids)` / `getRealAvailability(ids)` | `src/lib/availability.ts` | `Map<number, number>` | ≥ 0 |
| `occupiedByDay(claims, from, days)` | `src/lib/availability.ts` | `Map<number, number[]>` | |
| `setDailyAvailability(components, daily, days)` | `src/lib/availability.ts` | `number[]` | ≥ 0 |
| `effectiveEnd(status, toDate, today)` | `src/lib/availability.ts` | `string` (ISO date) | `toDate` itself, or `toDate + 7k` strictly after `today` |
| `isValidDateRange(range)` | `src/lib/reservation.ts` | `boolean` (type guard) | `today ≤ from ≤ to`, at most 14 days inclusive |
| `getReservationAvailability(range, items)` | `src/lib/reservation.ts` | `{ itemId; available: boolean; peakReserved: number; … }[]` | |
| `getCartLineAvailability(range, lines)` | `src/lib/reservation.ts` | `{ key; available: boolean }[]` | |
| `deriveReservationStatus(input)` | `src/lib/reservationStatus.ts` | `ReservationStatusView` | `status ∈ {no-dates, too-long, loading, error, all-available, some-unavailable, none-available}` |
| `isIsoDate`, `addDaysIso`, `daysInclusive`, `nowInOslo`, `format*` | `src/lib/dates.ts` | `boolean`, `string`, `number` (≥ 1 for `from ≤ to`), `{date,time}`, `string` | |
| `isValidTimeString(v)` | `src/lib/pickupDays.ts` | `boolean` | `HH:MM`, `00:00`–`23:59` |
| `getUpcomingPickupWindows(now)` | `src/lib/pickupDays.ts` | `Promise<Record<date, {startTime,endTime,where}[]>>` | |
| `getPickupWindowsForDate(d)` / `getOrderPickupWindows(o)` | `src/lib/pickupDays.ts` | `Promise<Window[]>` / `Promise<Window[] \| undefined>` | |
| `listUpcomingPickupDays`, `createSingleDays`, `deleteSingleDay`, `createRecurringRule`, `deleteRecurringRule`, `listRecurringRules` | `src/lib/pickupDays.ts` | rows / `void` / `boolean` / rule / `boolean` / rows | |
| `buildPickupDayKinds(rows, me)` | `src/lib/pickupDayKinds.ts` | `Record<date, 'recurring'\|'mine'\|'other'>` | |
| `pickupDayPartsFor(kinds)` | `src/lib/pickupDayKinds.ts` | `(date: Date) => string` | a kind, or `''` |

### Current tests

#### `src/lib/__tests__/availability.test.ts` (Integration (DB), with today passed in explicitly as 2026-03-10, except the Unit and Property tests)

##### `getDailyAvailability` › `subtracts each order on exactly the days of its range`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getDailyAvailability` | `[3,3,3,2,2,1,3,3,4]` | Integration (DB) | 3 overlapping orders |

Source: [src/lib/__tests__/availability.test.ts:72](src/lib/__tests__/availability.test.ts#L72)

```ts
it('subtracts each order on exactly the days of its range', () => {
	const daily = getDailyAvailability([1], '2026-03-09', 9, { today: TODAY }).get(1);
	// days:      9  10  11  12  13  14  15  16  17
	// order 3:   1   1   1
	// order 1:              2   2   2
	// order 2:                      1   1   1
	expect(daily).toEqual([3, 3, 3, 2, 2, 1, 3, 3, 4]);
});
```

**Evaluation:** Keep. The core availability maths; it also shows that a partially handed-out line counts its retrieved quantity.

##### `getDailyAvailability` › `extends an overdue active order one week at a time until it covers today`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getDailyAvailability`, `getClaims` | daily arrays; claim counts | Integration (DB) | today = 4th, 5th, 6th, 10th, 12th, 13th |

Source: [src/lib/__tests__/availability.test.ts:81](src/lib/__tests__/availability.test.ts#L81)

```ts
it('extends an overdue active order one week at a time until it covers today', () => {
	// Not yet overdue (today = the 4th, or the 5th itself): ends on the 5th as booked.
	expect(getDailyAvailability([2], '2026-03-04', 3, { today: '2026-03-04' }).get(2)).toEqual([1, 1, 2]);
	expect(getDailyAvailability([2], '2026-03-04', 3, { today: '2026-03-05' }).get(2)).toEqual([1, 1, 2]);
	// 1 day overdue (the 6th) and 5 days overdue (TODAY, the 10th): end = 5th + 7 = 12th.
	expect(getDailyAvailability([2], '2026-03-11', 3, { today: '2026-03-06' }).get(2)).toEqual([1, 1, 2]);
	expect(getDailyAvailability([2], TODAY, 4, { today: TODAY }).get(2)).toEqual([1, 1, 1, 2]);
	// Exactly 7 days overdue (the 12th): end = 5th + 14 = 19th, not the
	// 12th itself — today must never be the last claimed day (#311).
	expect(getDailyAvailability([2], '2026-03-18', 3, { today: '2026-03-12' }).get(2)).toEqual([1, 1, 2]);
	// 8 days overdue (the 13th): end = 5th + 14 = 19th.
	expect(getDailyAvailability([2], '2026-03-18', 3, { today: '2026-03-13' }).get(2)).toEqual([1, 1, 2]);
	// Also seen by a window entirely after the original toDate.
	expect(getClaims([2], '2026-03-19', '2026-03-19', { today: '2026-03-13' })).toHaveLength(1);
	expect(getClaims([2], '2026-03-20', '2026-03-25', { today: '2026-03-13' })).toHaveLength(0);
});
```

**Evaluation:** Keep. Regression test for #311.

##### `getDailyAvailability` › `ignores returned and rejected orders, and can exclude one order`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getDailyAvailability` | `[4,4]`, `[4,4,3]` | Integration (DB) | `excludeOrderId` |

Source: [src/lib/__tests__/availability.test.ts:98](src/lib/__tests__/availability.test.ts#L98)

```ts
it('ignores returned and rejected orders, and can exclude one order', () => {
	expect(getDailyAvailability([1], '2026-03-18', 2, { today: TODAY }).get(1)).toEqual([4, 4]);
	const withoutOrder1 = getDailyAvailability([1], '2026-03-12', 3, { today: TODAY, excludeOrderId: 1 }).get(1);
	expect(withoutOrder1).toEqual([4, 4, 3]);
});
```

**Evaluation:** Keep.

##### `getDailyAvailability` › `returns zero stock for unknown items`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getDailyAvailability` | `[0,0]` | Integration (DB) | id 999 |

Source: [src/lib/__tests__/availability.test.ts:104](src/lib/__tests__/availability.test.ts#L104)

```ts
it('returns zero stock for unknown items', () => {
	expect(getDailyAvailability([999], TODAY, 2, { today: TODAY }).get(999)).toEqual([0, 0]);
});
```

**Evaluation:** Keep.

##### `getDailyAvailability` › `returns empty arrays for zero or negative day counts`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getDailyAvailability` | `[]` | Integration (DB) | 0, −3 |

Source: [src/lib/__tests__/availability.test.ts:108](src/lib/__tests__/availability.test.ts#L108)

```ts
it('returns empty arrays for zero or negative day counts', () => {
	expect(getDailyAvailability([1, 2], TODAY, 0, { today: TODAY })).toEqual(new Map([[1, []], [2, []]]));
	expect(getDailyAvailability([1], TODAY, -3, { today: TODAY }).get(1)).toEqual([]);
});
```

**Evaluation:** Keep. Lower bound.

##### `getDailyAvailability` › `uses a pre-fetched stock map instead of looking stock up`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getDailyAvailability` | `[10,10]` | Integration (DB) |  |

Source: [src/lib/__tests__/availability.test.ts:113](src/lib/__tests__/availability.test.ts#L113)

```ts
it('uses a pre-fetched stock map instead of looking stock up', () => {
	expect(getDailyAvailability([1], '2026-03-18', 2, { today: TODAY, stock: new Map([[1, 10]]) }).get(1)).toEqual([10, 10]);
});
```

**Evaluation:** Keep.

##### `getAvailableForRange` › `is the minimum over every day of the range`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getAvailableForRange` | 1, 1 | Integration (DB) |  |

Source: [src/lib/__tests__/availability.test.ts:119](src/lib/__tests__/availability.test.ts#L119)

```ts
it('is the minimum over every day of the range', () => {
	const result = getAvailableForRange([1, 2], '2026-03-12', '2026-03-16', { today: TODAY });
	expect(result.get(1)).toBe(1); // the 14th
	expect(result.get(2)).toBe(1); // overdue order (extended to the 12th)
});
```

**Evaluation:** Keep.

##### `getAvailableForRange` › `reports nothing available for a reversed range`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getAvailableForRange` | 0, 0 (not `Infinity`) | Integration (DB) |  |

Source: [src/lib/__tests__/availability.test.ts:125](src/lib/__tests__/availability.test.ts#L125)

```ts
it('reports nothing available for a reversed range', () => {
	const result = getAvailableForRange([1, 999], '2026-03-16', '2026-03-12', { today: TODAY });
	expect(result.get(1)).toBe(0);
	expect(result.get(999)).toBe(0); // not Infinity, even with stock 0
});
```

**Evaluation:** Keep. Edge case.

##### `real availability (getHandedOut / getRealAvailability)` › `counts only units handed out on active orders, whatever their dates`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getHandedOut`, `getRealAvailability` | maps | Integration (DB) |  |

Source: [src/lib/__tests__/availability.test.ts:133](src/lib/__tests__/availability.test.ts#L133)

```ts
it('counts only units handed out on active orders, whatever their dates', () => {
	// Item 1: active order 3 handed out 1 of 3; requested/scheduled orders
	// haven't left the shelf and the returned one is back.
	// Item 2: the overdue active order still has 1 out; rejected counts nothing.
	expect(getHandedOut([1, 2])).toEqual(new Map([[1, 1], [2, 1]]));
	expect(getRealAvailability([1, 2, 999])).toEqual(new Map([[1, 3], [2, 1], [999, 0]]));
});
```

**Evaluation:** Keep.

##### `occupiedByDay` › `clamps claims that start before or end after the window`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `occupiedByDay` | `[2,2,0]` | Unit |  |

Source: [src/lib/__tests__/availability.test.ts:143](src/lib/__tests__/availability.test.ts#L143)

```ts
it('clamps claims that start before or end after the window', () => {
	const occupied = occupiedByDay([{ orderId: 1, itemId: 1, quantity: 2, start: '2026-03-01', end: '2026-03-11' }], TODAY, 3);
	expect(occupied.get(1)).toEqual([2, 2, 0]);
});
```

**Evaluation:** Keep.

##### `setDailyAvailability` › `is limited by the scarcest component per day`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `setDailyAvailability` | `[2,1,0]`, `[0,0,0]` | Unit |  |

Source: [src/lib/__tests__/availability.test.ts:150](src/lib/__tests__/availability.test.ts#L150)

```ts
it('is limited by the scarcest component per day', () => {
	const daily = new Map([
		[1, [4, 3, 1]],
		[2, [2, 2, 2]],
	]);
	// One set = 2x item 1 + 1x item 2.
	expect(setDailyAvailability([{ itemId: 1, quantity: 2 }, { itemId: 2, quantity: 1 }], daily, 3)).toEqual([2, 1, 0]);
	expect(setDailyAvailability([], daily, 3)).toEqual([0, 0, 0]);
});
```

**Evaluation:** Keep.

##### `effectiveEnd (overdue extension, #311)` › `keeps toDate for orders that are not overdue or not active`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `effectiveEnd` | `toDate` | Unit |  |

Source: [src/lib/__tests__/availability.test.ts:165](src/lib/__tests__/availability.test.ts#L165)

```ts
it('keeps toDate for orders that are not overdue or not active', () => {
	expect(effectiveEnd('active', toDate, todayAfter(-1))).toBe(toDate);
	expect(effectiveEnd('active', toDate, todayAfter(0))).toBe(toDate); // 0 days overdue
	expect(effectiveEnd('scheduled', toDate, todayAfter(7))).toBe(toDate);
	expect(effectiveEnd('requested', toDate, todayAfter(14))).toBe(toDate);
});
```

**Evaluation:** Keep.

##### `effectiveEnd (overdue extension, #311)` › `extends in whole weeks to the first boundary strictly after today`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `effectiveEnd` | `+7`, `+14`, `+21` | Unit | days overdue 1, 6, 7, 8, 13, 14 |

Source: [src/lib/__tests__/availability.test.ts:172](src/lib/__tests__/availability.test.ts#L172)

```ts
it('extends in whole weeks to the first boundary strictly after today', () => {
	expect(effectiveEnd('active', toDate, todayAfter(1))).toBe(todayAfter(7));
	expect(effectiveEnd('active', toDate, todayAfter(6))).toBe(todayAfter(7));
	expect(effectiveEnd('active', toDate, todayAfter(7))).toBe(todayAfter(14));
	expect(effectiveEnd('active', toDate, todayAfter(8))).toBe(todayAfter(14));
	expect(effectiveEnd('active', toDate, todayAfter(13))).toBe(todayAfter(14));
	expect(effectiveEnd('active', toDate, todayAfter(14))).toBe(todayAfter(21));
});
```

**Evaluation:** Keep. Exact week boundaries.

##### `effectiveEnd (overdue extension, #311)` › `always ends after today once overdue`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `effectiveEnd` | `> today` | Property | overdue days 1..60 |

Source: [src/lib/__tests__/availability.test.ts:181](src/lib/__tests__/availability.test.ts#L181)

```ts
it('always ends after today once overdue', () => {
	for (let days = 1; days <= 60; days++) {
		const today = todayAfter(days);
		expect(effectiveEnd('active', toDate, today) > today).toBe(true);
	}
});
```

**Evaluation:** Keep. Invariant for #311.

##### `overdue rental on an exact week boundary (#311)` › `still blocks a booking starting tomorrow when exactly 7 days overdue`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getClaims`, `getAvailableForRange`, `getReservationAvailability` | 1 claim; 0 available; `available:false` | Integration (DB) | fake clock |

Source: [src/lib/__tests__/availability.test.ts:194](src/lib/__tests__/availability.test.ts#L194)

```ts
it('still blocks a booking starting tomorrow when exactly 7 days overdue', () => {
	// Item 3 has stock 1, out on order 7 (toDate the 5th). Today is the 12th.
	const today = '2026-03-12';
	expect(getClaims([3], '2026-03-13', '2026-03-13', { today })).toHaveLength(1);
	expect(getAvailableForRange([3], '2026-03-13', '2026-03-15', { today }).get(3)).toBe(0);

	// Same check through the reservation path, which uses Oslo's real
	// "today": pin the clock to midday on the 12th.
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-03-12T12:00:00Z'));
	const [result] = getReservationAvailability({ from: '2026-03-13', to: '2026-03-15' }, [{ itemId: 3, quantity: 1 }]);
	expect(result.available).toBe(false);
	expect(result.peakReserved).toBe(1);
});
```

**Evaluation:** Keep. #311 through the reservation path.

##### `overdue rental on an exact week boundary (#311)` › `still blocks a booking starting tomorrow when exactly 14 days overdue`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getAvailableForRange` | 0, then 1 | Integration (DB) |  |

Source: [src/lib/__tests__/availability.test.ts:209](src/lib/__tests__/availability.test.ts#L209)

```ts
it('still blocks a booking starting tomorrow when exactly 14 days overdue', () => {
	const today = '2026-03-19';
	expect(getAvailableForRange([3], '2026-03-20', '2026-03-20', { today }).get(3)).toBe(0);
	// ...and frees up only after the extended end (the 26th).
	expect(getAvailableForRange([3], '2026-03-27', '2026-03-27', { today }).get(3)).toBe(1);
});
```

**Evaluation:** Keep.

#### `src/lib/__tests__/reservation.test.ts` (Integration (DB); today pinned to 2025-12-01)

##### `isValidDateRange` › `accepts a well-formed range where from <= to`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `isValidDateRange` | `true` | Integration (DB) | a range; a single day |

Source: [src/lib/__tests__/reservation.test.ts:78](src/lib/__tests__/reservation.test.ts#L78)

```ts
it('accepts a well-formed range where from <= to', () => {
	expect(isValidDateRange({ from: '2026-01-01', to: '2026-01-05' })).toBe(true);
	expect(isValidDateRange({ from: '2026-01-01', to: '2026-01-01' })).toBe(true);
});
```

**Evaluation:** Keep.

##### `isValidDateRange` › `rejects a reversed range, missing ends, or malformed dates`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `isValidDateRange` | `false` | Integration (DB) |  |

Source: [src/lib/__tests__/reservation.test.ts:83](src/lib/__tests__/reservation.test.ts#L83)

```ts
it('rejects a reversed range, missing ends, or malformed dates', () => {
	expect(isValidDateRange({ from: '2026-01-05', to: '2026-01-01' })).toBe(false);
	expect(isValidDateRange({ from: '2026-01-01' })).toBe(false);
	expect(isValidDateRange({ to: '2026-01-01' })).toBe(false);
	expect(isValidDateRange({ from: 'not-a-date', to: '2026-01-05' })).toBe(false);
});
```

**Evaluation:** Keep.

##### `isValidDateRange` › `rejects a from date before today, even if well-formed and from <= to`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `isValidDateRange` | `false` | Integration (DB) | yesterday |

Source: [src/lib/__tests__/reservation.test.ts:90](src/lib/__tests__/reservation.test.ts#L90)

```ts
it('rejects a from date before today, even if well-formed and from <= to', () => {
	// "today" is pinned to 2025-12-01 above.
	expect(isValidDateRange({ from: '2025-11-30', to: '2026-01-05' })).toBe(false);
});
```

**Evaluation:** Keep.

##### `isValidDateRange` › `accepts a from date of exactly today`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `isValidDateRange` | `true` | Integration (DB) | today |

Source: [src/lib/__tests__/reservation.test.ts:95](src/lib/__tests__/reservation.test.ts#L95)

```ts
it('accepts a from date of exactly today', () => {
	expect(isValidDateRange({ from: '2025-12-01', to: '2025-12-05' })).toBe(true);
});
```

**Evaluation:** Keep. Boundary.

##### `isValidDateRange` › `accepts a range exactly at the max rental duration (14 inclusive days)`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `isValidDateRange` | `true` | Integration (DB) | 14 days |

Source: [src/lib/__tests__/reservation.test.ts:99](src/lib/__tests__/reservation.test.ts#L99)

```ts
it('accepts a range exactly at the max rental duration (14 inclusive days)', () => {
	expect(isValidDateRange({ from: '2025-12-01', to: '2025-12-14' })).toBe(true);
});
```

**Evaluation:** Keep. Boundary.

##### `isValidDateRange` › `rejects a range one day past the max rental duration`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `isValidDateRange` | `false` | Integration (DB) | 15 days |

Source: [src/lib/__tests__/reservation.test.ts:103](src/lib/__tests__/reservation.test.ts#L103)

```ts
it('rejects a range one day past the max rental duration', () => {
	expect(isValidDateRange({ from: '2025-12-01', to: '2025-12-15' })).toBe(false);
});
```

**Evaluation:** Keep. Boundary.

##### `getReservationAvailability` › `reports unavailable when the requested quantity exceeds stock minus the overlapping reservation`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getReservationAvailability` | `available:false, peakReserved:1` | Integration (DB) | qty 2 of stock 2 with 1 held |

Source: [src/lib/__tests__/reservation.test.ts:109](src/lib/__tests__/reservation.test.ts#L109)

```ts
it('reports unavailable when the requested quantity exceeds stock minus the overlapping reservation', async () => {
	// Item A has 2 in stock, 1 already reserved 01-05..01-10 — requesting
	// 2x during an overlapping range only leaves 1 free.
	const [availability] = getReservationAvailability({ from: '2026-01-06', to: '2026-01-08' }, [
		{ itemId: ITEM_A_ID, quantity: 2 },
	]);
	expect(availability.available).toBe(false);
	expect(availability.peakReserved).toBe(1);
});
```

**Evaluation:** Keep.

##### `getReservationAvailability` › `reports available for the same item/range at a lower requested quantity`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getReservationAvailability` | `true` | Integration (DB) | qty 1 |

Source: [src/lib/__tests__/reservation.test.ts:119](src/lib/__tests__/reservation.test.ts#L119)

```ts
it('reports available for the same item/range at a lower requested quantity', async () => {
	const [availability] = getReservationAvailability({ from: '2026-01-06', to: '2026-01-08' }, [
		{ itemId: ITEM_A_ID, quantity: 1 },
	]);
	expect(availability.available).toBe(true);
});
```

**Evaluation:** Keep. The other side of the boundary.

##### `getReservationAvailability` › `reports available when the requested range does not overlap the existing reservation`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getReservationAvailability` | `true`, peak 0 | Integration (DB) |  |

Source: [src/lib/__tests__/reservation.test.ts:126](src/lib/__tests__/reservation.test.ts#L126)

```ts
it('reports available when the requested range does not overlap the existing reservation', async () => {
	const [availability] = getReservationAvailability({ from: '2026-02-01', to: '2026-02-05' }, [
		{ itemId: ITEM_A_ID, quantity: 2 },
	]);
	expect(availability.available).toBe(true);
	expect(availability.peakReserved).toBe(0);
});
```

**Evaluation:** Keep.

##### `getReservationAvailability` › `reports unavailable for a reversed (empty) range`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getReservationAvailability` | `false` | Integration (DB) |  |

Source: [src/lib/__tests__/reservation.test.ts:134](src/lib/__tests__/reservation.test.ts#L134)

```ts
it('reports unavailable for a reversed (empty) range', () => {
	const [availability] = getReservationAvailability({ from: '2026-02-05', to: '2026-02-01' }, [
		{ itemId: ITEM_B_ID, quantity: 1 },
	]);
	expect(availability.available).toBe(false);
});
```

**Evaluation:** Keep.

##### `getReservationAvailability` › `is unaffected by another item entirely`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getReservationAvailability` | `true`, peak 0 | Integration (DB) |  |

Source: [src/lib/__tests__/reservation.test.ts:141](src/lib/__tests__/reservation.test.ts#L141)

```ts
it('is unaffected by another item entirely', async () => {
	const [availability] = getReservationAvailability({ from: '2026-01-06', to: '2026-01-08' }, [
		{ itemId: ITEM_B_ID, quantity: 5 },
	]);
	expect(availability.available).toBe(true);
	expect(availability.peakReserved).toBe(0);
});
```

**Evaluation:** Keep.

##### `getReservationAvailability` › `does not sum two back-to-back, non-overlapping reservations of the same item at their shared boundary day`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getReservationAvailability` | peak 1 | Integration (DB) | adjacent ranges |

Source: [src/lib/__tests__/reservation.test.ts:149](src/lib/__tests__/reservation.test.ts#L149)

```ts
it('does not sum two back-to-back, non-overlapping reservations of the same item at their shared boundary day', () => {
	// Item A carries two existing 1x reservations that never overlap:
	// 01-01..01-04 and 01-05..01-10 (see the mock db setup above). A query
	// spanning both must report peak demand of 1, not 2 — summing them
	// would previously depend on incidental row order at the 01-05 tie
	// between one interval's start and the other's day-after-end sentinel.
	const [availability] = getReservationAvailability({ from: '2026-01-01', to: '2026-01-10' }, [
		{ itemId: ITEM_A_ID, quantity: 1 },
	]);
	expect(availability.peakReserved).toBe(1);
	expect(availability.available).toBe(true);
});
```

**Evaluation:** Keep. Regression for the tie-break bug.

##### `getReservationAvailability` › `counts a scheduled (moderator-accepted) order toward peak demand, same as requested/active`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getReservationAvailability` | peak 3, `false` | Integration (DB) |  |

Source: [src/lib/__tests__/reservation.test.ts:162](src/lib/__tests__/reservation.test.ts#L162)

```ts
it('counts a scheduled (moderator-accepted) order toward peak demand, same as requested/active', () => {
	// Item B has 5 in stock, 3 already held by a 'scheduled' order over
	// 2026-02-01..2026-02-05 — requesting 3 more during an overlapping
	// range only leaves 2 free.
	const [availability] = getReservationAvailability({ from: '2026-02-02', to: '2026-02-03' }, [
		{ itemId: ITEM_B_ID, quantity: 3 },
	]);
	expect(availability.peakReserved).toBe(3);
	expect(availability.available).toBe(false);
});
```

**Evaluation:** Keep.

##### `getCartLineAvailability` › `reports a plain item line available/unavailable the same as getReservationAvailability`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getCartLineAvailability` | `{false}`, `{true}` | Integration (DB) |  |

Source: [src/lib/__tests__/reservation.test.ts:175](src/lib/__tests__/reservation.test.ts#L175)

```ts
it('reports a plain item line available/unavailable the same as getReservationAvailability', () => {
	const [unavailable] = getCartLineAvailability({ from: '2026-01-06', to: '2026-01-08' }, [
		{ key: 'item:1', itemRequirements: [{ itemId: ITEM_A_ID, quantity: 2 }] },
	]);
	expect(unavailable).toEqual({ key: 'item:1', available: false });

	const [available] = getCartLineAvailability({ from: '2026-01-06', to: '2026-01-08' }, [
		{ key: 'item:2', itemRequirements: [{ itemId: ITEM_B_ID, quantity: 5 }] },
	]);
	expect(available).toEqual({ key: 'item:2', available: true });
});
```

**Evaluation:** Keep.

##### `getCartLineAvailability` › `reports a set line unavailable when any one of its components is`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getCartLineAvailability` | `false` | Integration (DB) |  |

Source: [src/lib/__tests__/reservation.test.ts:187](src/lib/__tests__/reservation.test.ts#L187)

```ts
it('reports a set line unavailable when any one of its components is', () => {
	// Item A only has 1 free unit during this overlap (see the mock db
	// setup above) — a set needing 2 of item A plus some of item B (which
	// has plenty) is unavailable overall, because one insufficient
	// component caps the whole set.
	const [availability] = getCartLineAvailability({ from: '2026-01-06', to: '2026-01-08' }, [
		{
			key: 'set:1',
			itemRequirements: [
				{ itemId: ITEM_A_ID, quantity: 2 },
				{ itemId: ITEM_B_ID, quantity: 1 },
			],
		},
	]);
	expect(availability).toEqual({ key: 'set:1', available: false });
});
```

**Evaluation:** Keep.

##### `getCartLineAvailability` › `reports a set line available when every one of its components is`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getCartLineAvailability` | `true` | Integration (DB) |  |

Source: [src/lib/__tests__/reservation.test.ts:204](src/lib/__tests__/reservation.test.ts#L204)

```ts
it('reports a set line available when every one of its components is', () => {
	const [availability] = getCartLineAvailability({ from: '2026-01-06', to: '2026-01-08' }, [
		{
			key: 'set:1',
			itemRequirements: [
				{ itemId: ITEM_A_ID, quantity: 1 },
				{ itemId: ITEM_B_ID, quantity: 1 },
			],
		},
	]);
	expect(availability).toEqual({ key: 'set:1', available: true });
});
```

**Evaluation:** Keep.

##### `getCartLineAvailability` › `merges demand for a component shared by two different lines before checking either`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getCartLineAvailability` | both `false` | Integration (DB) |  |

Source: [src/lib/__tests__/reservation.test.ts:217](src/lib/__tests__/reservation.test.ts#L217)

```ts
it('merges demand for a component shared by two different lines before checking either', () => {
	// Item A has only 1 free unit during this overlap. A plain item line
	// wanting 1 unit and a set line also needing 1 unit of the same item
	// together demand 2 — more than the 1 actually free — so both lines
	// come back unavailable, even though neither alone would exceed it.
	const availabilities = getCartLineAvailability({ from: '2026-01-06', to: '2026-01-08' }, [
		{ key: 'item:1', itemRequirements: [{ itemId: ITEM_A_ID, quantity: 1 }] },
		{ key: 'set:1', itemRequirements: [{ itemId: ITEM_A_ID, quantity: 1 }] },
	]);
	expect(availabilities).toEqual([
		{ key: 'item:1', available: false },
		{ key: 'set:1', available: false },
	]);
});
```

**Evaluation:** Keep. Without it the shop could overbook.

#### `src/lib/__tests__/reservationStatus.test.ts` (Unit)

##### `deriveReservationStatus` › `asks for dates when none are selected`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `deriveReservationStatus` | `no-dates` | Unit |  |

Source: [src/lib/__tests__/reservationStatus.test.ts:8](src/lib/__tests__/reservationStatus.test.ts#L8)

```ts
it('asks for dates when none are selected', () => {
	const view = deriveReservationStatus({ hasDates: false, availabilities: null });
	expect(view).toMatchObject({ status: 'no-dates', submitEnabled: false, warning: null, error: null, loading: false });
	expect(view.hint).toMatch(/Select your pick-up and return dates/);
});
```

**Evaluation:** Keep.

##### `deriveReservationStatus` › `has its own too-long state, not the fetch error, when the range exceeds the max rental period`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `deriveReservationStatus` | `too-long`; `loading` at exactly the max | Unit | 20 vs 14; 14 vs 14 |

Source: [src/lib/__tests__/reservationStatus.test.ts:14](src/lib/__tests__/reservationStatus.test.ts#L14)

```ts
it('has its own too-long state, not the fetch error, when the range exceeds the max rental period', () => {
	const view = deriveReservationStatus({ hasDates: true, availabilities: null, rentalDays: 20, maxRentalDays: 14 });
	expect(view).toMatchObject({ status: 'too-long', submitEnabled: false, error: null, loading: false });
	expect(view.warning).toMatch(/maximum rental period is 14 days.*selected 20/);
	expect(view.hint).toMatch(/shorter rental period/);
	// Exactly the max is fine.
	expect(deriveReservationStatus({ hasDates: true, availabilities: null, rentalDays: 14, maxRentalDays: 14 }).status).toBe('loading');
});
```

**Evaluation:** Keep. Boundary.

##### `deriveReservationStatus` › `keeps submit disabled while the check is in flight`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `deriveReservationStatus` | `loading` | Unit |  |

Source: [src/lib/__tests__/reservationStatus.test.ts:23](src/lib/__tests__/reservationStatus.test.ts#L23)

```ts
it('keeps submit disabled while the check is in flight', () => {
	expect(deriveReservationStatus({ hasDates: true, availabilities: null })).toMatchObject({ status: 'loading', submitEnabled: false, loading: true });
});
```

**Evaluation:** Keep.

##### `deriveReservationStatus` › `shows an error and keeps submit disabled when the fetch fails`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `deriveReservationStatus` | `error` | Unit |  |

Source: [src/lib/__tests__/reservationStatus.test.ts:27](src/lib/__tests__/reservationStatus.test.ts#L27)

```ts
it('shows an error and keeps submit disabled when the fetch fails', () => {
	const view = deriveReservationStatus({ hasDates: true, availabilities: 'error' });
	expect(view).toMatchObject({ status: 'error', submitEnabled: false, warning: null, loading: false });
	expect(view.error).toMatch(/couldn't check availability/);
	expect(view.hint).not.toMatch(/Select your pick-up/);
});
```

**Evaluation:** Keep.

##### `deriveReservationStatus` › `has an explicit none-available state when dates are picked but nothing is free`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `deriveReservationStatus` | `none-available` | Unit |  |

Source: [src/lib/__tests__/reservationStatus.test.ts:34](src/lib/__tests__/reservationStatus.test.ts#L34)

```ts
it('has an explicit none-available state when dates are picked but nothing is free', () => {
	const view = deriveReservationStatus({ hasDates: true, availabilities: [no, no] });
	expect(view).toMatchObject({ status: 'none-available', submitEnabled: false, error: null });
	expect(view.warning).toMatch(/None of your items/);
	expect(view.hint).toMatch(/Choose different dates/);
	expect(view.hint).not.toMatch(/Select your pick-up/);
});
```

**Evaluation:** Keep.

##### `deriveReservationStatus` › `blocks submit when only some lines are available (orders are never split)`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `deriveReservationStatus` | `some-unavailable` | Unit |  |

Source: [src/lib/__tests__/reservationStatus.test.ts:42](src/lib/__tests__/reservationStatus.test.ts#L42)

```ts
it('blocks submit when only some lines are available (orders are never split)', () => {
	const view = deriveReservationStatus({ hasDates: true, availabilities: [yes, no] });
	expect(view).toMatchObject({ status: 'some-unavailable', submitEnabled: false });
	expect(view.warning).toMatch(/Some items/);
});
```

**Evaluation:** Keep.

##### `deriveReservationStatus` › `enables submit when every line is available`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `deriveReservationStatus` | `all-available`, the full view | Unit |  |

Source: [src/lib/__tests__/reservationStatus.test.ts:48](src/lib/__tests__/reservationStatus.test.ts#L48)

```ts
it('enables submit when every line is available', () => {
	expect(deriveReservationStatus({ hasDates: true, availabilities: [yes, yes] })).toEqual({
		status: 'all-available',
		submitEnabled: true,
		hint: '',
		warning: null,
		error: null,
		loading: false,
	});
});
```

**Evaluation:** Keep.

Together these 7 tests reach every value of `ReservationStatus`.

#### `src/lib/__tests__/dates.test.ts` (Unit)

##### `nowInOslo` › `reads the Oslo wall clock (CEST in summer, CET in winter), 24h, crossing midnight`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `nowInOslo` | `{date,time}` | Unit | summer, winter, 22:30Z |

Source: [src/lib/__tests__/dates.test.ts:14](src/lib/__tests__/dates.test.ts#L14)

```ts
it('reads the Oslo wall clock (CEST in summer, CET in winter), 24h, crossing midnight', () => {
	expect(nowInOslo(new Date('2026-07-01T10:05:00Z'))).toEqual({ date: '2026-07-01', time: '12:05' });
	expect(nowInOslo(new Date('2026-01-15T10:05:00Z'))).toEqual({ date: '2026-01-15', time: '11:05' });
	expect(nowInOslo(new Date('2026-07-01T22:30:00Z'))).toEqual({ date: '2026-07-02', time: '00:30' });
});
```

**Evaluation:** Keep. DST.

##### `isIsoDate` › `accepts real dates, including leap day`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `isIsoDate` | `true` | Unit | 2028-02-29 |

Source: [src/lib/__tests__/dates.test.ts:22](src/lib/__tests__/dates.test.ts#L22)

```ts
it('accepts real dates, including leap day', () => {
	expect(isIsoDate('2026-09-06')).toBe(true);
	expect(isIsoDate('2028-02-29')).toBe(true);
});
```

**Evaluation:** Keep.

##### `isIsoDate` › `rejects malformed and impossible dates`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `isIsoDate` | `false` | Unit | 02-31, 2027-02-29, month 13, no zero padding, `''` |

Source: [src/lib/__tests__/dates.test.ts:26](src/lib/__tests__/dates.test.ts#L26)

```ts
it('rejects malformed and impossible dates', () => {
	expect(isIsoDate('2026-02-31')).toBe(false);
	expect(isIsoDate('2027-02-29')).toBe(false);
	expect(isIsoDate('2026-13-01')).toBe(false);
	expect(isIsoDate('2026-9-6')).toBe(false);
	expect(isIsoDate('')).toBe(false);
});
```

**Evaluation:** Keep. Also covers `pickupDays.isValidDateString` (an alias).

##### `addDaysIso` › `crosses month and year boundaries`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `addDaysIso` | dates | Unit | ±1 at month and year ends, +7 |

Source: [src/lib/__tests__/dates.test.ts:36](src/lib/__tests__/dates.test.ts#L36)

```ts
it('crosses month and year boundaries', () => {
	expect(addDaysIso('2026-01-31', 1)).toBe('2026-02-01');
	expect(addDaysIso('2026-12-31', 1)).toBe('2027-01-01');
	expect(addDaysIso('2026-03-01', -1)).toBe('2026-02-28');
	expect(addDaysIso('2026-09-06', 7)).toBe('2026-09-13');
});
```

**Evaluation:** Keep.

##### `daysInclusive` › `counts both ends`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `daysInclusive` | 1, 3, 3 (across DST) | Unit |  |

Source: [src/lib/__tests__/dates.test.ts:45](src/lib/__tests__/dates.test.ts#L45)

```ts
it('counts both ends', () => {
	expect(daysInclusive('2026-09-06', '2026-09-06')).toBe(1);
	expect(daysInclusive('2026-09-06', '2026-09-08')).toBe(3);
	expect(daysInclusive('2026-03-28', '2026-03-30')).toBe(3); // DST change
});
```

**Evaluation:** Keep.

##### `display formatting` › `formats bare dates with a fixed locale`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `formatDateDisplay` | nb-NO strings | Unit | with and without weekday |

Source: [src/lib/__tests__/dates.test.ts:56](src/lib/__tests__/dates.test.ts#L56)

```ts
it('formats bare dates with a fixed locale', () => {
	expect(norm(formatDateDisplay('2026-10-03'))).toBe('3. okt. 2026');
	expect(norm(formatDateDisplay('2026-10-03', { weekday: true }))).toBe('lør. 3. okt. 2026');
});
```

**Evaluation:** Keep.

##### `display formatting` › `formats date-times in Europe/Oslo regardless of host timezone`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `formatDateTimeDisplay` | nb-NO | Unit | summer, winter |

Source: [src/lib/__tests__/dates.test.ts:60](src/lib/__tests__/dates.test.ts#L60)

```ts
it('formats date-times in Europe/Oslo regardless of host timezone', () => {
	expect(norm(formatDateTimeDisplay(new Date('2026-07-01T10:30:00Z')))).toBe('1. juli 2026, 12:30');
	expect(norm(formatDateTimeDisplay(new Date('2026-01-01T10:30:00Z')))).toBe('1. jan. 2026, 11:30');
});
```

**Evaluation:** Keep.

##### `display formatting` › `formats dd/mm/yy as the date reads in Oslo`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `formatDateDdMmYy` | `20/09/26`, `13/10/26` | Unit | 23:30Z |

Source: [src/lib/__tests__/dates.test.ts:64](src/lib/__tests__/dates.test.ts#L64)

```ts
it('formats dd/mm/yy as the date reads in Oslo', () => {
	expect(formatDateDdMmYy(new Date('2026-09-20T10:00:00Z'))).toBe('20/09/26');
	// 23:30 UTC on the 12th is already the 13th in Oslo.
	expect(formatDateDdMmYy(new Date('2026-10-12T23:30:00Z'))).toBe('13/10/26');
});
```

**Evaluation:** Keep.

##### `display formatting` › `formats a bare YYYY-MM-DD date as dd/mm/yy`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `formatIsoDateDdMmYy` | strings | Unit |  |

Source: [src/lib/__tests__/dates.test.ts:69](src/lib/__tests__/dates.test.ts#L69)

```ts
it('formats a bare YYYY-MM-DD date as dd/mm/yy', () => {
	expect(formatIsoDateDdMmYy('2023-05-15')).toBe('15/05/23');
	expect(formatIsoDateDdMmYy('2001-12-01')).toBe('01/12/01');
});
```

**Evaluation:** Keep.

#### `src/lib/__tests__/pickupDays.test.ts` (Integration (DB), tables cleared before each test; `isValidTimeString` is Unit)

##### `isValidTimeString` › `accepts HH:MM 24h and rejects everything else`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `isValidTimeString` | `{true,false}` | Unit | 00:00, 23:59, 24:00, `9:00`, `''` |

Source: [src/lib/__tests__/pickupDays.test.ts:44](src/lib/__tests__/pickupDays.test.ts#L44)

```ts
it('accepts HH:MM 24h and rejects everything else', () => {
	expect(isValidTimeString('18:00')).toBe(true);
	expect(isValidTimeString('00:00')).toBe(true);
	expect(isValidTimeString('23:59')).toBe(true);
	expect(isValidTimeString('24:00')).toBe(false);
	expect(isValidTimeString('9:00')).toBe(false);
	expect(isValidTimeString('')).toBe(false);
});
```

**Evaluation:** Keep. Boundaries.

##### `single pickup days` › `creating then listing round-trips, sorted ascending by date`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createSingleDays` | sorted dates | Integration (DB) |  |

Source: [src/lib/__tests__/pickupDays.test.ts:55](src/lib/__tests__/pickupDays.test.ts#L55)

```ts
it('creating then listing round-trips, sorted ascending by date', async () => {
	await createSingleDays(MODERATOR_A, [
		{ date: '2026-09-20', startTime: '10:00', endTime: '12:00', where: 'At Vulkan' },
		{ date: '2026-09-10', startTime: '09:00', endTime: '10:00', where: null },
	]);
	const dates = await upcomingDates('2026-01-01');
	expect(dates).toEqual(['2026-09-10', '2026-09-20']);
});
```

**Evaluation:** Keep.

##### `single pickup days` › `silently drops a malformed date rather than throwing`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createSingleDays` | `undefined`; nothing stored | Integration (DB) |  |

Source: [src/lib/__tests__/pickupDays.test.ts:64](src/lib/__tests__/pickupDays.test.ts#L64)

```ts
it('silently drops a malformed date rather than throwing', async () => {
	await expect(createSingleDays(MODERATOR_A, [{ date: 'not-a-date', startTime: '09:00', endTime: '10:00', where: null }])).resolves.toBeUndefined();
	expect(await upcomingDates('2026-01-01')).toEqual([]);
});
```

**Evaluation:** Keep.

##### `single pickup days` › `re-submitting the exact same date and time for the same moderator does not duplicate`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createSingleDays` | 1 row | Integration (DB) |  |

Source: [src/lib/__tests__/pickupDays.test.ts:69](src/lib/__tests__/pickupDays.test.ts#L69)

```ts
it('re-submitting the exact same date and time for the same moderator does not duplicate', async () => {
	await createSingleDays(MODERATOR_A, [{ date: '2026-09-10', startTime: '10:00', endTime: '12:00', where: 'At Vulkan' }]);
	await createSingleDays(MODERATOR_A, [{ date: '2026-09-10', startTime: '10:00', endTime: '12:00', where: 'At Vulkan' }]);
	const rows = await listUpcomingPickupDays('2026-01-01');
	expect(rows).toHaveLength(1);
});
```

**Evaluation:** Keep.

##### `single pickup days` › `a moderator can offer more than one time window on the same date`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createSingleDays` | 2 rows | Integration (DB) |  |

Source: [src/lib/__tests__/pickupDays.test.ts:76](src/lib/__tests__/pickupDays.test.ts#L76)

```ts
it('a moderator can offer more than one time window on the same date', async () => {
	await createSingleDays(MODERATOR_A, [
		{ date: '2026-09-10', startTime: '12:00', endTime: '14:00', where: 'At Vulkan' },
		{ date: '2026-09-10', startTime: '18:00', endTime: '20:00', where: 'At Vulkan' },
	]);
	const rows = await listUpcomingPickupDays('2026-01-01');
	expect(rows).toHaveLength(2);
	expect(rows.every((r) => r.date === '2026-09-10')).toBe(true);
	expect(rows.map((r) => r.startTime)).toEqual(['12:00', '18:00']);
});
```

**Evaluation:** Keep.

##### `single pickup days` › `two different moderators can each offer the same date`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createSingleDays` | 2 rows | Integration (DB) |  |

Source: [src/lib/__tests__/pickupDays.test.ts:87](src/lib/__tests__/pickupDays.test.ts#L87)

```ts
it('two different moderators can each offer the same date', async () => {
	await createSingleDays(MODERATOR_A, [{ date: '2026-09-10', startTime: '09:00', endTime: '10:00', where: null }]);
	await createSingleDays(MODERATOR_B, [{ date: '2026-09-10', startTime: '09:00', endTime: '10:00', where: null }]);
	const rows = await listUpcomingPickupDays('2026-01-01');
	expect(rows).toHaveLength(2);
});
```

**Evaluation:** Keep.

##### `single pickup days` › `upcoming pickup windows excludes dates before the given floor`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getUpcomingPickupWindows` | `['2026-09-15']` | Integration (DB) |  |

Source: [src/lib/__tests__/pickupDays.test.ts:94](src/lib/__tests__/pickupDays.test.ts#L94)

```ts
it('upcoming pickup windows excludes dates before the given floor', async () => {
	await createSingleDays(MODERATOR_A, [
		{ date: '2026-09-01', startTime: '09:00', endTime: '10:00', where: null },
		{ date: '2026-09-15', startTime: '09:00', endTime: '10:00', where: null },
	]);
	expect(await upcomingDates('2026-09-10')).toEqual(['2026-09-15']);
});
```

**Evaluation:** Keep.

##### `single pickup days` › `pickup windows carry time and place, are deduplicated, and sorted by start time`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getUpcomingPickupWindows`, `getPickupWindowsForDate`, `getOrderPickupWindows` | windows; `[]`; `undefined` for active, returned and rejected | Integration (DB) |  |

Source: [src/lib/__tests__/pickupDays.test.ts:102](src/lib/__tests__/pickupDays.test.ts#L102)

```ts
it('pickup windows carry time and place, are deduplicated, and sorted by start time', async () => {
	await createSingleDays(MODERATOR_A, [
		{ date: '2026-09-10', startTime: '18:00', endTime: '20:00', where: 'At Vulkan' },
		{ date: '2026-09-10', startTime: '12:00', endTime: '14:00', where: null },
		{ date: '2026-09-01', startTime: '09:00', endTime: '10:00', where: null },
	]);
	await createSingleDays(MODERATOR_B, [{ date: '2026-09-10', startTime: '18:00', endTime: '20:00', where: 'At Vulkan' }]);

	expect(await getUpcomingPickupWindows({ date: '2026-09-10', time: '00:00' })).toEqual({
		'2026-09-10': [
			{ startTime: '12:00', endTime: '14:00', where: null },
			{ startTime: '18:00', endTime: '20:00', where: 'At Vulkan' },
		],
	});
	// Exact-date lookup (for order pages) isn't floored to upcoming.
	expect(await getPickupWindowsForDate('2026-09-01')).toEqual([{ startTime: '09:00', endTime: '10:00', where: null }]);
	expect(await getPickupWindowsForDate('2026-09-02')).toEqual([]);
	// Order pages: the order's pick-up date windows until #367 adds pickupDayId.
	expect(await getOrderPickupWindows({ fromDate: '2026-09-01', status: 'scheduled' })).toEqual([{ startTime: '09:00', endTime: '10:00', where: null }]);
	// Not shown once the pick-up is no longer ahead.
	for (const status of ['active', 'returned', 'rejected']) {
		expect(await getOrderPickupWindows({ fromDate: '2026-09-01', status })).toBeUndefined();
	}
});
```

**Evaluation:** Keep.

##### `single pickup days` › `upcoming pickup windows drop today's windows that have already ended`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getUpcomingPickupWindows` |  | Integration (DB) | time 14:00, 20:00 |

Source: [src/lib/__tests__/pickupDays.test.ts:127](src/lib/__tests__/pickupDays.test.ts#L127)

```ts
it('upcoming pickup windows drop today\'s windows that have already ended', async () => {
	await createSingleDays(MODERATOR_A, [
		{ date: '2026-09-10', startTime: '12:00', endTime: '14:00', where: null },
		{ date: '2026-09-10', startTime: '18:00', endTime: '20:00', where: null },
		{ date: '2026-09-11', startTime: '09:00', endTime: '10:00', where: null },
	]);
	expect(await getUpcomingPickupWindows({ date: '2026-09-10', time: '14:00' })).toEqual({
		'2026-09-10': [{ startTime: '18:00', endTime: '20:00', where: null }],
		'2026-09-11': [{ startTime: '09:00', endTime: '10:00', where: null }],
	});
	// Once the last window of today has ended, today no longer colours.
	expect(Object.keys(await getUpcomingPickupWindows({ date: '2026-09-10', time: '20:00' }))).toEqual(['2026-09-11']);
});
```

**Evaluation:** Keep.

##### `single pickup days` › `a moderator can only delete their own single day`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `deleteSingleDay` | `false`, then `true` | Integration (DB) |  |

Source: [src/lib/__tests__/pickupDays.test.ts:141](src/lib/__tests__/pickupDays.test.ts#L141)

```ts
it('a moderator can only delete their own single day', async () => {
	await createSingleDays(MODERATOR_A, [{ date: '2026-09-10', startTime: '09:00', endTime: '10:00', where: null }]);
	const [row] = await listUpcomingPickupDays('2026-01-01');

	expect(await deleteSingleDay(row.id, MODERATOR_B)).toBe(false);
	expect(await listUpcomingPickupDays('2026-01-01')).toHaveLength(1);

	expect(await deleteSingleDay(row.id, MODERATOR_A)).toBe(true);
	expect(await listUpcomingPickupDays('2026-01-01')).toHaveLength(0);
});
```

**Evaluation:** Keep. Authorisation.

##### `recurring pickup days` › `generates one pickup_days row per matching weekday in range, kind "recurring"`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createRecurringRule` | 3 Mondays | Integration (DB) |  |

Source: [src/lib/__tests__/pickupDays.test.ts:154](src/lib/__tests__/pickupDays.test.ts#L154)

```ts
it('generates one pickup_days row per matching weekday in range, kind "recurring"', async () => {
	// 2026-09-07 is a Monday; the range covers exactly 3 Mondays (7, 14, 21).
	await createRecurringRule({
		createdByUserId: ADMIN,
		weekday: 1,
		startTime: '18:00',
		endTime: '20:00',
		startDate: '2026-09-07',
		endDate: '2026-09-25',
	});
	const rows = await listUpcomingPickupDays('2026-01-01');
	expect(rows.map((r) => r.date)).toEqual(['2026-09-07', '2026-09-14', '2026-09-21']);
	expect(rows.every((r) => r.kind === 'recurring')).toBe(true);
	expect(rows.every((r) => r.startTime === '18:00' && r.endTime === '20:00')).toBe(true);
});
```

**Evaluation:** Keep.

##### `recurring pickup days` › `a range with no matching weekday still creates the rule with zero generated days`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createRecurringRule` | rule id > 0; 0 days | Integration (DB) |  |

Source: [src/lib/__tests__/pickupDays.test.ts:170](src/lib/__tests__/pickupDays.test.ts#L170)

```ts
it('a range with no matching weekday still creates the rule with zero generated days', async () => {
	const rule = await createRecurringRule({
		createdByUserId: ADMIN,
		weekday: 1, // Monday
		startTime: '18:00',
		endTime: '20:00',
		startDate: '2026-09-08', // Tuesday
		endDate: '2026-09-12', // Saturday, no Monday in between
	});
	expect(rule.id).toBeGreaterThan(0);
	expect(await listUpcomingPickupDays('2026-01-01')).toHaveLength(0);
	expect(await listRecurringRules()).toHaveLength(1);
});
```

**Evaluation:** Keep.

##### `recurring pickup days` › `deleting a rule cascades to its generated days`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `deleteRecurringRule` | `true`; 0 rows | Integration (DB) |  |

Source: [src/lib/__tests__/pickupDays.test.ts:184](src/lib/__tests__/pickupDays.test.ts#L184)

```ts
it('deleting a rule cascades to its generated days', async () => {
	const rule = await createRecurringRule({
		createdByUserId: ADMIN,
		weekday: 1,
		startTime: '18:00',
		endTime: '20:00',
		startDate: '2026-09-07',
		endDate: '2026-09-21',
	});
	expect(await listUpcomingPickupDays('2026-01-01')).not.toHaveLength(0);

	expect(await deleteRecurringRule(rule.id)).toBe(true);
	expect(await listUpcomingPickupDays('2026-01-01')).toHaveLength(0);
	expect(await listRecurringRules()).toHaveLength(0);
});
```

**Evaluation:** Keep.

##### `recurring pickup days` › `deleting an unknown rule id returns false`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `deleteRecurringRule` | `false` | Integration (DB) |  |

Source: [src/lib/__tests__/pickupDays.test.ts:200](src/lib/__tests__/pickupDays.test.ts#L200)

```ts
it('deleting an unknown rule id returns false', async () => {
	expect(await deleteRecurringRule(999999)).toBe(false);
});
```

**Evaluation:** Keep.

##### `single and recurring days union for the reservation calendar` › `upcoming pickup windows includes both kinds, deduplicated`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getUpcomingPickupWindows` | 1 date | Integration (DB) |  |

Source: [src/lib/__tests__/pickupDays.test.ts:206](src/lib/__tests__/pickupDays.test.ts#L206)

```ts
it('upcoming pickup windows includes both kinds, deduplicated', async () => {
	await createSingleDays(MODERATOR_A, [{ date: '2026-09-07', startTime: '09:00', endTime: '10:00', where: null }]);
	await createRecurringRule({
		createdByUserId: ADMIN,
		weekday: 1,
		startTime: '18:00',
		endTime: '20:00',
		startDate: '2026-09-07',
		endDate: '2026-09-07',
	});
	expect(await upcomingDates('2026-01-01')).toEqual(['2026-09-07']);
});
```

**Evaluation:** Keep.

#### `src/lib/__tests__/pickupDayKinds.test.ts` (Unit)

##### `buildPickupDayKinds` › `maps rows to recurring/mine/other, recurring beating mine beating other`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `buildPickupDayKinds` | all 3 kinds | Unit | 7 rows; precedence checked in both orders |

Source: [src/lib/__tests__/pickupDayKinds.test.ts:5](src/lib/__tests__/pickupDayKinds.test.ts#L5)

```ts
it('maps rows to recurring/mine/other, recurring beating mine beating other', () => {
	const kinds = buildPickupDayKinds(
		[
			{ date: '2026-11-02', kind: 'single', userId: 'other' },
			{ date: '2026-11-02', kind: 'single', userId: 'me' },
			{ date: '2026-11-03', kind: 'single', userId: 'me' },
			{ date: '2026-11-03', kind: 'recurring', userId: 'admin' },
			{ date: '2026-11-04', kind: 'single', userId: 'other' },
			{ date: '2026-11-05', kind: 'recurring', userId: 'admin' },
			{ date: '2026-11-05', kind: 'single', userId: 'me' },
		],
		'me',
	);
	expect(kinds).toEqual({ '2026-11-02': 'mine', '2026-11-03': 'recurring', '2026-11-04': 'other', '2026-11-05': 'recurring' });
});
```

**Evaluation:** Keep.

##### `pickupDayPartsFor` › `matches server date keys for Cally UTC-midnight dates, across both DST switches`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `pickupDayPartsFor` | the kinds | Unit | 2026-03-29, 2026-10-25 |

Source: [src/lib/__tests__/pickupDayKinds.test.ts:26](src/lib/__tests__/pickupDayKinds.test.ts#L26)

```ts
it('matches server date keys for Cally UTC-midnight dates, across both DST switches', () => {
	expect(parts(new Date(Date.UTC(2026, 2, 29)))).toBe('mine');
	expect(parts(new Date(Date.UTC(2026, 9, 25)))).toBe('recurring');
	expect(parts(new Date(Date.UTC(2026, 11, 31)))).toBe('other');
});
```

**Evaluation:** Keep. DST regression.

##### `pickupDayPartsFor` › `returns no part for days without a pickup day, including neighbours`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `pickupDayPartsFor` | `''` | Unit | ±1 day |

Source: [src/lib/__tests__/pickupDayKinds.test.ts:32](src/lib/__tests__/pickupDayKinds.test.ts#L32)

```ts
it('returns no part for days without a pickup day, including neighbours', () => {
	expect(parts(new Date(Date.UTC(2026, 2, 28)))).toBe('');
	expect(parts(new Date(Date.UTC(2026, 2, 30)))).toBe('');
});
```

**Evaluation:** Keep.

### Removed

| Test | Reason |
|---|---|
| `availability.test.ts` › `date helpers` › `adds days across month ends and counts inclusively` | A duplicate of `dates.test.ts` (`addDaysIso`, `daysInclusive`), which covers the same functions with more boundaries (year end, negative offsets, DST). |
| `availability.test.ts` › `getClaims` › `uses the handed-out quantity once a moderator has recorded it` | Covered by `getDailyAvailability` › `subtracts each order…`: order 3 (requested 3, handed out 1) gives 3 of 4 on the 9th–11th, which only happens if the retrieved quantity is used. `getHandedOut` checks it again. |
| `pickupDays.test.ts` › `isValidDateString` › `accepts YYYY-MM-DD and rejects everything else` | `isValidDateString` is `return isIsoDate(value)`. `dates.test.ts`'s `isIsoDate` tests are a strict superset (they also cover impossible dates and leap days). |

---

## 6. Orders (member and moderator)

### Functions

| Function | File | Return type | Bounds |
|---|---|---|---|
| `generateOrderCode(role)` | `src/lib/orderCode.ts` | `string` | `/^[2-9]{2}[A-HJ-NP-Z]{2}[ABIM]$/`; the last letter is set by the role |
| `isOrderCodeFormat(v)` | `src/lib/orderCode.ts` | `boolean` | |
| `ORDER_STATUSES`, `RESERVING_STATUSES` | `src/lib/orderStatus.ts` | `readonly OrderStatus[]` | |
| `isOrderStatus(v)` | `src/lib/orderStatus.ts` | `boolean` (type guard) | |
| `memberOrderAction(status)` | `src/lib/orderStatus.ts` | `'delete' \| 'cancel' \| null` | |
| `isPickupPending(status)` | `src/lib/orderStatus.ts` | `boolean` | |
| `setOrderNotice` / `takeOrderNotice` | `src/lib/orderNotice.ts` | `void` / `{ kind: 'deleted'\|'cancelled'; orderCode } \| null` | read once (the cookie is cleared on read) |
| `toOrderItemView(src)` | `src/lib/orderItemView.ts` | `OrderItemView` | `itemImageUrl: string \| null`, `href: string \| null` |
| `createOrder(input)` | `src/lib/orders.ts` | `Promise<CreateOrderResult>` | `{ok:true, orderId, orderCode}` or `{ok:false}` with `'empty_cart' \| 'unavailable' (+ids) \| 'user_not_found' \| 'already_ordered' (+orderCode \| null)` |
| `findOrderCodeForCart(user, cart)` | `src/lib/orders.ts` | `Promise<string \| null>` | |
| `deleteOrder(input)` | `src/lib/orders.ts` | `Promise<DeleteOrderResult>` | `{ok:true}`, `not_found`, `not_deletable` (+status) |
| `cancelOrder(input)` | `src/lib/orders.ts` | `Promise<CancelOrderResult>` | `{ok:true}`, `not_found`, `not_cancellable` (+status) |
| `rescheduleOrder(input)` | `src/lib/orders.ts` | `Promise<RescheduleOrderResult>` | `{ok:true, fromDate, toDate}`, `not_found`, `not_modifiable` (+status), `invalid_dates`, `unavailable` (+ids) |
| `getMemberOrder(code, user)` | `src/lib/orders.ts` | `Promise<Order & items \| undefined>` | |
| `getMemberOrderRows(user)` / `getAllOrderRows(status?)` | `src/lib/orders.ts` | `Promise<OrderRow[]>` | the member view has no `customerName` |
| `getOrderDetail(id)` | `src/lib/moderatorOrders.ts` | `Promise<OrderDetail \| null>` | per item: `archived`, `doubleBooked` |
| `getOrderIdByCode(code)` | `src/lib/moderatorOrders.ts` | `Promise<number \| null>` | |
| `acceptOrder(id)` | `src/lib/moderatorOrders.ts` | `Promise<{ok:true} \| {ok:false; error:'not_pending_review'}>` | |
| `rejectOrder(id, reason)` | `src/lib/moderatorOrders.ts` | `Promise<… \| 'blank_reason' \| 'not_pending_review'>` | |
| `confirmRetrieval(id, mod, lines)` | `src/lib/moderatorOrders.ts` | `Promise<{ok:true} \| 'not_acceptable' \| 'quantity_exceeds_requested' \| 'moderator_not_found'>` | |
| `markReturned(id, mod)` | `src/lib/moderatorOrders.ts` | `Promise<{ok:true} \| 'not_active' \| 'moderator_not_found'>` | |
| `getFollowingRentalWorries(id)` | `src/lib/moderatorOrders.ts` | `Promise<FollowingRentalWarning[]>` | |
| `POST /api/moderator/retrieve` | `src/pages/api/moderator/retrieve.ts` | `Promise<Response>` | 403, or 303 to `?error=not_found` / `/moderator/retrieve/<id>` |

### Current tests

#### `src/lib/__tests__/orderCode.test.ts`

##### `generateOrderCode` › `gives a %s a valid code ending in %s, with no 0/O or 1/I in its random part` (4 cases) **(Refactored)**

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `generateOrderCode`, `isOrderCodeFormat` | valid codes ending A, B, I or M | Property, 50 samples per role | all 4 roles |

Source: [src/lib/__tests__/orderCode.test.ts:8](src/lib/__tests__/orderCode.test.ts#L8)

```ts
it.each([
	['member', 'M'],
	['admin', 'A'],
	['board', 'B'],
	['moderator', 'I'], // instructor
] as const)('gives a %s a valid code ending in %s, with no 0/O or 1/I in its random part', (role, letter) => {
	for (let i = 0; i < SAMPLES; i++) {
		const code = generateOrderCode(role);
		expect(isOrderCodeFormat(code)).toBe(true);
		expect(code.at(-1)).toBe(letter);
		// The fixed 5th character legitimately can be 'I' (moderator); only
		// the two random digits and two random letters must avoid the pairs.
		expect(code.slice(0, 4)).not.toMatch(/[01IO]/);
	}
});
```

**Evaluation:** Keep. Members read the code aloud to moderators, so ambiguous characters cause mistakes. This replaces 4 copy-pasted suffix tests, a single-sample format test, an ambiguous-character test that only checked members, and an "accepts every generated code" loop. Each role now gets all three checks.

##### `isOrderCodeFormat` › `rejects %j` (9 cases)

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `isOrderCodeFormat` | `false` | Unit | too short or long, lower case, a bad role letter, an excluded digit or letter, wrong order, `#`, `''` |

Source: [src/lib/__tests__/orderCode.test.ts:26](src/lib/__tests__/orderCode.test.ts#L26)

```ts
it.each(['23AB', '23ABMM', '23abm', '23ABX', '03ABM', '23OBM', 'AB23M', '#23ABM', ''])('rejects %j', (code) => {
	expect(isOrderCodeFormat(code)).toBe(false);
});
```

**Evaluation:** Keep. This gates the order-notice cookie and lookups.

#### `src/lib/__tests__/orderStatus.test.ts` (Unit)

##### `order status constants` › `ORDER_STATUSES matches the schema enum`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| constant | equal to the schema enum | Unit |  |

Source: [src/lib/__tests__/orderStatus.test.ts:6](src/lib/__tests__/orderStatus.test.ts#L6)

```ts
it('ORDER_STATUSES matches the schema enum', () => {
	expect([...ORDER_STATUSES]).toEqual([...orders.status.enumValues]);
});
```

**Evaluation:** Keep. Catches drift between the code and the schema.

##### `order status constants` › `only requested, scheduled and active orders hold stock (a cancelled one frees it)` **(Refactored)**

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `RESERVING_STATUSES` | the exact list | Unit |  |

Source: [src/lib/__tests__/orderStatus.test.ts:9](src/lib/__tests__/orderStatus.test.ts#L9)

```ts
it('only requested, scheduled and active orders hold stock (a cancelled one frees it)', () => {
	expect([...RESERVING_STATUSES]).toEqual(['requested', 'scheduled', 'active']);
});
```

**Evaluation:** Keep. A cancellation frees stock (#371). The two redundant assertions, which the exact-list check already implied, were dropped.

##### `order status constants` › `isOrderStatus validates`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `isOrderStatus` | `{true,false}` | Unit | `'scheduled'`, `'nope'`, `null` |

Source: [src/lib/__tests__/orderStatus.test.ts:12](src/lib/__tests__/orderStatus.test.ts#L12)

```ts
it('isOrderStatus validates', () => {
	expect(isOrderStatus('scheduled')).toBe(true);
	expect(isOrderStatus('nope')).toBe(false);
	expect(isOrderStatus(null)).toBe(false);
});
```

**Evaluation:** Keep.

##### `a %s order` › `offers the member: %s` (6 cases) **(Refactored)**

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `memberOrderAction` | `'delete'`, `'cancel'`, `null` | Unit | every status |

Source: [src/lib/__tests__/orderStatus.test.ts:30](src/lib/__tests__/orderStatus.test.ts#L30)

```ts
const STATUS_TABLE = [
	['requested', 'delete', true],
	['scheduled', 'cancel', true],
	['active', null, false],
	['returned', null, false],
	['rejected', null, false],
	['cancelled', null, false],
] as const;

describe.each(STATUS_TABLE)('a %s order', (status, action, pickupPending) => {
	it(`offers the member: ${action}`, () => {
		expect(memberOrderAction(status)).toBe(action);
	});
	it(`pick-up pending: ${pickupPending}`, () => {
		expect(isPickupPending(status)).toBe(pickupPending);
	});
});
```

**Evaluation:** Keep. Decides which button a member sees.

##### `a %s order` › `pick-up pending: %s` (6 cases) **(Refactored)**

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `isPickupPending` | `{true,false}` | Unit | every status |

Source: [src/lib/__tests__/orderStatus.test.ts:30](src/lib/__tests__/orderStatus.test.ts#L30)

```ts
const STATUS_TABLE = [
	['requested', 'delete', true],
	['scheduled', 'cancel', true],
	['active', null, false],
	['returned', null, false],
	['rejected', null, false],
	['cancelled', null, false],
] as const;

describe.each(STATUS_TABLE)('a %s order', (status, action, pickupPending) => {
	it(`offers the member: ${action}`, () => {
		expect(memberOrderAction(status)).toBe(action);
	});
	it(`pick-up pending: ${pickupPending}`, () => {
		expect(isPickupPending(status)).toBe(pickupPending);
	});
});
```

**Evaluation:** New. `isPickupPending` was never tested; it decides whether the order page shows pick-up time and place.

##### `the status table covers every order status` **(Refactored)**

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| constant | equal | Unit |  |

Source: [src/lib/__tests__/orderStatus.test.ts:39](src/lib/__tests__/orderStatus.test.ts#L39)

```ts
it('the status table covers every order status', () => {
	expect(STATUS_TABLE.map(([status]) => status)).toEqual([...ORDER_STATUSES]);
});
```

**Evaluation:** New. A status added later can't be silently left out of the table.

#### `src/lib/__tests__/orderNotice.test.ts` (Unit (fakes))

##### `order notice cookie` › `round-trips a %s notice once, then is gone` (2 cases) **(Refactored)**

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `setOrderNotice`, `takeOrderNotice` | the notice, then `null` | Unit (fakes) | `deleted`, `cancelled` |

Source: [src/lib/__tests__/orderNotice.test.ts:17](src/lib/__tests__/orderNotice.test.ts#L17)

```ts
it.each(['deleted', 'cancelled'] as const)('round-trips a %s notice once, then is gone', (kind) => {
	const cookies = fakeCookies();
	setOrderNotice(cookies, kind, '23ABM');
	expect(takeOrderNotice(cookies)).toEqual({ kind, orderCode: '23ABM' });
	expect(takeOrderNotice(cookies)).toBeNull();
});
```

**Evaluation:** Keep. Previously only `cancelled` was tested, although the delete route sets `deleted`.

##### `order notice cookie` › `returns null with no cookie`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `takeOrderNotice` | `null` | Unit (fakes) |  |

Source: [src/lib/__tests__/orderNotice.test.ts:24](src/lib/__tests__/orderNotice.test.ts#L24)

```ts
it('returns null with no cookie', () => {
	expect(takeOrderNotice(fakeCookies())).toBeNull();
});
```

**Evaluation:** Keep.

##### `order notice cookie` › `ignores and clears a malformed value`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `takeOrderNotice` | `null`; the cookie is deleted | Unit (fakes) | a bad code; an unknown kind |

Source: [src/lib/__tests__/orderNotice.test.ts:28](src/lib/__tests__/orderNotice.test.ts#L28)

```ts
it('ignores and clears a malformed value', () => {
	const cookies = fakeCookies({ order_notice: 'cancelled:<script>' });
	expect(takeOrderNotice(cookies)).toBeNull();
	expect(cookies.jar.has('order_notice')).toBe(false);
	expect(takeOrderNotice(fakeCookies({ order_notice: 'archived:23ABM' }))).toBeNull();
});
```

**Evaluation:** Keep. Security: no crafted notices.

#### `src/lib/__tests__/orderItemView.test.ts` (Unit)

##### `toOrderItemView` › `shows the product title, sorted variant values, item image and quantity`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `toOrderItemView` | the full view | Unit |  |

Source: [src/lib/__tests__/orderItemView.test.ts:7](src/lib/__tests__/orderItemView.test.ts#L7)

```ts
it('shows the product title, sorted variant values, item image and quantity', () => {
	expect(
		toOrderItemView({
			requestedQuantity: 2,
			item: {
				name: 'Harness green M (admin label)',
				imageUrl: '/item.jpg',
				product,
				attributeValues: [
					{ value: 'M', attribute: { name: 'Size', sortOrder: 1 } },
					{ value: 'Green', attribute: { name: 'Color', sortOrder: 0 } },
				],
			},
		}),
	).toEqual({
		itemName: 'Edelrid Harness',
		requestedQuantity: 2,
		itemImageUrl: '/item.jpg',
		attributes: [
			{ key: 'Color', value: 'Green' },
			{ key: 'Size', value: 'M' },
		],
		href: '/products/edelrid-harness',
	});
});
```

**Evaluation:** Keep.

##### `toOrderItemView` › `falls back to the product's thumbnail, then no image` **(Refactored)**

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `toOrderItemView` | `'/product.jpg'`; `null` | Unit | an item without an image; a product without a thumbnail |

Source: [src/lib/__tests__/orderItemView.test.ts:33](src/lib/__tests__/orderItemView.test.ts#L33)

```ts
it("falls back to the product's thumbnail, then no image", () => {
	const view = toOrderItemView({ requestedQuantity: 1, item: { name: 'x', imageUrl: null, product, attributeValues: [] } });
	expect(view.itemImageUrl).toBe('/product.jpg');
	const bare = { ...product, thumbnailImageUrl: null };
	expect(toOrderItemView({ requestedQuantity: 1, item: { name: 'x', imageUrl: null, product: bare, attributeValues: [] } }).itemImageUrl).toBeNull();
});
```

**Evaluation:** Keep. The name promised a "then no image" case, but the test only asserted the first fallback; the second is now asserted too.

##### `toOrderItemView` › `falls back to the item name and no link when the item has no product`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `toOrderItemView` | `href: null` | Unit |  |

Source: [src/lib/__tests__/orderItemView.test.ts:40](src/lib/__tests__/orderItemView.test.ts#L40)

```ts
it('falls back to the item name and no link when the item has no product', () => {
	const view = toOrderItemView({ requestedQuantity: 1, item: { name: 'Loose item', imageUrl: null, product: null, attributeValues: [] } });
	expect(view).toMatchObject({ itemName: 'Loose item', itemImageUrl: null, href: null, attributes: [] });
});
```

**Evaluation:** Keep.

#### `src/lib/__tests__/orders.test.ts` (Integration (DB); today pinned to 2025-12-01; one fixture DB per file)

##### `createOrder` › `creates a requested order for the member's cart, coded with the member's role letter` **(Refactored)**

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createOrder` | `{ok:true}`; a valid code ending in `M`; a persisted row with status `requested`, the dates, and 1 line of qty 2 | Integration (DB) | item B × 2 |

Source: [src/lib/__tests__/orders.test.ts:132](src/lib/__tests__/orders.test.ts#L132)

```ts
it("creates a requested order for the member's cart, coded with the member's role letter", async () => {
	const result = await placeOrder([{ itemId: ITEM_B_ID, quantity: 2 }], '2026-02-01', '2026-02-05');

	expect(result.ok).toBe(true);
	if (!result.ok) return;
	// NNAAX format (issue #155), ending in M for a member.
	expect(isOrderCodeFormat(result.orderCode)).toBe(true);
	expect(result.orderCode.at(-1)).toBe('M');
	expect(await findOrderByCode(result.orderCode)).toMatchObject({
		id: result.orderId,
		userId: 'member-1',
		status: 'requested',
		fromDate: '2026-02-01',
		toDate: '2026-02-05',
	});
	expect((await orderItemRows(result.orderId)).map((row) => [row.itemId, row.requestedQuantity])).toEqual([[ITEM_B_ID, 2]]);
});
```

**Evaluation:** Keep. Previously it only matched the code against a regex. Other `createOrder` tests already check the stored lines (the second pass confirmed a wrong stored quantity was caught before too), so the gain is mainly that the happy-path test now checks its own result.

##### `createOrder` › `persists disclaimer acceptance as a timestamp on the order`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createOrder` | a `Date` | Integration (DB) | `disclaimerAccepted:true` |

Source: [src/lib/__tests__/orders.test.ts:150](src/lib/__tests__/orders.test.ts#L150)

```ts
it('persists disclaimer acceptance as a timestamp on the order', async () => {
	const result = await createOrder({
		userId: 'member-1',
		note: null,
		cartEntries: [{ itemId: ITEM_B_ID, quantity: 1 }],
		fromDate: '2026-03-01',
		toDate: '2026-03-02',
		...CONTACT,
		cartId: crypto.randomUUID(),
		disclaimerAccepted: true,
	});
	expect(result.ok).toBe(true);
	if (!result.ok) return;
	const { db } = await import('../../db/client');
	const { orders } = await import('../../db/schema');
	const row = db.select().from(orders).where(eq(orders.id, result.orderId)).get();
	expect(row?.disclaimerAcceptedAt).toBeInstanceOf(Date);
});
```

**Evaluation:** Keep.

##### `createOrder` › `fails with user_not_found (defense-in-depth) instead of throwing when userId has no matching users row`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createOrder` | `user_not_found` | Integration (DB) | an unknown user |

Source: [src/lib/__tests__/orders.test.ts:169](src/lib/__tests__/orders.test.ts#L169)

```ts
it('fails with user_not_found (defense-in-depth) instead of throwing when userId has no matching users row', async () => {
	const result = await createOrder({
		userId: 'no-such-user',
		note: null,
		cartEntries: [{ itemId: ITEM_B_ID, quantity: 1 }],
		fromDate: '2026-02-01',
		toDate: '2026-02-05',
		...CONTACT,
		cartId: crypto.randomUUID(),
	});

	expect(result).toEqual({ ok: false, error: 'user_not_found' });
});
```

**Evaluation:** Keep.

##### `createOrder` › `resolves a set entry into its component items at checkout`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createOrder` | B×2, C×2 | Integration (DB) | set × 2 |

Source: [src/lib/__tests__/orders.test.ts:183](src/lib/__tests__/orders.test.ts#L183)

```ts
it('resolves a set entry into its component items at checkout', async () => {
	const result = await placeOrder([{ setId: SET_X_ID, quantity: 2 }], '2026-02-10', '2026-02-12');

	expect(result.ok).toBe(true);
	if (!result.ok) return;

	const rows = await orderItemRows(result.orderId);
	expect(rows.map((row) => [row.itemId, row.requestedQuantity]).sort()).toEqual([
		[ITEM_B_ID, 2],
		[ITEM_C_ID, 2],
	]);
});
```

**Evaluation:** Keep.

##### `createOrder` › `merges a direct item entry with the same item pulled in via a set into one summed orderItems row`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createOrder` | B 2, C 1 | Integration (DB) |  |

Source: [src/lib/__tests__/orders.test.ts:196](src/lib/__tests__/orders.test.ts#L196)

```ts
it('merges a direct item entry with the same item pulled in via a set into one summed orderItems row', async () => {
	const result = await placeOrder(
		[
			{ itemId: ITEM_B_ID, quantity: 1 },
			{ setId: SET_X_ID, quantity: 1 }, // also resolves to 1× item B
		],
		'2026-02-15',
		'2026-02-16',
	);

	expect(result.ok).toBe(true);
	if (!result.ok) return;

	const rows = await orderItemRows(result.orderId);
	expect(rows).toHaveLength(2); // one row per distinct item, not per cart entry
	expect(rows.find((row) => row.itemId === ITEM_B_ID)?.requestedQuantity).toBe(2);
	expect(rows.find((row) => row.itemId === ITEM_C_ID)?.requestedQuantity).toBe(1);
});
```

**Evaluation:** Keep.

##### `createOrder` › `drops a set entry whole when one of its components is archived, rather than partially resolving it`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createOrder` | only B | Integration (DB) |  |

Source: [src/lib/__tests__/orders.test.ts:215](src/lib/__tests__/orders.test.ts#L215)

```ts
it('drops a set entry whole when one of its components is archived, rather than partially resolving it', async () => {
	const result = await placeOrder(
		[
			{ itemId: ITEM_B_ID, quantity: 1 },
			{ setId: SET_Y_ID, quantity: 1 }, // resolves only to item D, which is archived
		],
		'2026-02-20',
		'2026-02-21',
	);

	expect(result.ok).toBe(true);
	if (!result.ok) return;

	// Only item B (the direct entry) made it in — set Y contributed nothing.
	const rows = await orderItemRows(result.orderId);
	expect(rows.map((row) => row.itemId)).toEqual([ITEM_B_ID]);
});
```

**Evaluation:** Keep.

##### `createOrder` › `rejects with empty_cart when the only entry is a set whose sole component is archived`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createOrder` | `empty_cart` | Integration (DB) |  |

Source: [src/lib/__tests__/orders.test.ts:233](src/lib/__tests__/orders.test.ts#L233)

```ts
it('rejects with empty_cart when the only entry is a set whose sole component is archived', async () => {
	const result = await placeOrder([{ setId: SET_Y_ID, quantity: 1 }], '2026-02-22', '2026-02-23');

	expect(result).toEqual({ ok: false, error: 'empty_cart' });
});
```

**Evaluation:** Keep.

##### `createOrder from an already-ordered cart` › `stores the cart id on the order`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createOrder`, `findOrderCodeForCart` | the id; the code | Integration (DB) |  |

Source: [src/lib/__tests__/orders.test.ts:253](src/lib/__tests__/orders.test.ts#L253)

```ts
it('stores the cart id on the order', async () => {
	const cartId = crypto.randomUUID();
	const result = await placeFromCart('member-1', cartId);
	expect(result.ok).toBe(true);
	if (!result.ok) return;
	expect((await findOrderByCode(result.orderCode))?.cartId).toBe(cartId);
	expect(await findOrderCodeForCart('member-1', cartId)).toBe(result.orderCode);
});
```

**Evaluation:** Keep.

##### `createOrder from an already-ordered cart` › `does not create a second order for the same cart, and points at the first one`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createOrder` | `already_ordered` + code | Integration (DB) |  |

Source: [src/lib/__tests__/orders.test.ts:262](src/lib/__tests__/orders.test.ts#L262)

```ts
it('does not create a second order for the same cart, and points at the first one', async () => {
	const cartId = crypto.randomUUID();
	const first = await placeFromCart('member-1', cartId);
	expect(first.ok).toBe(true);
	if (!first.ok) return;

	const second = await placeFromCart('member-1', cartId);
	expect(second).toEqual({ ok: false, error: 'already_ordered', orderCode: first.orderCode });
	const { db } = await import('../../db/client');
	const schema = await import('../../db/schema');
	expect(db.select().from(schema.orders).where(eq(schema.orders.cartId, cartId)).all()).toHaveLength(1);
});
```

**Evaluation:** Keep.

##### `createOrder from an already-ordered cart` › `doesn't reveal another member's order placed from the same cart id`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createOrder` | `already_ordered`, `orderCode: null` | Integration (DB) |  |

Source: [src/lib/__tests__/orders.test.ts:275](src/lib/__tests__/orders.test.ts#L275)

```ts
it("doesn't reveal another member's order placed from the same cart id", async () => {
	const cartId = crypto.randomUUID();
	const first = await placeFromCart('other-user', cartId);
	expect(first.ok).toBe(true);
	expect(await placeFromCart('member-1', cartId)).toEqual({ ok: false, error: 'already_ordered', orderCode: null });
	expect(await findOrderCodeForCart('member-1', cartId)).toBeNull();
});
```

**Evaluation:** Keep. Security.

##### `createOrder with mixed availability` › `rejects the whole order, creating nothing, when one of several items is unavailable`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createOrder` | `unavailable [A]`; order count unchanged | Integration (DB) | A (booked) + B |

Source: [src/lib/__tests__/orders.test.ts:285](src/lib/__tests__/orders.test.ts#L285)

```ts
it('rejects the whole order, creating nothing, when one of several items is unavailable', async () => {
	const { db } = await import('../../db/client');
	const schema = await import('../../db/schema');
	const before = await db.select().from(schema.orders);

	// Item A is booked 01-05..01-10, item B is free for the same range.
	const result = await placeOrder(
		[
			{ itemId: ITEM_A_ID, quantity: 1 },
			{ itemId: ITEM_B_ID, quantity: 1 },
		],
		'2026-01-06',
		'2026-01-08',
	);

	expect(result).toEqual({ ok: false, error: 'unavailable', unavailableItemIds: [ITEM_A_ID] });
	const after = await db.select().from(schema.orders);
	expect(after.length).toBe(before.length);
});
```

**Evaluation:** Keep. Orders are never split.

##### `deleteOrder` › `deletes a requested order owned by the caller, cascading its orderItems`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `deleteOrder` | `{ok:true}`; the row and its lines are gone | Integration (DB) |  |

Source: [src/lib/__tests__/orders.test.ts:307](src/lib/__tests__/orders.test.ts#L307)

```ts
it('deletes a requested order owned by the caller, cascading its orderItems', async () => {
	const created = await placeOrder([{ itemId: ITEM_B_ID, quantity: 1 }], '2026-05-01', '2026-05-02');
	expect(created.ok).toBe(true);
	if (!created.ok) return;

	const result = await deleteOrder({ orderCode: created.orderCode, userId: 'member-1' });
	expect(result).toEqual({ ok: true });

	expect(await findOrderByCode(created.orderCode)).toBeUndefined();
	expect(await orderItemRows(created.orderId)).toEqual([]);
});
```

**Evaluation:** Keep.

##### `deleteOrder` › `rejects deleting an order owned by someone else, without revealing whether it exists`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `deleteOrder` | `not_found` | Integration (DB) |  |

Source: [src/lib/__tests__/orders.test.ts:319](src/lib/__tests__/orders.test.ts#L319)

```ts
it('rejects deleting an order owned by someone else, without revealing whether it exists', async () => {
	const result = await deleteOrder({ orderCode: 'AAAAAA', userId: 'member-1' });
	expect(result).toEqual({ ok: false, error: 'not_found' });
});
```

**Evaluation:** Keep. Security.

##### `deleteOrder` › `rejects deleting a %s order and keeps it` (5 cases) **(Refactored)**

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `deleteOrder` | `not_deletable` + status | Integration (DB) | scheduled, active, returned, rejected, cancelled |

Source: [src/lib/__tests__/orders.test.ts:325](src/lib/__tests__/orders.test.ts#L325)

```ts
const PAST_REQUESTED: OrderStatus[] = ['scheduled', 'active', 'returned', 'rejected', 'cancelled'];

it.each(PAST_REQUESTED)('rejects deleting a %s order and keeps it', async (status) => {
	const created = await placeOrder([{ itemId: ITEM_B_ID, quantity: 1 }], '2026-05-10', '2026-05-11');
	expect(created.ok).toBe(true);
	if (!created.ok) return;

	await setOrderStatus(created.orderId, status);

	expect(await deleteOrder({ orderCode: created.orderCode, userId: 'member-1' })).toEqual({ ok: false, error: 'not_deletable', status });
	expect(await findOrderByCode(created.orderCode)).toMatchObject({ status });
});
```

**Evaluation:** Keep. Previously 2 tests (scheduled, active); now every status past `requested`.

##### `cancelOrder` › `soft-cancels a scheduled order owned by the caller, keeping the row and its orderItems`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `cancelOrder` | `{ok:true}`; `cancelled`; lines kept | Integration (DB) |  |

Source: [src/lib/__tests__/orders.test.ts:338](src/lib/__tests__/orders.test.ts#L338)

```ts
it('soft-cancels a scheduled order owned by the caller, keeping the row and its orderItems', async () => {
	const created = await placeOrder([{ itemId: ITEM_B_ID, quantity: 1 }], '2026-05-25', '2026-05-26');
	expect(created.ok).toBe(true);
	if (!created.ok) return;
	await markOrderScheduled(created.orderId);

	expect(await cancelOrder({ orderCode: created.orderCode, userId: 'member-1' })).toEqual({ ok: true });

	const after = await findOrderByCode(created.orderCode);
	expect(after?.status).toBe('cancelled');
	expect(after?.cancelledAt).toBeInstanceOf(Date);
	expect(await orderItemRows(created.orderId)).toHaveLength(1);
});
```

**Evaluation:** Keep.

##### `cancelOrder` › `rejects cancelling an order owned by someone else, without revealing whether it exists`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `cancelOrder` | `not_found` | Integration (DB) | another member's order; a missing code |

Source: [src/lib/__tests__/orders.test.ts:352](src/lib/__tests__/orders.test.ts#L352)

```ts
it('rejects cancelling an order owned by someone else, without revealing whether it exists', async () => {
	// A scheduled order — otherwise the status filter alone would reject it
	// and this wouldn't exercise the ownership check.
	const { db } = await import('../../db/client');
	const schema = await import('../../db/schema');
	await db
		.insert(schema.orders)
		.values({ orderCode: 'BBBBB', userId: 'other-user', fromDate: '2026-07-01', toDate: '2026-07-02', status: 'scheduled', acceptedAt: new Date() });

	expect(await cancelOrder({ orderCode: 'BBBBB', userId: 'member-1' })).toEqual({ ok: false, error: 'not_found' });
	const after = await findOrderByCode('BBBBB');
	expect(after?.status).toBe('scheduled');
	expect(after?.cancelledAt).toBeNull();
	expect(await cancelOrder({ orderCode: 'ZZZZZ', userId: 'member-1' })).toEqual({ ok: false, error: 'not_found' });
});
```

**Evaluation:** Keep. Security.

##### `cancelOrder` › `rejects cancelling a requested order — that one is deleted instead`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `cancelOrder` | `not_cancellable` | Integration (DB) |  |

Source: [src/lib/__tests__/orders.test.ts:368](src/lib/__tests__/orders.test.ts#L368)

```ts
it('rejects cancelling a requested order — that one is deleted instead', async () => {
	const created = await placeOrder([{ itemId: ITEM_B_ID, quantity: 1 }], '2026-05-27', '2026-05-28');
	expect(created.ok).toBe(true);
	if (!created.ok) return;

	expect(await cancelOrder({ orderCode: created.orderCode, userId: 'member-1' })).toEqual({
		ok: false,
		error: 'not_cancellable',
		status: 'requested',
	});
	expect((await findOrderByCode(created.orderCode))?.status).toBe('requested');
});
```

**Evaluation:** Keep.

##### `cancelOrder` › `rejects cancelling an active order and leaves it untouched`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `cancelOrder` | `not_cancellable` | Integration (DB) |  |

Source: [src/lib/__tests__/orders.test.ts:381](src/lib/__tests__/orders.test.ts#L381)

```ts
it('rejects cancelling an active order and leaves it untouched', async () => {
	const created = await placeOrder([{ itemId: ITEM_B_ID, quantity: 1 }], '2026-05-29', '2026-05-30');
	expect(created.ok).toBe(true);
	if (!created.ok) return;
	await markOrderActive(created.orderId);

	expect(await cancelOrder({ orderCode: created.orderCode, userId: 'member-1' })).toEqual({
		ok: false,
		error: 'not_cancellable',
		status: 'active',
	});
	const after = await findOrderByCode(created.orderCode);
	expect(after?.status).toBe('active');
	expect(after?.cancelledAt).toBeNull();
});
```

**Evaluation:** Keep.

##### `cancelOrder` › `is not repeatable: a second cancel reports not_cancellable`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `cancelOrder` | `not_cancellable`, status `cancelled` | Integration (DB) |  |

Source: [src/lib/__tests__/orders.test.ts:397](src/lib/__tests__/orders.test.ts#L397)

```ts
it('is not repeatable: a second cancel reports not_cancellable', async () => {
	const created = await placeOrder([{ itemId: ITEM_B_ID, quantity: 1 }], '2026-06-20', '2026-06-21');
	expect(created.ok).toBe(true);
	if (!created.ok) return;
	await markOrderScheduled(created.orderId);

	expect(await cancelOrder({ orderCode: created.orderCode, userId: 'member-1' })).toEqual({ ok: true });
	expect(await cancelOrder({ orderCode: created.orderCode, userId: 'member-1' })).toEqual({
		ok: false,
		error: 'not_cancellable',
		status: 'cancelled',
	});
});
```

**Evaluation:** Keep.

##### `cancelOrder` › `frees the stock: a cancelled order stops holding availability`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `cancelOrder`, `createOrder` | `unavailable`, then `ok` | Integration (DB) | stock 1 |

Source: [src/lib/__tests__/orders.test.ts:411](src/lib/__tests__/orders.test.ts#L411)

```ts
it('frees the stock: a cancelled order stops holding availability', async () => {
	// Item A has 1 unit — a scheduled order fully books it, so a second
	// overlapping order fails until the first is cancelled.
	const first = await placeOrder([{ itemId: ITEM_A_ID, quantity: 1 }], '2026-10-01', '2026-10-05');
	expect(first.ok).toBe(true);
	if (!first.ok) return;
	await markOrderScheduled(first.orderId);

	expect(await placeOrder([{ itemId: ITEM_A_ID, quantity: 1 }], '2026-10-03', '2026-10-04')).toEqual({
		ok: false,
		error: 'unavailable',
		unavailableItemIds: [ITEM_A_ID],
	});

	expect(await cancelOrder({ orderCode: first.orderCode, userId: 'member-1' })).toEqual({ ok: true });

	const second = await placeOrder([{ itemId: ITEM_A_ID, quantity: 1 }], '2026-10-03', '2026-10-04');
	expect(second.ok).toBe(true);
});
```

**Evaluation:** Keep. This is #371's main promise; it also covers the plain `unavailable` case.

##### `rescheduleOrder` › `reschedules a requested order to new, available dates`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `rescheduleOrder` | `{ok:true}` + dates | Integration (DB) |  |

Source: [src/lib/__tests__/orders.test.ts:433](src/lib/__tests__/orders.test.ts#L433)

```ts
it('reschedules a requested order to new, available dates', async () => {
	const created = await placeOrder([{ itemId: ITEM_B_ID, quantity: 1 }], '2026-06-01', '2026-06-02');
	expect(created.ok).toBe(true);
	if (!created.ok) return;

	const result = await rescheduleOrder({ orderCode: created.orderCode, userId: 'member-1', fromDate: '2026-06-10', toDate: '2026-06-11' });
	expect(result).toEqual({ ok: true, fromDate: '2026-06-10', toDate: '2026-06-11' });

	const updated = await findOrderByCode(created.orderCode);
	expect(updated?.fromDate).toBe('2026-06-10');
	expect(updated?.toDate).toBe('2026-06-11');
});
```

**Evaluation:** Keep.

##### `rescheduleOrder` › `excludes the order's own current reservation from the availability check`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `rescheduleOrder` | ok | Integration (DB) | an overlap with itself |

Source: [src/lib/__tests__/orders.test.ts:446](src/lib/__tests__/orders.test.ts#L446)

```ts
it('excludes the order\'s own current reservation from the availability check', async () => {
	// Item A has only 1 unit of stock — rescheduling this order to overlap
	// its OWN existing 2026-08-01..2026-08-03 booking must not count that
	// booking against itself (getReservationAvailability's excludeOrderId).
	const created = await placeOrder([{ itemId: ITEM_A_ID, quantity: 1 }], '2026-08-01', '2026-08-03');
	expect(created.ok).toBe(true);
	if (!created.ok) return;

	const result = await rescheduleOrder({ orderCode: created.orderCode, userId: 'member-1', fromDate: '2026-08-02', toDate: '2026-08-04' });
	expect(result).toEqual({ ok: true, fromDate: '2026-08-02', toDate: '2026-08-04' });
});
```

**Evaluation:** Keep.

##### `rescheduleOrder` › `rejects rescheduling into a range another order already holds the item for`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `rescheduleOrder` | `unavailable` | Integration (DB) |  |

Source: [src/lib/__tests__/orders.test.ts:458](src/lib/__tests__/orders.test.ts#L458)

```ts
it('rejects rescheduling into a range another order already holds the item for', async () => {
	// Both bookings are for item A (1 unit of stock) on non-overlapping
	// ranges, so both succeed — then reschedule the second to overlap the
	// first, which only its own exclusion doesn't cover.
	const first = await placeOrder([{ itemId: ITEM_A_ID, quantity: 1 }], '2026-09-01', '2026-09-05');
	const second = await placeOrder([{ itemId: ITEM_A_ID, quantity: 1 }], '2026-09-10', '2026-09-15');
	expect(first.ok).toBe(true);
	expect(second.ok).toBe(true);
	if (!first.ok || !second.ok) return;

	const result = await rescheduleOrder({ orderCode: second.orderCode, userId: 'member-1', fromDate: '2026-09-02', toDate: '2026-09-03' });
	expect(result).toEqual({ ok: false, error: 'unavailable', unavailableItemIds: [ITEM_A_ID] });
});
```

**Evaluation:** Keep.

##### `rescheduleOrder` › `rejects a reschedule range longer than the max rental duration`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `rescheduleOrder` | `invalid_dates` | Integration (DB) | 21 days |

Source: [src/lib/__tests__/orders.test.ts:472](src/lib/__tests__/orders.test.ts#L472)

```ts
it('rejects a reschedule range longer than the max rental duration', async () => {
	const created = await placeOrder([{ itemId: ITEM_B_ID, quantity: 1 }], '2026-10-01', '2026-10-02');
	expect(created.ok).toBe(true);
	if (!created.ok) return;

	const result = await rescheduleOrder({ orderCode: created.orderCode, userId: 'member-1', fromDate: '2026-10-05', toDate: '2026-10-25' });
	expect(result).toEqual({ ok: false, error: 'invalid_dates' });
});
```

**Evaluation:** Keep.

##### `rescheduleOrder` › `rejects rescheduling a %s order and keeps its dates` (5 cases) **(Refactored)**

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `rescheduleOrder` | `not_modifiable` + status; dates unchanged | Integration (DB) | every status past `requested` |

Source: [src/lib/__tests__/orders.test.ts:482](src/lib/__tests__/orders.test.ts#L482)

```ts
const PAST_REQUESTED: OrderStatus[] = ['scheduled', 'active', 'returned', 'rejected', 'cancelled'];

it.each(PAST_REQUESTED)('rejects rescheduling a %s order and keeps its dates', async (status) => {
	const created = await placeOrder([{ itemId: ITEM_B_ID, quantity: 1 }], '2026-11-15', '2026-11-16');
	expect(created.ok).toBe(true);
	if (!created.ok) return;

	await setOrderStatus(created.orderId, status);

	const result = await rescheduleOrder({ orderCode: created.orderCode, userId: 'member-1', fromDate: '2026-11-20', toDate: '2026-11-21' });
	expect(result).toEqual({ ok: false, error: 'not_modifiable', status });
	expect(await findOrderByCode(created.orderCode)).toMatchObject({ fromDate: '2026-11-15', toDate: '2026-11-16' });
});
```

**Evaluation:** Keep. Previously 2 tests (active, scheduled), and only one of them checked that the dates were left alone.

##### `rescheduleOrder` › `rejects rescheduling an order owned by someone else, without revealing whether it exists`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `rescheduleOrder` | `not_found` | Integration (DB) |  |

Source: [src/lib/__tests__/orders.test.ts:494](src/lib/__tests__/orders.test.ts#L494)

```ts
it('rejects rescheduling an order owned by someone else, without revealing whether it exists', async () => {
	const result = await rescheduleOrder({ orderCode: 'AAAAAA', userId: 'member-1', fromDate: '2026-12-01', toDate: '2026-12-02' });
	expect(result).toEqual({ ok: false, error: 'not_found' });
});
```

**Evaluation:** Keep. Security.

##### `getMemberOrder` › `returns the member's own order with its items`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getMemberOrder` | an order with items | Integration (DB) |  |

Source: [src/lib/__tests__/orders.test.ts:501](src/lib/__tests__/orders.test.ts#L501)

```ts
it("returns the member's own order with its items", async () => {
	const result = await placeOrder([{ itemId: ITEM_B_ID, quantity: 2 }], '2026-09-01', '2026-09-02');
	if (!result.ok) throw new Error('expected order to be created');

	const order = await getMemberOrder(result.orderCode, 'member-1');
	expect(order?.orderCode).toBe(result.orderCode);
	expect(order?.orderItems.map((oi) => [oi.item.name, oi.requestedQuantity])).toEqual([['Item B', 2]]);
});
```

**Evaluation:** Keep.

##### `getMemberOrder` › `returns undefined for another member's order, same as a nonexistent one`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getMemberOrder` | `undefined` | Integration (DB) | another member's order, a missing code, `''` |

Source: [src/lib/__tests__/orders.test.ts:510](src/lib/__tests__/orders.test.ts#L510)

```ts
it("returns undefined for another member's order, same as a nonexistent one", async () => {
	expect(await getMemberOrder('AAAAAA', 'member-1')).toBeUndefined();
	expect(await getMemberOrder('NOPE1', 'member-1')).toBeUndefined();
	expect(await getMemberOrder('', 'member-1')).toBeUndefined();
});
```

**Evaluation:** Keep. Security.

##### `getMemberOrderRows` › `lists only the member's own orders, without a customer name`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getMemberOrderRows` | rows; no `customerName` | Integration (DB) |  |

Source: [src/lib/__tests__/orders.test.ts:518](src/lib/__tests__/orders.test.ts#L518)

```ts
it("lists only the member's own orders, without a customer name", async () => {
	const result = await createOrder({
		userId: 'member-1',
		note: null,
		cartEntries: [{ itemId: ITEM_B_ID, quantity: 1 }],
		fromDate: '2026-12-10',
		toDate: '2026-12-11',
		...CONTACT,
		cartId: crypto.randomUUID(),
		contactName: 'Checkout Name',
	});
	if (!result.ok) throw new Error('expected order to be created');

	const rows = await getMemberOrderRows('member-1');
	const row = rows.find((r) => r.orderCode === result.orderCode);
	expect(row).toMatchObject({ items: [{ itemName: 'Item B', requestedQuantity: 1 }] });
	expect(row).not.toHaveProperty('customerName');
	expect(rows.map((r) => r.orderCode)).not.toContain('AAAAAA');
});
```

**Evaluation:** Keep. Privacy.

##### `getMemberOrderRows` › `returns an empty list for a member with no orders`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getMemberOrderRows` | `[]` | Integration (DB) |  |

Source: [src/lib/__tests__/orders.test.ts:538](src/lib/__tests__/orders.test.ts#L538)

```ts
it('returns an empty list for a member with no orders', async () => {
	expect(await getMemberOrderRows('')).toEqual([]);
});
```

**Evaluation:** Keep.

#### `src/lib/__tests__/moderatorOrders.test.ts` (Integration (DB); clock pinned to 2026-05-01)

##### `getOrderDetail — availability flags` › `flags an archived item as archived`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getOrderDetail` | `archived:true` | Integration (DB) |  |

Source: [src/lib/__tests__/moderatorOrders.test.ts:118](src/lib/__tests__/moderatorOrders.test.ts#L118)

```ts
it('flags an archived item as archived', async () => {
	const { orderId } = await seedOrder({ itemId: ITEM_ARCHIVED_ID });
	const detail = await getOrderDetail(orderId);
	expect(detail?.items[0].archived).toBe(true);
	expect(detail?.items[0].doubleBooked).toBe(false);
});
```

**Evaluation:** Keep.

##### `getOrderDetail — availability flags` › `flags an item whose assigned product is not published as archived`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getOrderDetail` | `archived:true` | Integration (DB) |  |

Source: [src/lib/__tests__/moderatorOrders.test.ts:125](src/lib/__tests__/moderatorOrders.test.ts#L125)

```ts
it('flags an item whose assigned product is not published as archived', async () => {
	const { orderId } = await seedOrder({ itemId: ITEM_HIDDEN_PRODUCT_ID });
	const detail = await getOrderDetail(orderId);
	expect(detail?.items[0].archived).toBe(true);
});
```

**Evaluation:** Keep.

##### `getOrderDetail — availability flags` › `flags an item fully booked by another order over the same range as doubleBooked`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getOrderDetail` | `doubleBooked:true` | Integration (DB) |  |

Source: [src/lib/__tests__/moderatorOrders.test.ts:131](src/lib/__tests__/moderatorOrders.test.ts#L131)

```ts
it('flags an item fully booked by another order over the same range as doubleBooked', async () => {
	const { orderId } = await seedOrder({ itemId: ITEM_DOUBLE_BOOK_ID, fromDate: '2026-03-02', toDate: '2026-03-04' });
	const detail = await getOrderDetail(orderId);
	expect(detail?.items[0].doubleBooked).toBe(true);
	expect(detail?.items[0].archived).toBe(false);
});
```

**Evaluation:** Keep.

##### `getOrderDetail — availability flags` › `counts a partially handed-out line by its retrieved quantity, not its requested one`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getOrderDetail` | `doubleBooked:false` | Integration (DB) |  |

Source: [src/lib/__tests__/moderatorOrders.test.ts:138](src/lib/__tests__/moderatorOrders.test.ts#L138)

```ts
it('counts a partially handed-out line by its retrieved quantity, not its requested one', async () => {
	// Stock 3: this active order requested 3 but only 1 was handed out, and
	// another order holds 2 on the same days — 1 + 2 fits, so not overbooked.
	const range = { fromDate: '2026-07-01', toDate: '2026-07-05' };
	const { orderId } = await seedOrder({ itemId: ITEM_PARTIAL_ID, requestedQuantity: 3, retrievedQuantity: 1, status: 'active', acceptedAt: new Date(), ...range });
	await seedOrder({ itemId: ITEM_PARTIAL_ID, requestedQuantity: 2, status: 'scheduled', acceptedAt: new Date(), ...range });
	const detail = await getOrderDetail(orderId);
	expect(detail?.items[0].doubleBooked).toBe(false);
});
```

**Evaluation:** Keep.

##### `getOrderDetail — availability flags` › `flags neither for an available, published, non-competing item` **(Refactored)**

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getOrderDetail` | both `false` | Integration (DB) | its own range, 2026-10-01..03 |

Source: [src/lib/__tests__/moderatorOrders.test.ts:148](src/lib/__tests__/moderatorOrders.test.ts#L148)

```ts
it('flags neither for an available, published, non-competing item', async () => {
	// Own dates: the other tests book this item on seedOrder's default
	// range, so sharing it would make the result depend on test order.
	const { orderId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID, fromDate: '2026-10-01', toDate: '2026-10-03' });
	const detail = await getOrderDetail(orderId);
	expect(detail?.items[0].archived).toBe(false);
	expect(detail?.items[0].doubleBooked).toBe(false);
});
```

**Evaluation:** Keep. Second pass: it shared `seedOrder`'s default dates with other tests that book the same item, so in 14 of 20 random orders that item really was double-booked and the test failed. It now uses dates no other test books.

##### `getOrderIdByCode` › `returns the order id for an existing code`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getOrderIdByCode` | the id | Integration (DB) |  |

Source: [src/lib/__tests__/moderatorOrders.test.ts:159](src/lib/__tests__/moderatorOrders.test.ts#L159)

```ts
it('returns the order id for an existing code', async () => {
	const { orderId, orderCode } = await seedOrder({ itemId: ITEM_AVAILABLE_ID });
	expect(await getOrderIdByCode(orderCode)).toBe(orderId);
});
```

**Evaluation:** Keep.

##### `getOrderIdByCode` › `returns null for a code that does not exist`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getOrderIdByCode` | `null` | Integration (DB) |  |

Source: [src/lib/__tests__/moderatorOrders.test.ts:164](src/lib/__tests__/moderatorOrders.test.ts#L164)

```ts
it('returns null for a code that does not exist', async () => {
	expect(await getOrderIdByCode('NOSUCH')).toBeNull();
});
```

**Evaluation:** Keep.

##### `acceptOrder` › `accepts a pending order, setting acceptedAt and status to scheduled`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `acceptOrder` | `{ok:true}` | Integration (DB) |  |

Source: [src/lib/__tests__/moderatorOrders.test.ts:170](src/lib/__tests__/moderatorOrders.test.ts#L170)

```ts
it('accepts a pending order, setting acceptedAt and status to scheduled', async () => {
	const { orderId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID });
	const result = await acceptOrder(orderId);
	expect(result).toEqual({ ok: true });
	const detail = await getOrderDetail(orderId);
	expect(detail?.acceptedAt).toBeInstanceOf(Date);
	expect(detail?.status).toBe('scheduled');
});
```

**Evaluation:** Keep.

##### `acceptOrder` › `fails with not_pending_review for an order that is already accepted`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `acceptOrder` | error | Integration (DB) |  |

Source: [src/lib/__tests__/moderatorOrders.test.ts:179](src/lib/__tests__/moderatorOrders.test.ts#L179)

```ts
it('fails with not_pending_review for an order that is already accepted', async () => {
	const { orderId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID, status: 'scheduled', acceptedAt: new Date() });
	expect(await acceptOrder(orderId)).toEqual({ ok: false, error: 'not_pending_review' });
});
```

**Evaluation:** Keep.

##### `acceptOrder` › `fails with not_pending_review for an order that is already rejected`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `acceptOrder` | error | Integration (DB) |  |

Source: [src/lib/__tests__/moderatorOrders.test.ts:184](src/lib/__tests__/moderatorOrders.test.ts#L184)

```ts
it('fails with not_pending_review for an order that is already rejected', async () => {
	const { orderId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID, status: 'rejected', rejectedAt: new Date() });
	expect(await acceptOrder(orderId)).toEqual({ ok: false, error: 'not_pending_review' });
});
```

**Evaluation:** Keep.

##### `rejectOrder` › `fails with blank_reason for an empty reason`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `rejectOrder` | `blank_reason` | Integration (DB) | `'   '` |

Source: [src/lib/__tests__/moderatorOrders.test.ts:191](src/lib/__tests__/moderatorOrders.test.ts#L191)

```ts
it('fails with blank_reason for an empty reason', async () => {
	const { orderId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID });
	expect(await rejectOrder(orderId, '   ')).toEqual({ ok: false, error: 'blank_reason' });
});
```

**Evaluation:** Keep.

##### `rejectOrder` › `rejects a pending order with a reason`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `rejectOrder` | `{ok:true}`; status and reason stored | Integration (DB) |  |

Source: [src/lib/__tests__/moderatorOrders.test.ts:196](src/lib/__tests__/moderatorOrders.test.ts#L196)

```ts
it('rejects a pending order with a reason', async () => {
	const { orderId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID });
	expect(await rejectOrder(orderId, 'Out of season')).toEqual({ ok: true });
	const detail = await getOrderDetail(orderId);
	expect(detail?.status).toBe('rejected');
	expect(detail?.rejectedReason).toBe('Out of season');
});
```

**Evaluation:** Keep.

##### `rejectOrder` › `fails with not_pending_review when already reviewed`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `rejectOrder` | error | Integration (DB) |  |

Source: [src/lib/__tests__/moderatorOrders.test.ts:204](src/lib/__tests__/moderatorOrders.test.ts#L204)

```ts
it('fails with not_pending_review when already reviewed', async () => {
	const { orderId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID, status: 'scheduled', acceptedAt: new Date() });
	expect(await rejectOrder(orderId, 'too late')).toEqual({ ok: false, error: 'not_pending_review' });
});
```

**Evaluation:** Keep.

##### `confirmRetrieval` › `activates the order once every line matches its target`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `confirmRetrieval` | `active`; retrieved 3 | Integration (DB) |  |

Source: [src/lib/__tests__/moderatorOrders.test.ts:211](src/lib/__tests__/moderatorOrders.test.ts#L211)

```ts
it('activates the order once every line matches its target', async () => {
	const { orderId, orderItemId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID, requestedQuantity: 3, status: 'scheduled', acceptedAt: new Date() });
	const result = await confirmRetrieval(orderId, 'moderator-1', [{ orderItemId, quantity: 3 }]);
	expect(result).toEqual({ ok: true });
	const detail = await getOrderDetail(orderId);
	expect(detail?.status).toBe('active');
	expect(detail?.items[0].retrievedQuantity).toBe(3);
});
```

**Evaluation:** Keep.

##### `confirmRetrieval` › `supports a reduced quantity for a flagged/adjusted line (per-item hand-out)` **(Refactored)**

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `confirmRetrieval` | `{ok:true}`; `active`; retrieved 0 | Integration (DB) | qty 0 |

Source: [src/lib/__tests__/moderatorOrders.test.ts:220](src/lib/__tests__/moderatorOrders.test.ts#L220)

```ts
it('supports a reduced quantity for a flagged/adjusted line (per-item hand-out)', async () => {
	const { orderId, orderItemId } = await seedOrder({ itemId: ITEM_ARCHIVED_ID, requestedQuantity: 2, status: 'scheduled', acceptedAt: new Date() });
	const result = await confirmRetrieval(orderId, 'moderator-1', [{ orderItemId, quantity: 0 }]);
	expect(result).toEqual({ ok: true });
	const detail = await getOrderDetail(orderId);
	expect(detail?.status).toBe('active');
	expect(detail?.items[0].retrievedQuantity).toBe(0);
});
```

**Evaluation:** Keep. Previously it only asserted `{ok:true}`, so a hand-out that wasn't recorded would still have passed.

##### `confirmRetrieval` › `fails with not_acceptable when the order has not been accepted yet`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `confirmRetrieval` | error | Integration (DB) |  |

Source: [src/lib/__tests__/moderatorOrders.test.ts:229](src/lib/__tests__/moderatorOrders.test.ts#L229)

```ts
it('fails with not_acceptable when the order has not been accepted yet', async () => {
	const { orderId, orderItemId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID });
	expect(await confirmRetrieval(orderId, 'moderator-1', [{ orderItemId, quantity: 1 }])).toEqual({ ok: false, error: 'not_acceptable' });
});
```

**Evaluation:** Keep.

##### `confirmRetrieval` › `fails with quantity_exceeds_requested (defense-in-depth) when a submitted quantity exceeds requestedQuantity`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `confirmRetrieval` | error | Integration (DB) | 2 > 1 |

Source: [src/lib/__tests__/moderatorOrders.test.ts:234](src/lib/__tests__/moderatorOrders.test.ts#L234)

```ts
it('fails with quantity_exceeds_requested (defense-in-depth) when a submitted quantity exceeds requestedQuantity', async () => {
	const { orderId, orderItemId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID, requestedQuantity: 1, status: 'scheduled', acceptedAt: new Date() });
	expect(await confirmRetrieval(orderId, 'moderator-1', [{ orderItemId, quantity: 2 }])).toEqual({
		ok: false,
		error: 'quantity_exceeds_requested',
	});
});
```

**Evaluation:** Keep.

##### `confirmRetrieval` › `fails with moderator_not_found (defense-in-depth) instead of throwing when moderatorUserId has no matching users row`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `confirmRetrieval` | error | Integration (DB) |  |

Source: [src/lib/__tests__/moderatorOrders.test.ts:242](src/lib/__tests__/moderatorOrders.test.ts#L242)

```ts
it('fails with moderator_not_found (defense-in-depth) instead of throwing when moderatorUserId has no matching users row', async () => {
	const { orderId, orderItemId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID, requestedQuantity: 1, status: 'scheduled', acceptedAt: new Date() });
	expect(await confirmRetrieval(orderId, 'no-such-user', [{ orderItemId, quantity: 1 }])).toEqual({
		ok: false,
		error: 'moderator_not_found',
	});
});
```

**Evaluation:** Keep.

##### `markReturned` › `marks an active order as returned`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `markReturned` | `{ok:true}`; `returnedByUserId` set | Integration (DB) |  |

Source: [src/lib/__tests__/moderatorOrders.test.ts:252](src/lib/__tests__/moderatorOrders.test.ts#L252)

```ts
it('marks an active order as returned', async () => {
	const { orderId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID, status: 'active', acceptedAt: new Date() });
	expect(await markReturned(orderId, 'moderator-1')).toEqual({ ok: true });
	const detail = await getOrderDetail(orderId);
	expect(detail?.status).toBe('returned');
	expect(detail?.returnedByUserId).toBe('moderator-1');
});
```

**Evaluation:** Keep.

##### `markReturned` › `fails with not_active for a requested order`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `markReturned` | error | Integration (DB) |  |

Source: [src/lib/__tests__/moderatorOrders.test.ts:260](src/lib/__tests__/moderatorOrders.test.ts#L260)

```ts
it('fails with not_active for a requested order', async () => {
	const { orderId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID });
	expect(await markReturned(orderId, 'moderator-1')).toEqual({ ok: false, error: 'not_active' });
});
```

**Evaluation:** Keep.

##### `markReturned` › `fails with moderator_not_found (defense-in-depth) instead of throwing when moderatorUserId has no matching users row`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `markReturned` | error | Integration (DB) |  |

Source: [src/lib/__tests__/moderatorOrders.test.ts:265](src/lib/__tests__/moderatorOrders.test.ts#L265)

```ts
it('fails with moderator_not_found (defense-in-depth) instead of throwing when moderatorUserId has no matching users row', async () => {
	const { orderId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID, status: 'active', acceptedAt: new Date() });
	expect(await markReturned(orderId, 'no-such-user')).toEqual({ ok: false, error: 'moderator_not_found' });
});
```

**Evaluation:** Keep.

##### `getFollowingRentalWorries` › `warns when a later order needs this order's item back on time`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getFollowingRentalWorries` | 1 warning | Integration (DB) |  |

Source: [src/lib/__tests__/moderatorOrders.test.ts:272](src/lib/__tests__/moderatorOrders.test.ts#L272)

```ts
it('warns when a later order needs this order\'s item back on time', async () => {
	const { orderId } = await seedOrder({ itemId: ITEM_FOLLOWING_ID, fromDate: '2026-05-01', toDate: '2026-05-05' });

	const { db } = await import('../../db/client');
	const schema = await import('../../db/schema');
	const [followingOrder] = await db
		.insert(schema.orders)
		.values({ orderCode: 'FOLLOW1', userId: 'member-1', fromDate: '2026-05-05', toDate: '2026-05-10' })
		.returning();
	await db.insert(schema.orderItems).values({ orderId: followingOrder.id, itemId: ITEM_FOLLOWING_ID, requestedQuantity: 1 });

	const warnings = await getFollowingRentalWorries(orderId);
	expect(warnings).toEqual([
		expect.objectContaining({ itemId: ITEM_FOLLOWING_ID, followingOrderCode: 'FOLLOW1', followingFromDate: '2026-05-05' }),
	]);
});
```

**Evaluation:** Keep.

##### `getFollowingRentalWorries` › `counts a later partially handed-out order by its retrieved quantity`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getFollowingRentalWorries` | `[]` | Integration (DB) |  |

Source: [src/lib/__tests__/moderatorOrders.test.ts:289](src/lib/__tests__/moderatorOrders.test.ts#L289)

```ts
it('counts a later partially handed-out order by its retrieved quantity', async () => {
	// Stock 3: this order holds 2 through 2026-08-05; the following active
	// order requested 3 but only 1 was handed out — 2 + 1 fits, no warning.
	// Own item so the (overdue) active order from the getOrderDetail case
	// above can't spill into these dates.
	const { orderId } = await seedOrder({ itemId: ITEM_PARTIAL_FOLLOWING_ID, requestedQuantity: 2, fromDate: '2026-08-01', toDate: '2026-08-05' });
	await seedOrder({ itemId: ITEM_PARTIAL_FOLLOWING_ID, requestedQuantity: 3, retrievedQuantity: 1, status: 'active', acceptedAt: new Date(), fromDate: '2026-08-05', toDate: '2026-08-10' });
	expect(await getFollowingRentalWorries(orderId)).toEqual([]);
});
```

**Evaluation:** Keep.

##### `getFollowingRentalWorries` › `returns no warnings when no later order is affected`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getFollowingRentalWorries` | `[]` | Integration (DB) |  |

Source: [src/lib/__tests__/moderatorOrders.test.ts:299](src/lib/__tests__/moderatorOrders.test.ts#L299)

```ts
it('returns no warnings when no later order is affected', async () => {
	const { orderId } = await seedOrder({ itemId: ITEM_AVAILABLE_ID, fromDate: '2026-06-01', toDate: '2026-06-05' });
	expect(await getFollowingRentalWorries(orderId)).toEqual([]);
});
```

**Evaluation:** Keep.

##### `getAllOrderRows` › `lists every member's orders, filtered by status when given`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getAllOrderRows` | filtered rows | Integration (DB) |  |

Source: [src/lib/__tests__/moderatorOrders.test.ts:306](src/lib/__tests__/moderatorOrders.test.ts#L306)

```ts
it("lists every member's orders, filtered by status when given", async () => {
	const { orderCode } = await seedOrder({ itemId: ITEM_AVAILABLE_ID, status: 'rejected', rejectedAt: new Date() });

	expect((await getAllOrderRows()).map((r) => r.orderCode)).toContain(orderCode);

	const rejected = await getAllOrderRows('rejected');
	expect(rejected.every((r) => r.status === 'rejected')).toBe(true);
	expect(rejected.find((r) => r.orderCode === orderCode)).toMatchObject({
		customerName: 'Member',
		items: [{ requestedQuantity: 1 }],
	});

	expect((await getAllOrderRows('returned')).map((r) => r.orderCode)).not.toContain(orderCode);
});
```

**Evaluation:** Keep.

#### `src/pages/api/moderator/__tests__/retrieve.test.ts` (Route, with `getOrderIdByCode` mocked)

##### `POST /api/moderator/retrieve` › `returns 403 for a member (requireModerator gate)`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `POST` | 403; no lookup | Route | a member |

Source: [src/pages/api/moderator/__tests__/retrieve.test.ts:26](src/pages/api/moderator/__tests__/retrieve.test.ts#L26)

```ts
it('returns 403 for a member (requireModerator gate)', async () => {
	const response = await POST(makeContext({ code: 'AB12CD', user: { role: 'member' } }));
	expect(response.status).toBe(403);
	expect(getOrderIdByCode).not.toHaveBeenCalled();
});
```

**Evaluation:** Keep.

##### `POST /api/moderator/retrieve` › `redirects back to the form with error=not_found when the code matches no order`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `POST` | 303 to `?error=not_found` | Route |  |

Source: [src/pages/api/moderator/__tests__/retrieve.test.ts:32](src/pages/api/moderator/__tests__/retrieve.test.ts#L32)

```ts
it('redirects back to the form with error=not_found when the code matches no order', async () => {
	getOrderIdByCode.mockResolvedValueOnce(null);
	const response = await POST(makeContext({ code: 'NOSUCH' }));
	expect(response.status).toBe(303);
	expect(response.headers.get('Location')).toBe('/moderator/retrieve?error=not_found');
});
```

**Evaluation:** Keep.

##### `POST /api/moderator/retrieve` › `redirects to the order hub on a successful lookup`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `POST` | 303 to `/moderator/retrieve/42`; code upper-cased | Route | `'ab12cd'` |

Source: [src/pages/api/moderator/__tests__/retrieve.test.ts:39](src/pages/api/moderator/__tests__/retrieve.test.ts#L39)

```ts
it('redirects to the order hub on a successful lookup', async () => {
	getOrderIdByCode.mockResolvedValueOnce(42);
	const response = await POST(makeContext({ code: 'ab12cd' }));
	expect(response.status).toBe(303);
	expect(response.headers.get('Location')).toBe('/moderator/retrieve/42');
	expect(getOrderIdByCode).toHaveBeenCalledWith('AB12CD');
});
```

**Evaluation:** Keep.

##### `POST /api/moderator/retrieve` › `strips a leading "#" and any whitespace before the lookup`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `POST` | `'23ABM'` | Route | `' #23 abm '` |

Source: [src/pages/api/moderator/__tests__/retrieve.test.ts:47](src/pages/api/moderator/__tests__/retrieve.test.ts#L47)

```ts
it('strips a leading "#" and any whitespace before the lookup', async () => {
	getOrderIdByCode.mockResolvedValueOnce(42);
	await POST(makeContext({ code: ' #23 abm ' }));
	expect(getOrderIdByCode).toHaveBeenCalledWith('23ABM');
});
```

**Evaluation:** Keep. Members often read the code out with the `#` in front.

### Removed

| Test | Reason |
|---|---|
| `orderCode.test.ts` › `always ends a member order with M` / `…admin's… A` / `…board member's… B` / `…moderator's… I` | Merged into the role table (Refactored). Each role still has its own test case. |
| `orderCode.test.ts` › `matches the NNAAX format` | One sample checked against a looser regex than the real one. Superseded by the per-role `isOrderCodeFormat` check over 50 samples. |
| `orderCode.test.ts` › `never draws … from the ambiguous 0/O or 1/I pairs` | Merged into the role table, which now checks this for every role rather than members only. |
| `orderCode.test.ts` › `isOrderCodeFormat` › `accepts every generated code` | Merged into the role table. |
| `orderStatus.test.ts` › `memberOrderAction` › `deletes…` / `cancels…` / `offers nothing from hand-out on` | Merged into the per-status table (Refactored). |
| `orders.test.ts` › `rejects with "unavailable" instead of creating an order when an item is already fully booked` | A strict subset of `rejects the whole order, creating nothing, when one of several items is unavailable` (same booked item and dates, plus a second item, plus a check that no order was created). `frees the stock` also covers this error. |
| `orders.test.ts` › `rejects deleting a scheduled…` / `rejects deleting an order that has moved past "requested"`; `rejects rescheduling an order that has moved past "requested"` / `…accepted (scheduled)` | Replaced by the per-status `it.each` tables (Refactored). |

---

## 7. Messages (hub board and unit notes)

### Functions

| Function | File | Return type | Bounds |
|---|---|---|---|
| `createMessage(content, name, id, unitId?)` | `src/lib/messages.ts` | `Promise<boolean>` | `false` when the trimmed content is blank; rejects for an unknown `unitId` |
| `listMessages()` | `src/lib/messages.ts` | `Promise<MessageRow[]>` | hub posts only (`unitId` null), pinned first, then newest first |
| `deleteMessage / pinMessage / unpinMessage(id)` | `src/lib/messages.ts` | `Promise<void>` | |
| `getMessageById(id)` | `src/lib/messages.ts` | `Promise<MessageRow \| undefined>` | |
| `shortAuthorName(name)` | `src/lib/messages.ts` | `string` | `'First L.'`, the single name, or `''` |
| `canDeleteMessage(msg, user, isAdmin)` | `src/lib/messages.ts` | `boolean` | |

### Current tests

#### `src/lib/__tests__/messages.test.ts`

##### `messages` › `creating then listing round-trips, newest first`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createMessage`, `listMessages` | ordered rows | Integration (DB) |  |

Source: [src/lib/__tests__/messages.test.ts:28](src/lib/__tests__/messages.test.ts#L28)

```ts
it('creating then listing round-trips, newest first', async () => {
	await createMessage('First post', 'Admin One', 'user-1');
	await createMessage('Second post', 'Admin Two', 'user-2');
	const rows = await listMessages();
	expect(rows.map((r) => r.content)).toEqual(['Second post', 'First post']);
	expect(rows[0].authorName).toBe('Admin Two');
	expect(rows[0].authorId).toBe('user-2');
});
```

**Evaluation:** Keep.

##### `messages` › `trims content, and reports a blank message as not written`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `createMessage` | `true`, `false` | Integration (DB) | padded text; spaces only |

Source: [src/lib/__tests__/messages.test.ts:37](src/lib/__tests__/messages.test.ts#L37)

```ts
it('trims content, and reports a blank message as not written', async () => {
	expect(await createMessage('  padded  ', 'Admin', 'user-1')).toBe(true);
	expect(await createMessage('   ', 'Admin', 'user-1')).toBe(false);
	const rows = await listMessages();
	expect(rows.map((r) => r.content)).toEqual(['padded']);
});
```

**Evaluation:** Keep.

##### `messages` › `deleting removes the message`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `deleteMessage` | `[]` | Integration (DB) |  |

Source: [src/lib/__tests__/messages.test.ts:44](src/lib/__tests__/messages.test.ts#L44)

```ts
it('deleting removes the message', async () => {
	await createMessage('Gone soon', 'Admin', 'user-1');
	const [message] = await listMessages();
	await deleteMessage(message.id);
	expect(await listMessages()).toEqual([]);
});
```

**Evaluation:** Keep. The `beforeEach` cleanup also relies on deleting, but an explicit test is clearer.

##### `messages` › `pinned messages sort before unpinned ones regardless of post order`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `pinMessage` | the pinned one first | Integration (DB) |  |

Source: [src/lib/__tests__/messages.test.ts:51](src/lib/__tests__/messages.test.ts#L51)

```ts
it('pinned messages sort before unpinned ones regardless of post order', async () => {
	await createMessage('Older, unpinned', 'Admin', 'user-1');
	await createMessage('Newer, will be pinned', 'Admin', 'user-1');
	const [newer] = await listMessages();
	await pinMessage(newer.id);
	const rows = await listMessages();
	expect(rows.map((r) => r.content)).toEqual(['Newer, will be pinned', 'Older, unpinned']);
	expect(rows[0].pinnedAt).not.toBeNull();
});
```

**Evaluation:** Keep.

##### `messages` › `unpinning drops a message back into newest-first order`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `unpinMessage` |  | Integration (DB) |  |

Source: [src/lib/__tests__/messages.test.ts:61](src/lib/__tests__/messages.test.ts#L61)

```ts
it('unpinning drops a message back into newest-first order', async () => {
	await createMessage('Older', 'Admin', 'user-1');
	await createMessage('Newer', 'Admin', 'user-1');
	const [, older] = await listMessages();
	await pinMessage(older.id);
	await unpinMessage(older.id);
	const rows = await listMessages();
	expect(rows.map((r) => r.content)).toEqual(['Newer', 'Older']);
	expect(rows.every((r) => r.pinnedAt === null)).toBe(true);
});
```

**Evaluation:** Keep.

##### `messages` › `getMessageById returns the matching row, or undefined when there is none`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `getMessageById` | row; `undefined` | Integration (DB) |  |

Source: [src/lib/__tests__/messages.test.ts:72](src/lib/__tests__/messages.test.ts#L72)

```ts
it('getMessageById returns the matching row, or undefined when there is none', async () => {
	await createMessage('Findable', 'Admin', 'user-1');
	const [message] = await listMessages();
	expect((await getMessageById(message.id))?.content).toBe('Findable');
	expect(await getMessageById(message.id + 1)).toBeUndefined();
});
```

**Evaluation:** Keep.

##### `shortAuthorName` › `keeps the first name and the initial of the next one`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `shortAuthorName` | `'John A.'`… | Unit | 2 names, 4 names, extra spaces |

Source: [src/lib/__tests__/messages.test.ts:81](src/lib/__tests__/messages.test.ts#L81)

```ts
it('keeps the first name and the initial of the next one', () => {
	expect(shortAuthorName('John Appleseed')).toBe('John A.');
	expect(shortAuthorName('Ernest Jebediah Zuckman Hansen')).toBe('Ernest J.');
	expect(shortAuthorName('  ada   lovelace ')).toBe('ada L.');
});
```

**Evaluation:** Keep. Privacy: the full name isn't shown on the board.

##### `shortAuthorName` › `returns a single name as is`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `shortAuthorName` | `'Cher'`, `''` | Unit |  |

Source: [src/lib/__tests__/messages.test.ts:87](src/lib/__tests__/messages.test.ts#L87)

```ts
it('returns a single name as is', () => {
	expect(shortAuthorName('Cher')).toBe('Cher');
	expect(shortAuthorName('   ')).toBe('');
});
```

**Evaluation:** Keep.

##### `canDeleteMessage` › `lets an admin delete any message, anyone else only their own`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `canDeleteMessage` | `{true,false}` | Unit | admin, author, another user, signed out |

Source: [src/lib/__tests__/messages.test.ts:94](src/lib/__tests__/messages.test.ts#L94)

```ts
it('lets an admin delete any message, anyone else only their own', () => {
	expect(canDeleteMessage({ authorId: 'mod-1' }, 'admin-1', true)).toBe(true);
	expect(canDeleteMessage({ authorId: 'mod-1' }, 'mod-1', false)).toBe(true);
	expect(canDeleteMessage({ authorId: 'mod-1' }, 'mod-2', false)).toBe(false);
	expect(canDeleteMessage({ authorId: null }, null, false)).toBe(false);
});
```

**Evaluation:** Keep. Authorisation.

Unit notes (messages with `unitId`) are tested in §3, `units.test.ts`.

### Removed

None.

---

## 8. Users and sign-in

### Functions

| Function | File | Return type | Bounds |
|---|---|---|---|
| `upsertSignedInUser(db, user)` | `src/lib/upsertUser.ts` | `Promise<void>` | never throws on an email collision; afterwards the signing-in id owns the email |

### Current tests

#### `src/lib/__tests__/upsertUser.test.ts` (Integration (DB), fresh DB per test)

##### `upsertSignedInUser` › `inserts a new user`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `upsertSignedInUser` | the row | Integration (DB) |  |

Source: [src/lib/__tests__/upsertUser.test.ts:28](src/lib/__tests__/upsertUser.test.ts#L28)

```ts
it('inserts a new user', async () => {
  await upsertSignedInUser(db, { id: 'u1', email: 'a@example.com', name: 'Alice' });
  const row = db.select().from(schema.users).where(eq(schema.users.id, 'u1')).get();
  expect(row).toMatchObject({ id: 'u1', email: 'a@example.com', name: 'Alice' });
});
```

**Evaluation:** Keep.

##### `upsertSignedInUser` › `updates name/email in place on a repeat sign-in with the same id`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `upsertSignedInUser` | 1 row, updated | Integration (DB) |  |

Source: [src/lib/__tests__/upsertUser.test.ts:34](src/lib/__tests__/upsertUser.test.ts#L34)

```ts
it('updates name/email in place on a repeat sign-in with the same id', async () => {
  await upsertSignedInUser(db, { id: 'u1', email: 'a@example.com', name: 'Alice' });
  await upsertSignedInUser(db, { id: 'u1', email: 'a-new@example.com', name: 'Alice A.' });

  const rows = db.select().from(schema.users).all();
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ id: 'u1', email: 'a-new@example.com', name: 'Alice A.' });
});
```

**Evaluation:** Keep.

##### `upsertSignedInUser` › `does not throw when a different id collides on an existing email, and moves the email onto the new sign-in`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `upsertSignedInUser` | 2 rows; the email has moved; the old name is kept | Integration (DB) |  |

Source: [src/lib/__tests__/upsertUser.test.ts:43](src/lib/__tests__/upsertUser.test.ts#L43)

```ts
it('does not throw when a different id collides on an existing email, and moves the email onto the new sign-in', async () => {
  // Simulate a stale row: some existing user id already owns this email
  // (e.g. a colleague's old profile, or a reused email address).
  await upsertSignedInUser(db, { id: 'old-id', email: 'shared@example.com', name: 'Old Name' });

  await expect(
    upsertSignedInUser(db, { id: 'new-id', email: 'shared@example.com', name: 'New Name' }),
  ).resolves.not.toThrow();

  const rows = db.select().from(schema.users).all();
  expect(rows).toHaveLength(2);

  // The new sign-in's own id-keyed row now owns the email.
  const newRow = rows.find((r) => r.id === 'new-id');
  expect(newRow).toMatchObject({ id: 'new-id', email: 'shared@example.com', name: 'New Name' });

  // The stale row keeps its own id (and thus any order history referencing
  // it) but no longer holds the email — renamed out of the way instead.
  const oldRow = rows.find((r) => r.id === 'old-id');
  expect(oldRow?.email).not.toBe('shared@example.com');
  expect(oldRow?.name).toBe('Old Name');
});
```

**Evaluation:** Keep. Without it, sign-in would fail.

##### `upsertSignedInUser` › `does not throw when the signing-in user already has a row and a different existing user owns the incoming email`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `upsertSignedInUser` | 2 rows | Integration (DB) |  |

Source: [src/lib/__tests__/upsertUser.test.ts:66](src/lib/__tests__/upsertUser.test.ts#L66)

```ts
it('does not throw when the signing-in user already has a row and a different existing user owns the incoming email', async () => {
  await upsertSignedInUser(db, { id: 'A', email: 'a@example.com', name: 'A' });
  await upsertSignedInUser(db, { id: 'B', email: 'taken@example.com', name: 'B' });

  // A signs in again, but bloc now reports A's email as the one B holds.
  await expect(
    upsertSignedInUser(db, { id: 'A', email: 'taken@example.com', name: 'A2' }),
  ).resolves.not.toThrow();

  const rows = db.select().from(schema.users).all();
  expect(rows).toHaveLength(2);
  const rowA = rows.find((r) => r.id === 'A');
  expect(rowA).toMatchObject({ id: 'A', email: 'taken@example.com', name: 'A2' });
  const rowB = rows.find((r) => r.id === 'B');
  expect(rowB?.email).not.toBe('taken@example.com');
});
```

**Evaluation:** Keep. A different path through the code from the previous test (an update rather than an insert).

##### `upsertSignedInUser` › `keeps the stale row and its order history when two ids collide on an email`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `upsertSignedInUser` | 2 rows; order history untouched | Integration (DB) | the stale row has an order |

Source: [src/lib/__tests__/upsertUser.test.ts:83](src/lib/__tests__/upsertUser.test.ts#L83)

```ts
it('keeps the stale row and its order history when two ids collide on an email', async () => {
  await upsertSignedInUser(db, { id: '111', email: 'shared2@example.com', name: 'First' });
  // Give the stale row order history — orders.userId references users.id
  // with no ON UPDATE CASCADE, so a naive fix that reassigns the stale
  // row's id instead of its email would throw a foreign-key violation here.
  db.insert(schema.orders)
    .values({
      orderCode: 'DEF456',
      userId: '111',
      note: null,
      fromDate: '2026-01-01',
      toDate: '2026-01-02',
    })
    .run();

  await expect(
    upsertSignedInUser(db, { id: '222', email: 'shared2@example.com', name: 'Second' }),
  ).resolves.not.toThrow();

  const rows = db.select().from(schema.users).all();
  expect(rows).toHaveLength(2); // vacated, not merged

  const order = db.select().from(schema.orders).where(eq(schema.orders.orderCode, 'DEF456')).get();
  expect(order?.userId).toBe('111'); // stale row's history untouched

  const newRow = rows.find((r) => r.id === '222');
  expect(newRow).toMatchObject({ id: '222', email: 'shared2@example.com', name: 'Second' });
  const oldRow = rows.find((r) => r.id === '111');
  expect(oldRow?.email).not.toBe('shared2@example.com');
});
```

**Evaluation:** Keep. Without it, a member's order history could be lost.

##### `upsertSignedInUser` › `treats a missing name as null`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `upsertSignedInUser` | `name: null` | Integration (DB) |  |

Source: [src/lib/__tests__/upsertUser.test.ts:115](src/lib/__tests__/upsertUser.test.ts#L115)

```ts
it('treats a missing name as null', async () => {
  await upsertSignedInUser(db, { id: 'u2', email: 'b@example.com' });
  const row = db.select().from(schema.users).where(eq(schema.users.id, 'u2')).get();
  expect(row?.name).toBeNull();
});
```

**Evaluation:** Keep.

### Removed

| Test | Reason |
|---|---|
| `does not throw (and does not touch the stale id) when the stale email-owning row has existing order history` | A strict subset of `keeps the stale row and its order history when two ids collide on an email`: the same setup (a stale row with an order, a new id with the same email) and the same assertions, which the remaining test extends with a row count and the stale row's email. Its comment about the foreign-key trap was moved into the remaining test. |

---

## 9. HTTP helpers

### Functions (`src/lib/http.ts`)

| Function | Return type | Bounds |
|---|---|---|
| `safeRedirectTarget(form, origin, fallback='/admin/items')` | `string` | a same-origin path or the fallback |
| `isPositiveInteger(n)` | `boolean` | |
| `requirePositiveIntFields(form, keys)` | `Record<K, number> \| null` | all fields or `null`, never a partial object |
| `parseNamedEntityForm(form)` | `{ name: string; imageUrl: string \| null } \| null` | |
| `json(data, status=200)` / `jsonError(code, status)` | `Response` | `application/json` |
| `redirectWithError(target, code)` | `string` | |
| `parseIdParam(v)` | `number \| null` | an integer ≥ 1 |
| `readJson(request)` | `Promise<Record<string, unknown> \| null>` | plain objects only |

### Current tests

#### `src/lib/__tests__/http.test.ts` (Unit; gate helpers are in §1)

##### `safeRedirectTarget` › `passes through a same-origin absolute path`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `safeRedirectTarget` | the path | Unit |  |

Source: [src/lib/__tests__/http.test.ts:32](src/lib/__tests__/http.test.ts#L32)

```ts
it('passes through a same-origin absolute path', () => {
  expect(safeRedirectTarget(formWithRedirect('/admin/items/42'), ORIGIN)).toBe('/admin/items/42');
});
```

**Evaluation:** Keep.

##### `safeRedirectTarget` › `preserves query string and hash on a same-origin path`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `safeRedirectTarget` | the path | Unit |  |

Source: [src/lib/__tests__/http.test.ts:36](src/lib/__tests__/http.test.ts#L36)

```ts
it('preserves query string and hash on a same-origin path', () => {
  expect(safeRedirectTarget(formWithRedirect('/admin/items?tab=archived#foo'), ORIGIN)).toBe(
    '/admin/items?tab=archived#foo',
  );
});
```

**Evaluation:** Keep.

##### `safeRedirectTarget` › `falls back to /admin/items for a protocol-relative URL (open redirect)`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `safeRedirectTarget` | the fallback | Unit | `//evil.com/x` |

Source: [src/lib/__tests__/http.test.ts:42](src/lib/__tests__/http.test.ts#L42)

```ts
it('falls back to /admin/items for a protocol-relative URL (open redirect)', () => {
  expect(safeRedirectTarget(formWithRedirect('//evil.com/x'), ORIGIN)).toBe('/admin/items');
});
```

**Evaluation:** Keep. Security.

##### `safeRedirectTarget` › `falls back to /admin/items for an absolute cross-origin URL`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `safeRedirectTarget` | the fallback | Unit | `https://evil.com` |

Source: [src/lib/__tests__/http.test.ts:46](src/lib/__tests__/http.test.ts#L46)

```ts
it('falls back to /admin/items for an absolute cross-origin URL', () => {
  expect(safeRedirectTarget(formWithRedirect('https://evil.com'), ORIGIN)).toBe('/admin/items');
});
```

**Evaluation:** Keep. Security.

##### `safeRedirectTarget` › `falls back to /admin/items for an absolute cross-origin URL with a matching-looking path`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `safeRedirectTarget` | the fallback | Unit | `https://evil.com/admin/items` |

Source: [src/lib/__tests__/http.test.ts:50](src/lib/__tests__/http.test.ts#L50)

```ts
it('falls back to /admin/items for an absolute cross-origin URL with a matching-looking path', () => {
  expect(safeRedirectTarget(formWithRedirect('https://evil.com/admin/items'), ORIGIN)).toBe('/admin/items');
});
```

**Evaluation:** Keep. Security.

##### `safeRedirectTarget` › `falls back to /admin/items when redirectTo is missing`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `safeRedirectTarget` | the fallback | Unit |  |

Source: [src/lib/__tests__/http.test.ts:54](src/lib/__tests__/http.test.ts#L54)

```ts
it('falls back to /admin/items when redirectTo is missing', () => {
  expect(safeRedirectTarget(formWithRedirect(), ORIGIN)).toBe('/admin/items');
});
```

**Evaluation:** Keep.

##### `safeRedirectTarget` › `falls back to /admin/items when redirectTo does not start with a slash`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `safeRedirectTarget` | the fallback | Unit | `admin/items` |

Source: [src/lib/__tests__/http.test.ts:58](src/lib/__tests__/http.test.ts#L58)

```ts
it('falls back to /admin/items when redirectTo does not start with a slash', () => {
  expect(safeRedirectTarget(formWithRedirect('admin/items'), ORIGIN)).toBe('/admin/items');
});
```

**Evaluation:** Keep.

##### `safeRedirectTarget` › `falls back to /admin/items for a non-string redirectTo (e.g. a File)`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `safeRedirectTarget` | the fallback | Unit | a `File` |

Source: [src/lib/__tests__/http.test.ts:62](src/lib/__tests__/http.test.ts#L62)

```ts
it('falls back to /admin/items for a non-string redirectTo (e.g. a File)', () => {
  const form = new FormData();
  form.set('redirectTo', new File(['x'], 'x.txt'));
  expect(safeRedirectTarget(form, ORIGIN)).toBe('/admin/items');
});
```

**Evaluation:** Keep.

##### `safeRedirectTarget` › `normalizes a non-canonical origin (trailing slash) before comparing`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `safeRedirectTarget` | the path | Unit |  |

Source: [src/lib/__tests__/http.test.ts:68](src/lib/__tests__/http.test.ts#L68)

```ts
it('normalizes a non-canonical origin (trailing slash) before comparing', () => {
  expect(safeRedirectTarget(formWithRedirect('/admin/items/42'), `${ORIGIN}/`)).toBe('/admin/items/42');
});
```

**Evaluation:** Keep.

##### `safeRedirectTarget` › `normalizes an origin passed as a full URL with a path`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `safeRedirectTarget` | the path | Unit |  |

Source: [src/lib/__tests__/http.test.ts:72](src/lib/__tests__/http.test.ts#L72)

```ts
it('normalizes an origin passed as a full URL with a path', () => {
  expect(safeRedirectTarget(formWithRedirect('/admin/items/42'), `${ORIGIN}/admin/items`)).toBe(
    '/admin/items/42',
  );
});
```

**Evaluation:** Keep.

##### `isPositiveInteger` › `rejects the falsy-zero produced by Number(null) or Number("") — a missing/empty form field`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `isPositiveInteger` | `false` | Unit | 0 |

Source: [src/lib/__tests__/http.test.ts:80](src/lib/__tests__/http.test.ts#L80)

```ts
it('rejects the falsy-zero produced by Number(null) or Number("") — a missing/empty form field', () => {
  expect(isPositiveInteger(Number(null))).toBe(false);
  expect(isPositiveInteger(Number(''))).toBe(false);
  expect(isPositiveInteger(0)).toBe(false);
});
```

**Evaluation:** Keep.

##### `isPositiveInteger` › `rejects negative numbers and non-integers`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `isPositiveInteger` | `false` | Unit | −1, 1.5, `NaN` |

Source: [src/lib/__tests__/http.test.ts:86](src/lib/__tests__/http.test.ts#L86)

```ts
it('rejects negative numbers and non-integers', () => {
  expect(isPositiveInteger(-1)).toBe(false);
  expect(isPositiveInteger(1.5)).toBe(false);
  expect(isPositiveInteger(NaN)).toBe(false);
});
```

**Evaluation:** Keep.

##### `isPositiveInteger` › `accepts a positive integer`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `isPositiveInteger` | `true` | Unit | 1, 42 |

Source: [src/lib/__tests__/http.test.ts:92](src/lib/__tests__/http.test.ts#L92)

```ts
it('accepts a positive integer', () => {
  expect(isPositiveInteger(1)).toBe(true);
  expect(isPositiveInteger(42)).toBe(true);
});
```

**Evaluation:** Keep.

##### `requirePositiveIntFields` › `returns every field parsed as a number when all are positive integers`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `requirePositiveIntFields` | record | Unit |  |

Source: [src/lib/__tests__/http.test.ts:107](src/lib/__tests__/http.test.ts#L107)

```ts
it('returns every field parsed as a number when all are positive integers', () => {
  const form = formWithFields({ setId: '3', itemId: '7', quantity: '2' });
  expect(requirePositiveIntFields(form, ['setId', 'itemId', 'quantity'] as const)).toEqual({
    setId: 3,
    itemId: 7,
    quantity: 2,
  });
});
```

**Evaluation:** Keep.

##### `requirePositiveIntFields` › `returns null (not a partial object) when any one field is missing`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `requirePositiveIntFields` | `null` | Unit |  |

Source: [src/lib/__tests__/http.test.ts:116](src/lib/__tests__/http.test.ts#L116)

```ts
it('returns null (not a partial object) when any one field is missing', () => {
  const form = formWithFields({ setId: '3', itemId: '7' }); // quantity missing
  expect(requirePositiveIntFields(form, ['setId', 'itemId', 'quantity'] as const)).toBeNull();
});
```

**Evaluation:** Keep.

##### `requirePositiveIntFields` › `returns null when any one field is zero, negative, or non-numeric`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `requirePositiveIntFields` | `null` | Unit |  |

Source: [src/lib/__tests__/http.test.ts:121](src/lib/__tests__/http.test.ts#L121)

```ts
it('returns null when any one field is zero, negative, or non-numeric', () => {
  expect(requirePositiveIntFields(formWithFields({ setId: '0', itemId: '7' }), ['setId', 'itemId'] as const)).toBeNull();
  expect(requirePositiveIntFields(formWithFields({ setId: '-1', itemId: '7' }), ['setId', 'itemId'] as const)).toBeNull();
  expect(requirePositiveIntFields(formWithFields({ setId: 'abc', itemId: '7' }), ['setId', 'itemId'] as const)).toBeNull();
});
```

**Evaluation:** Keep.

##### `requirePositiveIntFields` › `works with a subset of fields (e.g. no quantity, for a remove action)`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `requirePositiveIntFields` | record | Unit |  |

Source: [src/lib/__tests__/http.test.ts:127](src/lib/__tests__/http.test.ts#L127)

```ts
it('works with a subset of fields (e.g. no quantity, for a remove action)', () => {
  const form = formWithFields({ setId: '3', itemId: '7' });
  expect(requirePositiveIntFields(form, ['setId', 'itemId'] as const)).toEqual({ setId: 3, itemId: 7 });
});
```

**Evaluation:** Keep.

##### `parseNamedEntityForm` › `returns the trimmed name and imageUrl`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `parseNamedEntityForm` | object | Unit |  |

Source: [src/lib/__tests__/http.test.ts:134](src/lib/__tests__/http.test.ts#L134)

```ts
it('returns the trimmed name and imageUrl', () => {
  const form = formWithFields({ name: '  Harness M  ', imageUrl: '  /img/harness.png ' });
  expect(parseNamedEntityForm(form)).toEqual({ name: 'Harness M', imageUrl: '/img/harness.png' });
});
```

**Evaluation:** Keep.

##### `parseNamedEntityForm` › `returns a null imageUrl when it is missing or blank`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `parseNamedEntityForm` | `imageUrl: null` | Unit |  |

Source: [src/lib/__tests__/http.test.ts:139](src/lib/__tests__/http.test.ts#L139)

```ts
it('returns a null imageUrl when it is missing or blank', () => {
  expect(parseNamedEntityForm(formWithFields({ name: 'Harness M' }))).toEqual({ name: 'Harness M', imageUrl: null });
  expect(parseNamedEntityForm(formWithFields({ name: 'Harness M', imageUrl: '   ' }))).toEqual({
    name: 'Harness M',
    imageUrl: null,
  });
});
```

**Evaluation:** Keep.

##### `parseNamedEntityForm` › `returns null when the name is missing or blank`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `parseNamedEntityForm` | `null` | Unit |  |

Source: [src/lib/__tests__/http.test.ts:147](src/lib/__tests__/http.test.ts#L147)

```ts
it('returns null when the name is missing or blank', () => {
  expect(parseNamedEntityForm(formWithFields({ imageUrl: '/img/x.png' }))).toBeNull();
  expect(parseNamedEntityForm(formWithFields({ name: '   ' }))).toBeNull();
});
```

**Evaluation:** Keep.

##### `json / jsonError` › `sets status 200 and a JSON Content-Type by default`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `json` | 200 | Unit |  |

Source: [src/lib/__tests__/http.test.ts:206](src/lib/__tests__/http.test.ts#L206)

```ts
it('sets status 200 and a JSON Content-Type by default', async () => {
  const res = json({ ok: true });
  expect(res.status).toBe(200);
  expect(res.headers.get('Content-Type')).toBe('application/json');
  expect(await res.json()).toEqual({ ok: true });
});
```

**Evaluation:** Keep.

##### `json / jsonError` › `uses the given status`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `json` | 201 | Unit |  |

Source: [src/lib/__tests__/http.test.ts:213](src/lib/__tests__/http.test.ts#L213)

```ts
it('uses the given status', () => {
  expect(json({ a: 1 }, 201).status).toBe(201);
});
```

**Evaluation:** Keep.

##### `json / jsonError` › `jsonError wraps the code as { error } with the status`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `jsonError` | 400 | Unit |  |

Source: [src/lib/__tests__/http.test.ts:217](src/lib/__tests__/http.test.ts#L217)

```ts
it('jsonError wraps the code as { error } with the status', async () => {
  const res = jsonError('invalid_id', 400);
  expect(res.status).toBe(400);
  expect(res.headers.get('Content-Type')).toBe('application/json');
  expect(await res.json()).toEqual({ error: 'invalid_id' });
});
```

**Evaluation:** Keep.

##### `redirectWithError` › `appends ?error= to a plain path`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `redirectWithError` | string | Unit |  |

Source: [src/lib/__tests__/http.test.ts:226](src/lib/__tests__/http.test.ts#L226)

```ts
it('appends ?error= to a plain path', () => {
  expect(redirectWithError('/cart', 'empty_cart')).toBe('/cart?error=empty_cart');
});
```

**Evaluation:** Keep.

##### `redirectWithError` › `preserves an existing query string`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `redirectWithError` | string | Unit |  |

Source: [src/lib/__tests__/http.test.ts:230](src/lib/__tests__/http.test.ts#L230)

```ts
it('preserves an existing query string', () => {
  expect(redirectWithError('/admin?tab=a', 'oops')).toBe('/admin?tab=a&error=oops');
});
```

**Evaluation:** Keep.

##### `redirectWithError` › `replaces an existing error param and keeps the hash`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `redirectWithError` | string | Unit |  |

Source: [src/lib/__tests__/http.test.ts:234](src/lib/__tests__/http.test.ts#L234)

```ts
it('replaces an existing error param and keeps the hash', () => {
  expect(redirectWithError('/admin?error=old#x', 'new')).toBe('/admin?error=new#x');
});
```

**Evaluation:** Keep.

##### `redirectWithError` › `url-encodes the code`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `redirectWithError` | `a+b` | Unit |  |

Source: [src/lib/__tests__/http.test.ts:238](src/lib/__tests__/http.test.ts#L238)

```ts
it('url-encodes the code', () => {
  expect(redirectWithError('/a', 'a b')).toBe('/a?error=a+b');
});
```

**Evaluation:** Keep.

##### `parseIdParam` › `parses a positive integer string`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `parseIdParam` | 42 | Unit |  |

Source: [src/lib/__tests__/http.test.ts:244](src/lib/__tests__/http.test.ts#L244)

```ts
it('parses a positive integer string', () => {
  expect(parseIdParam('42')).toBe(42);
});
```

**Evaluation:** Keep.

##### `parseIdParam` › `returns null for %j` (10 cases)

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `parseIdParam` | `null` | Unit | `undefined`, `null`, `''`, `'0'`, `'-1'`, `'1.5'`, `'abc'`, `'12abc'`, `' 1'`, `'1e3'` |

Source: [src/lib/__tests__/http.test.ts:248](src/lib/__tests__/http.test.ts#L248)

```ts
it.each([undefined, null, '', '0', '-1', '1.5', 'abc', '12abc', ' 1', '1e3'])('returns null for %j', (v) => {
  expect(parseIdParam(v as string | undefined)).toBeNull();
});
```

**Evaluation:** Keep. Strict URL id parsing.

##### `readJson` › `returns the parsed object`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `readJson` | object | Unit |  |

Source: [src/lib/__tests__/http.test.ts:256](src/lib/__tests__/http.test.ts#L256)

```ts
it('returns the parsed object', async () => {
  expect(await readJson(req('{"a":1}'))).toEqual({ a: 1 });
});
```

**Evaluation:** Keep.

##### `readJson` › `returns null for malformed JSON`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `readJson` | `null` | Unit |  |

Source: [src/lib/__tests__/http.test.ts:260](src/lib/__tests__/http.test.ts#L260)

```ts
it('returns null for malformed JSON', async () => {
  expect(await readJson(req('{nope'))).toBeNull();
});
```

**Evaluation:** Keep.

##### `readJson` › `returns null for an empty body`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `readJson` | `null` | Unit |  |

Source: [src/lib/__tests__/http.test.ts:264](src/lib/__tests__/http.test.ts#L264)

```ts
it('returns null for an empty body', async () => {
  expect(await readJson(req(null))).toBeNull();
});
```

**Evaluation:** Keep.

##### `readJson` › `returns null for a literal null body`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `readJson` | `null` | Unit |  |

Source: [src/lib/__tests__/http.test.ts:268](src/lib/__tests__/http.test.ts#L268)

```ts
it('returns null for a literal null body', async () => {
  expect(await readJson(req('null'))).toBeNull();
});
```

**Evaluation:** Keep.

##### `readJson` › `returns null for non-object JSON (array, number)`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| `readJson` | `null` | Unit |  |

Source: [src/lib/__tests__/http.test.ts:272](src/lib/__tests__/http.test.ts#L272)

```ts
it('returns null for non-object JSON (array, number)', async () => {
  expect(await readJson(req('[1]'))).toBeNull();
  expect(await readJson(req('5'))).toBeNull();
});
```

**Evaluation:** Keep.

### Removed

None.

---

## 10. Database

### Current tests

#### `src/db/__tests__/migrations.test.ts`

##### `db migrations` › `applies cleanly to a fresh db and creates every schema table`

| Function | Expected codomain | Type | Inputs |
|---|---|---|---|
| drizzle `migrate` on `src/db/migrations` | every table from `schema.ts` exists | Smoke (Integration (FS)) | a temp SQLite file |

Source: [src/db/__tests__/migrations.test.ts:24](src/db/__tests__/migrations.test.ts#L24)

```ts
it('applies cleanly to a fresh db and creates every schema table', () => {
  dir = mkdtempSync(join(tmpdir(), 'rental-migrations-test-'));
  const dbPath = join(dir, 'test.db');
  const sqlite = new Database(dbPath);
  sqlite.pragma('foreign_keys = ON');
  const db = drizzle(sqlite);

  migrate(db, { migrationsFolder: './src/db/migrations' });

  const tables = sqlite
    .prepare("select name from sqlite_master where type = 'table'")
    .all()
    .map((row) => (row as { name: string }).name);

  // Derived from the schema's own table exports, so a new table can't be
  // forgotten here.
  const expected = (Object.values(schema) as unknown[])
    .filter((value): value is SQLiteTable => is(value, SQLiteTable))
    .map((table) => getTableConfig(table).name);
  expect(expected).toContain('units');
  expect(tables).toEqual(expect.arrayContaining(expected));

  sqlite.close();
});
```

**Evaluation:** Keep. Catches migrations that drift from the schema. Every Integration (DB) test depends on the same migrations, but this is the only one that checks *all* tables, including ones no other test touches.

### Removed

None.

---

## 11. Verification (second pass)

**Test order.** The whole suite was run in 20 random orders (`vitest run --sequence.shuffle --sequence.seed=1..20`). Before the fixes, two files only passed in file order: `units.test.ts` and `moderatorOrders.test.ts` › `flags neither…` (see their entries). After the fixes, both pass in 30 random orders, and no other test failed in any order.

**Do the refactored tests catch real faults?** Each row breaks the code under a refactored test on purpose, then runs that test file. "New tests" is the suite after this audit; "Old tests" is the suite before it.

| Mutation | New tests | Old tests |
|---|---|---|
| `hasRole`: `>=` changed to `>` | caught | not run |
| `hasRole`: board ranked as admin | caught | not run |
| `isPickupPending` also true for `active` | caught | survived (no test) |
| `isPickupPending` false for `scheduled` | caught | not run |
| route rule `/api/reservation` deleted | caught | not run |
| route rule `/moderator` deleted | caught | not run |
| `matchesPrefix` without the `/` boundary | caught | not run |
| `takeOrderNotice` rejects the `deleted` kind | caught | survived |
| `parseProductForm` status always `hidden` | caught | survived |
| `parseProductForm` status case-insensitive | caught | not run |
| `toOrderItemView` falls back to `''` instead of `null` | caught | not run |
| `getSetComponentDisplay` fallback not `[]` | caught | not run |
| `getSetComponentDisplay` ignores its argument | caught | not run |
| `deleteOrder` allows deleting a `cancelled` order | caught | survived |
| `rescheduleOrder` allows a `returned` order | caught | not run |
| `createOrder` stores quantity 1 for every line | caught | caught |
| `confirmRetrieval` stores a hand-out of 0 as `null` | caught | survived |
| moderator order-code letter `I` changed to `M` | caught | not run |
| digit `1` allowed in order codes | caught | not run |

"Not run" means the mutation wasn't tried against the old tests. Every mutation was caught by the new tests. Of the 6 run against the old tests, 5 went unnoticed. The sixth (`createOrder` quantity) was already caught by other old `createOrder` tests, so the TESTS.md entry for that refactor was corrected.

**TESTS.md against the code.** A script compared every `it`/`describe` name in the test files with this document, and every test name in this document's tables with the test files. Every current test is documented, and no table entry names a test that doesn't exist. The only mismatches are `describe` block names and the Removed tables, as expected.

---

## 12. Code with no direct test

These exported functions in `src/lib` are never named in a test. A coverage report would be more precise, but `@vitest/coverage-v8` isn't installed.

**Covered indirectly** (they run inside a tested function, named in brackets): `lineQuantity` (`getDailyAvailability`, `getOrderDetail`), `activeUnitCount` (`getStockCounts`), `setsThatFit` (`setDailyAvailability`), `getSetChildrenBulk` (`getSetChildren`, reservation), `getSetChildrenDetailedBulk` and `lineKey`/`lineToEntry` (`getCartLines`), `sortAttributes` (`toOrderItemView`, `getCartLines`), `productVariantKind` (`pickInitialVariant`), `variantKey` (`getProductVariantCalendars`), `toOrderRow` (`getMemberOrderRows`, `getAllOrderRows`), `assertProductAcceptsKind` (`setItemsProduct`, `setSetsProduct`), `normalizeOpts` (`updateUnit`), `isValidDateString` (`createSingleDays`), `getMaxRentalDays` and `todayIsoInOslo` (`isValidDateRange`), `dateToIsoInOslo` (`pickupDayPartsFor`), `isUniqueConstraintViolation` (`upsertSignedInUser`, `createOrder`), `isForeignKeyViolation` (the `user_not_found` and `moderator_not_found` tests).

**No test at all**, grouped by what a person would see if they broke:

- **Sign-in:** `validateSession` (`auth.ts`) and the Auth.js callbacks in `src/auth.ts`, including the bloc-id lookup that `blocProfile.test.ts` never actually exercised.
- **Shop pages:** `getShopItems`, `getShopSets`, `groupShopSetsByProduct`, `getShopGridProducts`, `getShopProductBySlug`, `getOccupiedToday`. These are the queries behind the catalogue and product pages.
- **Admin wizard:** `createSet`, `setSetLabel`, `updateSetComponentQuantity`, `removeSetComponent`, `getWizardSets`, `listComponentItemOptions`, `getWizardItems`, `listProductOptions`, `setItemAttributeValue`, `readVariantRequest`.
- **Admin lists:** `listCategoryOptions`, `listSubcategoryOptions`, `listProductsForAdmin`, `getUnitsPageItem`, `isUnitStatus`, `compareUnitsByStatus`, `getFileRoot`.
- **Moderator:** `getPendingRequestRows`, `getOrderDetailByCode`, `getOrderCodeById`.
- **Formatting:** `formatDateShort`, `formatWeekdayName`, `formatPickupWindow`, `formatAttributes`.
- **Request helpers:** `parseCartEntryKind`, `cartEntryRef`, `withMessageIdAction`, `saveOr400`.
- **Browser-side helpers:** `wireActionPopoverConfirm`, `wireMorphAction(s)`, `initOptsFields`, `openPopover`, `wireUnitForms`.
- **Routes:** only 3 of the API routes have tests (`orders/create`, `cart/update-all`, `moderator/retrieve`). The middleware entry point (`src/middleware/index.ts`) has none; its rule table is tested in `prefixes.test.ts`.

The most valuable additions would be `getShopProductBySlug`/`getShopGridProducts` (what members browse), `validateSession` (every signed-in request), the set-component wizard edits, and `getPendingRequestRows` (the moderator's queue).


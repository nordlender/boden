# Tests

This file lists every automated test in the repo. For each test it records what the test covers, the function under test with its return type, the subset of that type the test expects (its *expected codomain*), the kind of test and the inputs it uses. It also records whether the test is worth keeping. Tests removed during the audit are listed under **Removed**, with the reason. Tests that were rewritten to cover more are marked **(Refactored)**.

Run them with `npm test` (Vitest; config in `vitest.config.ts`, files matching `src/**/*.{test,spec}.ts`).

**Audit of 2026-12-02:** before: 38 files, 479 tests. After: 37 files, 520 tests. Tables were split so that each row is its own test, which is why the count went up. 17 tests were removed (one whole file) and 17 were refactored.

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

**Column meanings**

- **Function**: the function called by the test. The section's *Functions* table gives its full return type and that type's bounds, meaning every value the function can return.
- **Expected codomain**: the subset of those values the test expects to see.
- **Inputs**: the values or ranges the test feeds in.
- **Evaluation**: whether the test is worth keeping. That means: does it catch a fault a user, member or admin would notice, is the behaviour relevant, and is it already covered by another test?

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

| Test | Function | Expected codomain | Type | Inputs | Evaluation |
|---|---|---|---|---|---|
| `hasRole` › `%s meets minimum %s: %s` (16 cases) **(Refactored)** | `hasRole` | `{true, false}`, both | Unit | all 4×4 (role, min) pairs | Keep. Every server-side role gate goes through this function, so a wrong rank either locks staff out or lets members into admin pages. This was 3 hand-picked tests covering 9 of the 16 pairs; it now covers the full table, including `member` as the minimum and the `board`/`moderator` boundaries. |
| `rejects a missing role, even for the lowest minimum` | `hasRole` | `{false}` | Unit | `undefined`, `null` vs `'member'` | Keep. A signed-out request must never pass a gate. |

#### `src/lib/__tests__/devMode.test.ts`

| Test | Function | Expected codomain | Type | Inputs | Evaluation |
|---|---|---|---|---|---|
| `has one test user per role` | `ALL_DEV_USERS` (constant) | exact list of 4 (name, role) | Unit | none | Keep. The dev login picker relies on there being one user per role. |
| `finds dev users by id` | `findDevUser` | each user itself; `undefined` | Unit | every dev id, `'12345'`, `undefined` | Keep. |
| `flags dev ids as stale only when this build has no such dev user` | `isStaleDevUserId` | `{true, false}` | Unit | dev ids with an empty or full list; a bloc id; a seed id | Keep. This is what signs out a leftover dev session on a production build. |
| `has no dev users and grants them no role when dev mode is off` | `DEV_MODE`, `DEV_USERS`, `findDevUser`, `getRole` | `false`, `[]`, `undefined`, `'member'` | Unit | `'dev-amitda'` | Keep. Security: a dev id must never get the admin role in production. |

#### `src/lib/__tests__/blocDebug.test.ts`

| Test | Function | Expected codomain | Type | Inputs | Evaluation |
|---|---|---|---|---|---|
| `returns 404 without DEV_MODE, without calling bloc (#246)` | `callBlocAsSelf` | Response status `{404}`; `fetch` not called | Unit (fakes) | env unset | Keep. Security regression test for #246. |
| `still requires a session with DEV_MODE=true` | `callBlocAsSelf` | `{401}` | Unit (fakes) | `DEV_MODE=true`, no cookie | Keep. |

#### `src/middleware/__tests__/prefixes.test.ts`

| Test | Function | Expected codomain | Type | Inputs | Evaluation |
|---|---|---|---|---|---|
| `matchesPrefix` › `matches %s against %s` (3 cases) | `matchesPrefix` | `{true}` | Unit | exact match; nested wizard/product routes | Keep. |
| `does not match a route that merely shares the prefix string` | `matchesPrefix` | `{false}` | Unit | `/api/wizardry` vs `/api/wizard` | Keep. Guards the path-segment boundary, so a route that merely starts with the same text isn't matched by mistake. |
| `requiredRole` › `%s requires %s` (20 cases) **(Refactored)** | `requiredRole` | `{'admin','moderator','member'}` | Unit | at least one real route per `ROUTE_RULES` entry, including bare prefixes (`/moderator`, `/orders`) | Keep. This is the middleware's access table. The old 4 tests missed `/api/reservation`, bare `/moderator` and bare `/orders`; the table now covers every rule. Routes are written out by hand rather than derived from `ROUTE_RULES`, so a rule changed by mistake fails the test. |
| `%s is public` (6 cases) **(Refactored)** | `requiredRole` | `{null}` | Unit | `/`, `/catalogue`, `/products/[slug]`, `/api/wizardry`, `/api/cart/add`, `/administrator` | Keep. Public pages must stay reachable without signing in, and `/administrator` checks the boundary on `/admin`. |
| `isApiRoute` › `identifies API routes` | `isApiRoute` | `{true}` | Unit | `/api/wizard/items` | Keep. Decides between a 401 response and a login redirect. |
| `does not treat page routes as API routes` | `isApiRoute` | `{false}` | Unit | `/admin`, `/reservation` | Keep. |

#### `src/lib/__tests__/http.test.ts` (gate helpers only; the rest is in §9)

| Test | Function | Expected codomain | Type | Inputs | Evaluation |
|---|---|---|---|---|---|
| `requireAdmin` › `returns null when the user is an admin` | `requireAdmin` | `null` | Unit | admin | Keep. These helpers are the inline API gates. |
| `requireAdmin` › `returns a 401 Response when there is no user` | `requireAdmin` | 401 | Unit | `null` | Keep. |
| `requireAdmin` › `returns a 403 Response when the user is not an admin` | `requireAdmin` | 403 | Unit | member | Keep. |
| `requireModerator` › `returns null when the user is a moderator` | `requireModerator` | `null` | Unit | moderator | Keep. |
| `requireModerator` › `returns null when the user is an admin, since admins always have at least moderator permissions` | `requireModerator` | `null` | Unit | admin | Keep. A higher role must pass a lower gate. |
| `requireModerator` › `returns a 401 Response when there is no user` | `requireModerator` | 401 | Unit | `null` | Keep. |
| `requireModerator` › `returns a 403 Response when the user is a plain member` | `requireModerator` | 403 | Unit | member | Keep. |
| `requireUser` › `returns a 401 Response when there is no user` | `requireUser` | 401 | Unit | `null` | Keep. |
| `requireUser` › `returns null for a signed-in user` | `requireUser` | `null` | Unit | member | Keep. |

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

### Current tests: `src/lib/__tests__/blocFeeStatus.test.ts`

| Test | Function | Expected codomain | Type | Inputs | Evaluation |
|---|---|---|---|---|---|
| `calls the endpoint with userId and bearer token and maps the flags` | `fetchMemberFeeStatus` | `{false, true}` | Unit (fakes) | ok response, `success: true` | Keep. Checks the request URL, auth header and field mapping. |
| `returns unknown on a non-ok response` | same | `{null, null}` | Unit (fakes) | `ok: false` | Keep. |
| `returns unknown unless success is explicitly true` | same | `{null, null}` | Unit (fakes) | `success: false`; a non-zero `errorCode` | Keep. Without it, stale flags could be shown as fact. |
| `maps non-boolean flags to null individually` | same | `{true, null}` | Unit (fakes) | `isMember: 'true'` (a string) | Keep. |
| `returns unknown on invalid JSON, network error or timeout` | same | `{null, null}` | Unit (fakes) | bad JSON, rejected fetch, `TimeoutError` | Keep. Checkout must not fail when bloc is down. |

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

| Test | Function | Expected codomain | Inputs | Evaluation |
|---|---|---|---|---|
| `flags the named key on create and leaves the others unflagged` | `createProduct` | `isVariant` flags `{true,false}` | keys `[Size, Weight]`, variant `[Size]` | Keep. The variant key decides which attribute the shop lets members choose between. |
| `moves the flag on update, and leaves it alone when the input omits it` | `updateProduct` | flag maps | 3 updates: omitted, moved, cleared | Keep. |
| `updatedAt is refreshed on update and leaves createdAt alone` | `updateProduct` | `updatedAt > stale`, `createdAt === stale` | stale 2020 timestamps | Keep. |
| `creates the product with a slug derived from the title` | `createProduct` | slug `'edelrid-harness'`, status `'hidden'` | `'Edelrid Harness'` | Keep. New products start hidden from the shop. |
| `dedupes a title collision by appending a numeric suffix` | `createProduct` | `'edelrid-harness-2'` | duplicate title | Keep. Without it the second product would fail with a unique-constraint error. |
| `creates product links and a deduped attribute-key template` | `createProduct`, `getProductForEdit` | links; keys `[Size, Color]` | keys with a duplicate `Size` | Keep. |
| `replaces links and only adds attribute keys that are new` | `updateProduct` | new links; `[Diameter, Length]` | | Keep. |
| `fans a blank value out to existing items when a new attribute key is added` | `updateProduct` | `[{Color, ''}]` | 1 item, key added | Keep. Every item gets a value row for the new key. |
| `gives keys added on edit distinct sortOrders after the existing ones` | `updateProduct` | sortOrder 0..3 | 2 keys, then 2 more | Keep. |
| `rejects an unknown category` | `createProduct` | rejects with `ProductInputError` | categoryId 999 | Keep. |
| `rejects a subcategory from a different category, on create and update` | `createProduct`, `updateProduct` | rejects with `ProductInputError` | mismatched ids | Keep. |
| `rejects a subcategory with no category` | `createProduct` | rejects with `ProductInputError` | | Keep. |

#### `src/lib/__tests__/productForm.test.ts` (Unit)

| Test | Function | Expected codomain | Inputs | Evaluation |
|---|---|---|---|---|
| `rejects a missing title` | `parseProductForm` | `{ok:false, error}` | empty form | Keep. |
| `pairs linkLabel[]/linkUrl[] by index and drops fully-empty rows` | same | `links` of length 1 | 2 rows, 1 empty | Keep. |
| `trims and drops empty attribute-key rows` | same | `['Size']` | `'  Size '`, `''` | Keep. |
| `collects variantAttributeKey selections, trimmed and without blanks` | same | `['#n']`; `[]` | `' #n '`, `''` | Keep. |
| `reads status %j as %s (hidden unless exactly "published")` (5 cases) **(Refactored)** | same | `{'published','hidden'}` | `'published'`, missing, `'hidden'`, `'Published'`, `'archived'` | Keep. This was one test that only covered a missing status, so the "published" branch was never run. It now covers both outcomes, a case-mismatch and an unknown value. |
| `parses a positive-integer categoryId and rejects non-positive input` | same | `3`; `null` | `'3'`, `'0'` | Keep. |

#### `src/lib/__tests__/wizard.test.ts` (Integration (DB), fresh DB per test)

| Test | Function | Expected codomain | Inputs | Evaluation |
|---|---|---|---|---|
| `wipes and re-blanks attribute values when reassigning from product X to product Y` | `setItemsProduct` | values replaced by Y's keys, all `''` | item moved X→Y | Keep. Stops an item keeping attribute values from its old product. |
| `in one call mixing an already-on-target item with a reassigning item, only wipes the reassigning one` | `setItemsProduct` | staying item keeps `'kept'`; moving item gets `''` | 2 items | Keep. Also covers "re-assigning an item to its current product keeps its values" (see Removed). |
| `rejects assigning an item to a product that already has a non-archived set` | `setItemsProduct` | rejects with `ProductKindConflictError {existing:'set'}`; `productId` stays null | | Keep. Enforces that a product has either items or sets, never both. |
| `still allows assigning an item to a product whose only set is archived` | `setItemsProduct` | assignment succeeds | archived set | Keep. |
| `applies every key/value pair to every selected item` | `setBulkAttributeValues` | `{ok:true}`; upsert, no duplicates | 3 items, 2 pairs, then a re-apply | Keep. |
| `returns no_shared_product when items span more than one product` | same | `{ok:false,'no_shared_product'}` | 2 products | Keep. |

#### `src/lib/__tests__/wizardVariants.test.ts`

| Test | Function | Expected codomain | Type | Inputs | Evaluation |
|---|---|---|---|---|---|
| `archives only rows of the given kind` | `updateVariants` | set archived, item not | Integration (DB) | item and set that share id 1 | Keep. Item and set ids overlap, so the kind must decide which table is updated. |
| `sets the image only on rows of the given kind` | `updateVariants` | item image set; set image `null` | Integration (DB) | | Keep. |
| `maps the URL segment to its kind and rejects anything else` | `variantRoute` | `'item'`, `'set'`, `null` | Unit | `'items'`, `'sets'`, `'constructor'`, `undefined` | Keep. `'constructor'` checks that `Object.prototype` keys aren't treated as routes. |

#### `src/lib/__tests__/setWizard.test.ts` (Integration (DB))

| Test | Function | Expected codomain | Inputs | Evaluation |
|---|---|---|---|---|
| `assigns the set to the product when the product has no items` | `setSetsProduct` | `productId` set | | Keep. |
| `rejects assigning a set to a product that already has a non-archived item` | same | rejects with `ProductKindConflictError {existing:'item'}`; no write | | Keep. |
| `still allows assigning a set to a product whose only item is archived` | same | success | | Keep. |
| `adds an item, then bumps its quantity when added again` | `addSetComponent` | one row, qty 3 | 1 + 2 | Keep. |
| `rejects an archived item` | same | rejects; no rows | | Keep. |
| `rejects an item that does not exist` | same | rejects | id 999 | Keep. |

#### `src/lib/__tests__/units.test.ts` (Integration (DB), fresh DB per test **(Refactored)**)

Second pass: the file used to share one database across all its tests, and three of them read state left by earlier ones, so they failed when run in a different order (1 to 5 failures in 3 random orders). Each test now gets a fresh database seeded with item 1 and its 3 units, and sets up anything else it needs itself.


| Test | Function | Expected codomain | Inputs | Evaluation |
|---|---|---|---|---|
| `counts only active units, so out-of-service and retired units leave stock` | `setUnitStatus`, `getStockCounts` | 3→2→1→2 | status changes | Keep. Stock comes from units. |
| `posts every status change as a note on the unit, newest first` **(Refactored)** | `setUnitStatus`, `listUnitNotes` | exact note texts | its own 3 status changes | Keep. It used to read the notes written by the previous test; it now makes its own status changes. |
| `createUnits adds a batch sharing the given fields` **(Refactored)** | `createUnits` | 2 ids; blank serial → `null`; stock 3→5 | count 2 | Keep. The expected stock used to depend on the previous test having retired a unit. |
| `createItem gives a new item one placeholder unit by default` | `createItem` | stock 1; 3 | default; `unitCount: 3` | Keep. |
| `lists the orders a lowered stock no longer covers…` | `getOverbookedOrders` | `[]`, then `['11AAM','22BBM']` | stock 2→1; 3 orders | Keep. Warns the admin before a unit is taken out of service. |
| `keeps unit notes off the hub board, and hub posts out of unit notes` | `listMessages`, `listUnitNotes` | disjoint lists | | Keep. |
| `posts the reason as a note even when the status is unchanged, and nothing without one` | `setUnitStatus` | note added / not added | | Keep. |
| `a note must point at a real unit` | `createMessage` | rejects (foreign key) | unitId 9999 | Keep. |
| `stores opts as a key/value object, e.g. a cut rope length` | `updateUnit`, `getUnit` | `{length:'58 m'}` | keys and values padded with spaces; an empty key | Keep. Also covers `normalizeOpts`, which only `updateUnit` uses. |
| `rejects malformed, impossible and future dates` | `updateUnit` | rejects with `/real date/`, `/future/` | `2026/01/01`, `2026-02-31`, `2999-01-01` | Keep. |
| `reports a missing unit instead of silently doing nothing` | `updateUnit`, `setUnitStatus` | `false`, `false`, `true` | 9999; 3 | Keep. |
| `the db itself rejects an unknown status or non-object opts` | DB CHECK constraints | constraint errors | raw SQL | Keep. Checks the schema's safety net. |
| `listAllUnits lists every unit across items, by id, with its item` **(Refactored)** | `listAllUnits` | ids `[1..5]`; each unit paired with its item | 2 items (3 + 2 units) | Keep. It used to expect items created by four earlier tests; it now seeds its own second item. |
| `parseOptsFields pairs names with values and skips fully blank rows` | `parseOptsFields` | records | | Keep. |
| `parseOptsFields rejects a value without a name, or the same name twice` | same | throws | | Keep. |

#### `src/lib/__tests__/uploads.test.ts`

| Test | Function | Expected codomain | Type | Inputs | Evaluation |
|---|---|---|---|---|---|
| `recognises supported raster formats by their leading bytes` | `sniffImageType` | all 5 extensions | Unit | magic bytes for each format | Keep. |
| `rejects SVG, HTML and other non-images regardless of filename` | same | `null` | Unit | SVG, HTML, empty | Keep. Security: blocks stored XSS through uploads. |
| `slugifies the base name, adds a random suffix and the sniffed extension` | `uploadFilename` | regex | Unit | a name with non-ASCII characters and `.JPEG` | Keep. |
| `ignores the client extension and strips path tricks` | same | regex | Unit | `../../evil.svg`, `....` | Keep. Security: path traversal. |
| `stores a valid image and returns its /media URL` | `saveImageUpload` | `{ok:true}`; file on disk matches | Integration (FS) | PNG | Keep. |
| `rejects unsupported, empty and oversized files without writing` | same | all 3 error codes; directory empty | Integration (FS) | SVG, 0 bytes, `MAX+header` | Keep. |
| `maps served extensions and refuses anything else` | `contentTypeForUpload` | `image/png`, `image/jpeg`, `null` | Unit | | Keep. |

#### `src/lib/__tests__/fileExplorer.test.ts` (Integration (FS), except the last 2)

| Test | Function | Expected codomain | Inputs | Evaluation |
|---|---|---|---|---|
| `lists files and directories, directories first then alphabetically` | `buildFileTree` | ordered nodes | 2 dirs, 2 files | Keep. |
| `lists only the top level, flagging directories with public children via hasChildren` | same | `hasChildren` true/false | | Keep. |
| `excludes dotfiles and dotdirs` | same | only visible files | `.env`, `.git` | Keep. Security: `.env` must never be listed. |
| `drops a symlink that resolves outside the fixed root` | same | `[]` | file symlink out of root | Keep. Security. |
| `drops a symlinked directory that resolves outside the fixed root` | same | `[]` | dir symlink out of root | Keep. Security. |
| `follows a symlink that stays inside the fixed root` | same | node with the resolved path | | Keep. |
| `lists a subdirectory's immediate children, relative to root` | `listChildren` | 2 nodes | | Keep. |
| `rejects a path containing a ".." segment` | same | throws | `sub/../..` | Keep. Security. |
| `rejects a subPath that resolves outside root via a symlink` | same | throws | | Keep. Security. |
| `rejects a subPath that points at a file, not a directory` | same | throws | | Keep. |
| `rejects a subPath that does not exist` | same | throws | | Keep. |
| `lists the root itself for an empty subPath` | same | 1 node | `''` | Keep. |
| `lists only image files (but every directory) with imagesOnly` | same | `[sub, logo.svg, photo.JPG]` | | Keep. |
| `FILE_ROOTS` › `only accepts known root keys` | `isFileRootKey` | `{true,false}` | `'../etc'`, `'constructor'` | Keep (Unit). |
| `builds served URLs from a root-relative path` | `fileUrl` | encoded URLs | a name with a space | Keep (Unit). |

#### `src/lib/__tests__/shop.test.ts` (Unit)

| Test | Function | Expected codomain | Inputs | Evaluation |
|---|---|---|---|---|
| `preserves the order of first appearance across distinct products` | `groupShopItemsByProduct` | `[20, 10]` | 3 items over 2 products | Keep. Also shows that items of one product collapse into one row (see Removed). |
| `picks the first in-stock item as the representative` | same | id 2 and its image | | Keep. The shop card shows a variant the member can actually rent. |
| `falls back to the first item when none are in stock` | same | id 1 | | Keep. |
| `sums inStock across every item in the group` | same | `inStock 7`, `variantCount 3` | | Keep. |
| `defaults to the first item, else the first set, else null` | `pickInitialVariant` | item / set / `null` | | Keep. |
| `preselects a matching ?item= or ?set=` | same | the matching variant | | Keep. |
| `falls back to the first variant for an unknown id or the other kind` | same | the first variant | `99`, `abc`, the wrong kind | Keep. |

#### `src/lib/__tests__/sets.test.ts`

| Test | Function | Expected codomain | Type | Inputs | Evaluation |
|---|---|---|---|---|---|
| `returns 0/0 for a set with no children` | `computeSetAvailability` | `{0,0}` | Unit | `[]` | Keep. An empty set must never look orderable. |
| `caps stockCount/inStock by whichever component has the least room` | same | `{1,1}` | Unit | | Keep. |
| `subtracts reservations per component before taking the minimum` | same | `{5,2}` | Unit | | Keep. |
| `never returns a negative inStock when reservations exceed stock` | same | `inStock 0` | Unit | reserved 9 > stock 5 | Keep. Checks the lower bound. |
| `returns a set's components with their per-set quantities` | `getSetChildren` | 2 rows | Integration (DB) | | Keep. |
| `returns [] for a set with no components` | same | `[]` | Integration (DB) | | Keep. |
| `returns [] for a set id that does not exist` | same | `[]` | Integration (DB) | 999 | Keep. |
| `getValidSetIds` › `returns [] for an empty input` | `getValidSetIds` | empty `Set` | Integration (DB) | `[]` | Keep. Guards the empty `IN ()` edge case. |
| `includes a non-archived set and excludes an archived one` | same | `{1}` | Integration (DB) | `[1,2,999]` | Keep. |
| `excludes a non-archived set that has an archived component` | same | `{1}` | Integration (DB) | | Keep. |
| `excludes a non-archived set that has no components at all` | same | `{1}` | Integration (DB) | | Keep. |
| `passes plain item entries through unchanged` | `resolveEntriesToItemQuantities` | same rows | Integration (DB) | | Keep. |
| `expands a set entry into its components, multiplying by the set quantity` | same | 3, 6 | Integration (DB) | set × 3 | Keep. |
| `merges a direct item entry with the same item pulled in via a set` | same | 7 | Integration (DB) | | Keep. |
| `returns [] for an empty input` | same | `[]` | Integration (DB) | | Keep. |
| `contributes nothing for a set that no longer has any components` | same | `[]` | Integration (DB) | | Keep. |
| `groups components sharing an identical attribute-key signature into one table, dropping all-blank columns` | `getSetComponentDisplayBulk` | 1 table | Integration (DB) | | Keep. |
| `renders a lone component … as a plain line` | same | 1 line | Integration (DB) | | Keep. |
| `falls back to the item's own internal name only for an unassigned component` | same | a line with the internal name | Integration (DB) | | Keep. |
| `returns [] for a set with no components` | same | `[]` | Integration (DB) | | Keep. |
| `returns an empty map for an empty input` | same | empty `Map` | Integration (DB) | | Keep. |
| `getSetComponentDisplay` › `matches the bulk result for set %i` (4 cases) **(Refactored)** | `getSetComponentDisplay` | the same as bulk | Integration (DB) | sets 3 (table), 4 (line), 5 (no product), 2 (empty) | Keep. Previously one test that re-typed the bulk fixture for set 3 only. It now checks that the wrapper agrees with the bulk function for every display shape. |
| `returns [] for a set id that does not exist` **(Refactored)** | same | `[]` | Integration (DB) | 999 | New case: the wrapper's `?? []` fallback was never run before. |

#### `src/lib/__tests__/availabilityCalendar.test.ts`

| Test | Function | Expected codomain | Type | Inputs | Evaluation |
|---|---|---|---|---|---|
| `returns four weeks per non-archived variant, starting today` | `getProductVariantCalendars` | keys `[item-1,item-2,set-1]`; daily counts | Integration (DB) | today pinned to 2026-03-10; 1 booking | Keep. Feeds the per-variant availability calendar on the product page; the archived variant is excluded. |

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

| Test | Function | Expected codomain | Inputs | Evaluation |
|---|---|---|---|---|
| `parses item and set entries` | `parseCartEntries` | 2 entries | | Keep. |
| `accepts an empty array` | same | `[]` | `'[]'` | Keep. |
| `rejects %s` (23 cases) | same | `null` | empty, malformed, non-array, wrong types, `__proto__`, zero/negative/fractional/huge quantity, unsafe id, duplicate | Keep. Security: the cookie is controlled by the client. |
| `toCartEntries applies the same rules to an already-parsed value` | `toCartEntries` | entries; `null` | | Keep. |
| `keeps an item and a set sharing an id apart` | `entryKey` | `item:1`, `set:1` | | Keep. |
| `accepts a randomUUID-style id and rejects anything else` | `isCartId` | `{true,false}` | upper-case, `'abc'`, `undefined`, `42` | Keep. |
| `ignores line order` | `sameEntries` | `true` | reversed | Keep. |
| `notices a changed quantity, an added line, or a removed line` | same | `false` | | Keep. |
| `does not treat an item and a set sharing an id as the same line` | same | `false` | | Keep. |
| `treats a different cart id as a different cart even with the same lines` | `sameSnapshot` | `true`, `false` | | Keep. Stops an old checkout form from ordering a newer cart. |

#### `src/lib/__tests__/cart.test.ts`

| Test | Function | Expected codomain | Type | Inputs | Evaluation |
|---|---|---|---|---|---|
| `parses { id, entries }` | `parseCartCookie` | cart | Unit | | Keep. |
| `parses a cart without an id (wiped after an order)` | same | `{id:null, entries:[]}` | Unit | | Keep. |
| `rejects %s` (13 cases) | same | `null` | Unit | old format, a bad id, an unknown field, one bad line… | Keep. |
| `reads a missing cookie as an empty cart without an id` | `getCart` | empty cart | Unit (fakes) | | Keep. |
| `reads a malformed cookie as an empty cart` | `getCart` | `entries: []` | Unit (fakes) | | Keep. |
| `round-trips a cart through the cookie` | `setCart`/`getCart` | the same cart | Unit (fakes) | | Keep. |
| `adds new item and set entries, keeping them apart when they share an id` | `addToCart` | 2 entries | Unit (fakes) | | Keep. |
| `increments an existing line rather than duplicating it` | same | qty 5 | Unit (fakes) | 3 + 2 | Keep. |
| `gives a cart without an id a fresh one, then keeps it across additions` | same | a stable UUID | Unit (fakes) | | Keep. |
| `replaces a malformed cookie with a valid cart` | same | 1 entry | Unit (fakes) | | Keep. |
| `sets quantities outright, adds missing lines and removes lines set to 0 or below` | `setCartQuantities` | the resulting cart | Unit (fakes) | 5, 0, −2, a new line | Keep. |
| `gives a cart without an id a fresh one` | same | a UUID | Unit (fakes) | | Keep. |
| `removing a line that is not in the cart is a no-op` | same | unchanged | Unit (fakes) | | Keep. |
| `a wiped cart gets a new id on its next write, never the ordered one again` | `wipeCart`, `addToCart` | a new UUID ≠ the old one; only the new line | Unit (fakes) | | Keep. Also shows the wipe emptied the cart. |
| `returns [] for no entries` | `getCartLines` | `[]` | Integration (DB) | | Keep. |
| `joins an item entry against items/products for display` | same | the full line | Integration (DB) | | Keep. |
| `falls back to the product thumbnail when the item has no image of its own` | same | the thumbnail URL | Integration (DB) | | Keep. |
| `drops %s` (7 cases) | same | `[]` | Integration (DB) | missing, archived or unpublished items and sets; an empty set; a set with an archived component | Keep. The cart must never show a line that checkout would drop. |
| `sorts attributes by sortOrder, not by insertion/query order` | same | `[Length, Color]` | Integration (DB) | | Keep. |
| `joins a set entry against sets/products for display, with resolved children` | same | a set line | Integration (DB) | | Keep. |
| `preserves cart order when items and sets are mixed` | same | the input order | Integration (DB) | | Keep. |
| `returns the shown lines and a snapshot of exactly those lines under the cookie id` | `loadCart` | 2 entries / 2 lines | Integration (DB) | an archived item in the cookie | Keep. |
| `returns an empty, id-less snapshot for a malformed cookie instead of throwing` | same | empty | Integration (DB) | `'{}'` | Keep. |

#### `src/lib/__tests__/cartRoutes.test.ts` (Route plus Integration (DB); today pinned to 2025-12-01)

| Test | Function | Expected codomain | Inputs | Evaluation |
|---|---|---|---|---|
| `orders the confirmed cart, then wipes the cookie (no lines, no id)` | `/api/orders/create` | 303 to success; cookie `{id:null,entries:[]}` | | Keep. The happy path end to end. |
| `wipes a cookie that still holds an ordered cart id…` | same | the same success redirect; the next cart gets a new id | | Keep. |
| `doesn't wipe a newer cart when an old checkout form is resubmitted` | same | the cookie is unchanged | | Keep. |
| `sends a resubmitted checkout to the order it already created, without a second order` | same | the same redirect; 1 order | sequential resubmit | Keep. Idempotency. |
| `creates one order when the same checkout is submitted twice at once` | same | 1 order | 2 concurrent submits | Keep. Race condition; this is different from the sequential case. |
| `rejects a confirmed cart that no longer matches the cookie` | same | `error=cart_changed`; no order | | Keep. |
| `rejects the right lines under a different cart id` | same | `cart_changed` | | Keep. |
| `rejects a line the confirm page could not have shown (archived item)` | same | `cart_changed` | | Keep. |
| `fails with order_failed for %s` (3 cases) | same | `order_failed` | a missing or malformed cart id; malformed entries | Keep. |
| `doesn't send another member to an order placed from a cart id they posted` | same | `cart_changed` | member-2 | Keep. Security: no information leaks across members. |
| `keeps the cart (and its id) when the order fails, so the member can retry` | same | `unavailable`; the cart is kept | stock 1 | Keep. |
| `requires a signed-in member` | same | 401 | no user | Keep. |
| `applies every changed quantity in one go, 0 removing a line, and keeps the cart id` | `/api/cart/update-all` | 204 | | Keep. |
| `doesn't let an unchanged line for a since-archived item block the rest` | same | 204 | | Keep. |
| `rejects %s and changes nothing` (3 cases) | same | 404, 404, 400 | | Keep. |
| `isCartEntryAvailable` › `%s → %s` (6 cases) | `isCartEntryAvailable` | `{true,false}` | live, archived, unpublished, missing | Keep. |

#### `src/components/cart/__tests__/cartView.test.ts` (DOM, happy-dom)

| Test | Function | Expected codomain | Inputs | Evaluation |
|---|---|---|---|---|
| `fills the hidden snapshot fields from the rendered cart` | `getCartView` | hidden fields | | Keep. |
| `swaps the next button for "Update cart" while a quantity has unsaved changes` | same | visibility toggles | edit, then revert | Keep. |
| `"Update cart" saves every quantity, then shows the saved cart and announces it` | same | POST body; re-render; event | | Keep. |
| `shows a notice when the update is rejected, with the cart as it is` | same | notice; the old quantity | 404 | Keep. |
| `saves unsaved quantity edits and stays when the form is submitted anyway` | same | no submit; saved | Enter pressed in another field | Keep. |
| `submits the form when the cart is unchanged — only once, however often it is clicked` | same | `submit` called once | 3 clicks | Keep. Stops double orders. |
| `stays on the page and shows the new cart when it changed elsewhere` | same | no submit; 2 rows | | Keep. |
| `treats a new cart id (the cart was ordered meanwhile) as a change` | same | no submit | | Keep. |
| `moves on anyway when the check itself fails (the server re-checks)` | same | submit once | fetch rejects | Keep. |
| `follows a next link only after the check passes` | same | `location.assign` | link mode | Keep. |
| read-only › `never adopts a changed cart…` | same | no submit; the reviewed snapshot is kept | | Keep. The confirm step must order exactly what the member reviewed. |
| read-only › `submits when the cart is still the reviewed one` | same | submit once | | Keep. |
| read-only › `flags (without re-rendering) a change made in the sidebar on the same page` | same | notice; quantity unchanged | | Keep. |
| `an editable view shows the new cart after a change elsewhere on the page` | same | re-rendered with qty 3 | | Keep. |
| `accepts a cart without an id (wiped after an order) and shows it as empty` | `reload` | empty state | | Keep. |
| `hides the next button and "Empty cart" for an empty cart` | `getCartView` | hidden | 0 entries | Keep. |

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

#### `src/lib/__tests__/availability.test.ts` (Integration (DB), with today passed in explicitly as 2026-03-10, except the Unit rows)

| Test | Function | Expected codomain | Inputs | Evaluation |
|---|---|---|---|---|
| `subtracts each order on exactly the days of its range` | `getDailyAvailability` | `[3,3,3,2,2,1,3,3,4]` | 3 overlapping orders | Keep. The core availability maths; it also shows that a partially handed-out line counts its retrieved quantity. |
| `extends an overdue active order one week at a time until it covers today` | `getDailyAvailability`, `getClaims` | daily arrays; claim counts | today = 4th, 5th, 6th, 10th, 12th, 13th | Keep. Regression test for #311. |
| `ignores returned and rejected orders, and can exclude one order` | `getDailyAvailability` | `[4,4]`, `[4,4,3]` | `excludeOrderId` | Keep. |
| `returns zero stock for unknown items` | same | `[0,0]` | id 999 | Keep. |
| `returns empty arrays for zero or negative day counts` | same | `[]` | 0, −3 | Keep. Lower bound. |
| `uses a pre-fetched stock map instead of looking stock up` | same | `[10,10]` | | Keep. |
| `is the minimum over every day of the range` | `getAvailableForRange` | 1, 1 | | Keep. |
| `reports nothing available for a reversed range` | same | 0, 0 (not `Infinity`) | | Keep. Edge case. |
| `counts only units handed out on active orders, whatever their dates` | `getHandedOut`, `getRealAvailability` | maps | | Keep. |
| `clamps claims that start before or end after the window` | `occupiedByDay` | `[2,2,0]` | Unit | Keep. |
| `is limited by the scarcest component per day` | `setDailyAvailability` | `[2,1,0]`, `[0,0,0]` | Unit | Keep. |
| `keeps toDate for orders that are not overdue or not active` | `effectiveEnd` | `toDate` | Unit | Keep. |
| `extends in whole weeks to the first boundary strictly after today` | same | `+7`, `+14`, `+21` | Unit; days overdue 1, 6, 7, 8, 13, 14 | Keep. Exact week boundaries. |
| `always ends after today once overdue` | same | `> today` | Property; overdue days 1..60 | Keep. Invariant for #311. |
| `still blocks a booking starting tomorrow when exactly 7 days overdue` | `getClaims`, `getAvailableForRange`, `getReservationAvailability` | 1 claim; 0 available; `available:false` | fake clock | Keep. #311 through the reservation path. |
| `still blocks a booking starting tomorrow when exactly 14 days overdue` | `getAvailableForRange` | 0, then 1 | | Keep. |

#### `src/lib/__tests__/reservation.test.ts` (Integration (DB); today pinned to 2025-12-01)

| Test | Function | Expected codomain | Inputs | Evaluation |
|---|---|---|---|---|
| `accepts a well-formed range where from <= to` | `isValidDateRange` | `true` | a range; a single day | Keep. |
| `rejects a reversed range, missing ends, or malformed dates` | same | `false` | | Keep. |
| `rejects a from date before today` | same | `false` | yesterday | Keep. |
| `accepts a from date of exactly today` | same | `true` | today | Keep. Boundary. |
| `accepts a range exactly at the max rental duration (14 inclusive days)` | same | `true` | 14 days | Keep. Boundary. |
| `rejects a range one day past the max rental duration` | same | `false` | 15 days | Keep. Boundary. |
| `reports unavailable when the requested quantity exceeds stock minus the overlapping reservation` | `getReservationAvailability` | `available:false, peakReserved:1` | qty 2 of stock 2 with 1 held | Keep. |
| `reports available for the same item/range at a lower requested quantity` | same | `true` | qty 1 | Keep. The other side of the boundary. |
| `reports available when the requested range does not overlap` | same | `true`, peak 0 | | Keep. |
| `reports unavailable for a reversed (empty) range` | same | `false` | | Keep. |
| `is unaffected by another item entirely` | same | `true`, peak 0 | | Keep. |
| `does not sum two back-to-back, non-overlapping reservations…` | same | peak 1 | adjacent ranges | Keep. Regression for the tie-break bug. |
| `counts a scheduled (moderator-accepted) order toward peak demand` | same | peak 3, `false` | | Keep. |
| `reports a plain item line available/unavailable the same as getReservationAvailability` | `getCartLineAvailability` | `{false}`, `{true}` | | Keep. |
| `reports a set line unavailable when any one of its components is` | same | `false` | | Keep. |
| `reports a set line available when every one of its components is` | same | `true` | | Keep. |
| `merges demand for a component shared by two different lines before checking either` | same | both `false` | | Keep. Without it the shop could overbook. |

#### `src/lib/__tests__/reservationStatus.test.ts` (Unit)

| Test | Function | Expected codomain | Inputs | Evaluation |
|---|---|---|---|---|
| `asks for dates when none are selected` | `deriveReservationStatus` | `no-dates` | | Keep. |
| `has its own too-long state, not the fetch error…` | same | `too-long`; `loading` at exactly the max | 20 vs 14; 14 vs 14 | Keep. Boundary. |
| `keeps submit disabled while the check is in flight` | same | `loading` | | Keep. |
| `shows an error and keeps submit disabled when the fetch fails` | same | `error` | | Keep. |
| `has an explicit none-available state…` | same | `none-available` | | Keep. |
| `blocks submit when only some lines are available (orders are never split)` | same | `some-unavailable` | | Keep. |
| `enables submit when every line is available` | same | `all-available`, the full view | | Keep. |

Together these 7 tests reach every value of `ReservationStatus`.

#### `src/lib/__tests__/dates.test.ts` (Unit)

| Test | Function | Expected codomain | Inputs | Evaluation |
|---|---|---|---|---|
| `reads the Oslo wall clock (CEST in summer, CET in winter), 24h, crossing midnight` | `nowInOslo` | `{date,time}` | summer, winter, 22:30Z | Keep. DST. |
| `accepts real dates, including leap day` | `isIsoDate` | `true` | 2028-02-29 | Keep. |
| `rejects malformed and impossible dates` | same | `false` | 02-31, 2027-02-29, month 13, no zero padding, `''` | Keep. Also covers `pickupDays.isValidDateString` (an alias). |
| `crosses month and year boundaries` | `addDaysIso` | dates | ±1 at month and year ends, +7 | Keep. |
| `counts both ends` | `daysInclusive` | 1, 3, 3 (across DST) | | Keep. |
| `formats bare dates with a fixed locale` | `formatDateDisplay` | nb-NO strings | with and without weekday | Keep. |
| `formats date-times in Europe/Oslo regardless of host timezone` | `formatDateTimeDisplay` | nb-NO | summer, winter | Keep. |
| `formats dd/mm/yy as the date reads in Oslo` | `formatDateDdMmYy` | `20/09/26`, `13/10/26` | 23:30Z | Keep. |
| `formats a bare YYYY-MM-DD date as dd/mm/yy` | `formatIsoDateDdMmYy` | strings | | Keep. |

#### `src/lib/__tests__/pickupDays.test.ts` (Integration (DB), tables cleared before each test; `isValidTimeString` is Unit)

| Test | Function | Expected codomain | Inputs | Evaluation |
|---|---|---|---|---|
| `accepts HH:MM 24h and rejects everything else` | `isValidTimeString` | `{true,false}` | 00:00, 23:59, 24:00, `9:00`, `''` | Keep. Boundaries. |
| `creating then listing round-trips, sorted ascending by date` | `createSingleDays` | sorted dates | | Keep. |
| `silently drops a malformed date rather than throwing` | same | `undefined`; nothing stored | | Keep. |
| `re-submitting the exact same date and time for the same moderator does not duplicate` | same | 1 row | | Keep. |
| `a moderator can offer more than one time window on the same date` | same | 2 rows | | Keep. |
| `two different moderators can each offer the same date` | same | 2 rows | | Keep. |
| `upcoming pickup windows excludes dates before the given floor` | `getUpcomingPickupWindows` | `['2026-09-15']` | | Keep. |
| `pickup windows carry time and place, are deduplicated, and sorted by start time` | `getUpcomingPickupWindows`, `getPickupWindowsForDate`, `getOrderPickupWindows` | windows; `[]`; `undefined` for active, returned and rejected | | Keep. |
| `upcoming pickup windows drop today's windows that have already ended` | `getUpcomingPickupWindows` | | time 14:00, 20:00 | Keep. |
| `a moderator can only delete their own single day` | `deleteSingleDay` | `false`, then `true` | | Keep. Authorisation. |
| `generates one pickup_days row per matching weekday in range, kind "recurring"` | `createRecurringRule` | 3 Mondays | | Keep. |
| `a range with no matching weekday still creates the rule with zero generated days` | same | rule id > 0; 0 days | | Keep. |
| `deleting a rule cascades to its generated days` | `deleteRecurringRule` | `true`; 0 rows | | Keep. |
| `deleting an unknown rule id returns false` | same | `false` | | Keep. |
| `upcoming pickup windows includes both kinds, deduplicated` | `getUpcomingPickupWindows` | 1 date | | Keep. |

#### `src/lib/__tests__/pickupDayKinds.test.ts` (Unit)

| Test | Function | Expected codomain | Inputs | Evaluation |
|---|---|---|---|---|
| `maps rows to recurring/mine/other, recurring beating mine beating other` | `buildPickupDayKinds` | all 3 kinds | 7 rows; precedence checked in both orders | Keep. |
| `matches server date keys for Cally UTC-midnight dates, across both DST switches` | `pickupDayPartsFor` | the kinds | 2026-03-29, 2026-10-25 | Keep. DST regression. |
| `returns no part for days without a pickup day, including neighbours` | same | `''` | ±1 day | Keep. |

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

| Test | Function | Expected codomain | Type | Inputs | Evaluation |
|---|---|---|---|---|---|
| `gives a %s a valid code ending in %s, with no 0/O or 1/I in its random part` (4 cases) **(Refactored)** | `generateOrderCode`, `isOrderCodeFormat` | valid codes ending A, B, I or M | Property, 50 samples per role | all 4 roles | Keep. Members read the code aloud to moderators, so ambiguous characters cause mistakes. This replaces 4 copy-pasted suffix tests, a single-sample format test, an ambiguous-character test that only checked members, and an "accepts every generated code" loop. Each role now gets all three checks. |
| `rejects %j` (9 cases) | `isOrderCodeFormat` | `false` | Unit | too short or long, lower case, a bad role letter, an excluded digit or letter, wrong order, `#`, `''` | Keep. This gates the order-notice cookie and lookups. |

#### `src/lib/__tests__/orderStatus.test.ts` (Unit)

| Test | Function | Expected codomain | Inputs | Evaluation |
|---|---|---|---|---|
| `ORDER_STATUSES matches the schema enum` | constant | equal to the schema enum | | Keep. Catches drift between the code and the schema. |
| `only requested, scheduled and active orders hold stock (a cancelled one frees it)` **(Refactored)** | `RESERVING_STATUSES` | the exact list | | Keep. A cancellation frees stock (#371). The two redundant assertions, which the exact-list check already implied, were dropped. |
| `isOrderStatus validates` | `isOrderStatus` | `{true,false}` | `'scheduled'`, `'nope'`, `null` | Keep. |
| `a %s order` › `offers the member: %s` (6 cases) **(Refactored)** | `memberOrderAction` | `'delete'`, `'cancel'`, `null` | every status | Keep. Decides which button a member sees. |
| `a %s order` › `pick-up pending: %s` (6 cases) **(Refactored)** | `isPickupPending` | `{true,false}` | every status | New. `isPickupPending` was never tested; it decides whether the order page shows pick-up time and place. |
| `the status table covers every order status` **(Refactored)** | constant | equal | | New. A status added later can't be silently left out of the table. |

#### `src/lib/__tests__/orderNotice.test.ts` (Unit (fakes))

| Test | Function | Expected codomain | Inputs | Evaluation |
|---|---|---|---|---|
| `round-trips a %s notice once, then is gone` (2 cases) **(Refactored)** | `setOrderNotice`, `takeOrderNotice` | the notice, then `null` | `deleted`, `cancelled` | Keep. Previously only `cancelled` was tested, although the delete route sets `deleted`. |
| `returns null with no cookie` | `takeOrderNotice` | `null` | | Keep. |
| `ignores and clears a malformed value` | same | `null`; the cookie is deleted | a bad code; an unknown kind | Keep. Security: no crafted notices. |

#### `src/lib/__tests__/orderItemView.test.ts` (Unit)

| Test | Function | Expected codomain | Inputs | Evaluation |
|---|---|---|---|---|
| `shows the product title, sorted variant values, item image and quantity` | `toOrderItemView` | the full view | | Keep. |
| `falls back to the product's thumbnail, then no image` **(Refactored)** | same | `'/product.jpg'`; `null` | an item without an image; a product without a thumbnail | Keep. The name promised a "then no image" case, but the test only asserted the first fallback; the second is now asserted too. |
| `falls back to the item name and no link when the item has no product` | same | `href: null` | | Keep. |

#### `src/lib/__tests__/orders.test.ts` (Integration (DB); today pinned to 2025-12-01; one fixture DB per file)

| Test | Function | Expected codomain | Inputs | Evaluation |
|---|---|---|---|---|
| `creates a requested order for the member's cart, coded with the member's role letter` **(Refactored)** | `createOrder` | `{ok:true}`; a valid code ending in `M`; a persisted row with status `requested`, the dates, and 1 line of qty 2 | item B × 2 | Keep. Previously it only matched the code against a regex. Other `createOrder` tests already check the stored lines (the second pass confirmed a wrong stored quantity was caught before too), so the gain is mainly that the happy-path test now checks its own result. |
| `persists disclaimer acceptance as a timestamp on the order` | same | a `Date` | `disclaimerAccepted:true` | Keep. |
| `fails with user_not_found…` | same | `user_not_found` | an unknown user | Keep. |
| `resolves a set entry into its component items at checkout` | same | B×2, C×2 | set × 2 | Keep. |
| `merges a direct item entry with the same item pulled in via a set…` | same | B 2, C 1 | | Keep. |
| `drops a set entry whole when one of its components is archived…` | same | only B | | Keep. |
| `rejects with empty_cart when the only entry is a set whose sole component is archived` | same | `empty_cart` | | Keep. |
| `stores the cart id on the order` | `createOrder`, `findOrderCodeForCart` | the id; the code | | Keep. |
| `does not create a second order for the same cart, and points at the first one` | `createOrder` | `already_ordered` + code | | Keep. |
| `doesn't reveal another member's order placed from the same cart id` | same | `already_ordered`, `orderCode: null` | | Keep. Security. |
| `rejects the whole order, creating nothing, when one of several items is unavailable` | same | `unavailable [A]`; order count unchanged | A (booked) + B | Keep. Orders are never split. |
| `deletes a requested order owned by the caller, cascading its orderItems` | `deleteOrder` | `{ok:true}`; the row and its lines are gone | | Keep. |
| `rejects deleting an order owned by someone else…` | same | `not_found` | | Keep. Security. |
| `rejects deleting a %s order and keeps it` (5 cases) **(Refactored)** | same | `not_deletable` + status | scheduled, active, returned, rejected, cancelled | Keep. Previously 2 tests (scheduled, active); now every status past `requested`. |
| `soft-cancels a scheduled order owned by the caller…` | `cancelOrder` | `{ok:true}`; `cancelled`; lines kept | | Keep. |
| `rejects cancelling an order owned by someone else…` | same | `not_found` | another member's order; a missing code | Keep. Security. |
| `rejects cancelling a requested order — that one is deleted instead` | same | `not_cancellable` | | Keep. |
| `rejects cancelling an active order and leaves it untouched` | same | `not_cancellable` | | Keep. |
| `is not repeatable: a second cancel reports not_cancellable` | same | `not_cancellable`, status `cancelled` | | Keep. |
| `frees the stock: a cancelled order stops holding availability` | `cancelOrder`, `createOrder` | `unavailable`, then `ok` | stock 1 | Keep. This is #371's main promise; it also covers the plain `unavailable` case. |
| `reschedules a requested order to new, available dates` | `rescheduleOrder` | `{ok:true}` + dates | | Keep. |
| `excludes the order's own current reservation from the availability check` | same | ok | an overlap with itself | Keep. |
| `rejects rescheduling into a range another order already holds the item for` | same | `unavailable` | | Keep. |
| `rejects a reschedule range longer than the max rental duration` | same | `invalid_dates` | 21 days | Keep. |
| `rejects rescheduling a %s order and keeps its dates` (5 cases) **(Refactored)** | same | `not_modifiable` + status; dates unchanged | every status past `requested` | Keep. Previously 2 tests (active, scheduled), and only one of them checked that the dates were left alone. |
| `rejects rescheduling an order owned by someone else…` | same | `not_found` | | Keep. Security. |
| `returns the member's own order with its items` | `getMemberOrder` | an order with items | | Keep. |
| `returns undefined for another member's order, same as a nonexistent one` | same | `undefined` | another member's order, a missing code, `''` | Keep. Security. |
| `lists only the member's own orders, without a customer name` | `getMemberOrderRows` | rows; no `customerName` | | Keep. Privacy. |
| `returns an empty list for a member with no orders` | same | `[]` | | Keep. |

#### `src/lib/__tests__/moderatorOrders.test.ts` (Integration (DB); clock pinned to 2026-05-01)

| Test | Function | Expected codomain | Inputs | Evaluation |
|---|---|---|---|---|
| `flags an archived item as archived` | `getOrderDetail` | `archived:true` | | Keep. |
| `flags an item whose assigned product is not published as archived` | same | `archived:true` | | Keep. |
| `flags an item fully booked by another order over the same range as doubleBooked` | same | `doubleBooked:true` | | Keep. |
| `counts a partially handed-out line by its retrieved quantity…` | same | `doubleBooked:false` | | Keep. |
| `flags neither for an available, published, non-competing item` **(Refactored)** | same | both `false` | its own range, 2026-10-01..03 | Keep. Second pass: it shared `seedOrder`'s default dates with other tests that book the same item, so in 14 of 20 random orders that item really was double-booked and the test failed. It now uses dates no other test books. |
| `returns the order id for an existing code` | `getOrderIdByCode` | the id | | Keep. |
| `returns null for a code that does not exist` | same | `null` | | Keep. |
| `accepts a pending order, setting acceptedAt and status to scheduled` | `acceptOrder` | `{ok:true}` | | Keep. |
| `fails with not_pending_review for an order that is already accepted` | same | error | | Keep. |
| `fails with not_pending_review for an order that is already rejected` | same | error | | Keep. |
| `fails with blank_reason for an empty reason` | `rejectOrder` | `blank_reason` | `'   '` | Keep. |
| `rejects a pending order with a reason` | same | `{ok:true}`; status and reason stored | | Keep. |
| `fails with not_pending_review when already reviewed` | same | error | | Keep. |
| `activates the order once every line matches its target` | `confirmRetrieval` | `active`; retrieved 3 | | Keep. |
| `supports a reduced quantity for a flagged/adjusted line` **(Refactored)** | same | `{ok:true}`; `active`; retrieved 0 | qty 0 | Keep. Previously it only asserted `{ok:true}`, so a hand-out that wasn't recorded would still have passed. |
| `fails with not_acceptable when the order has not been accepted yet` | same | error | | Keep. |
| `fails with quantity_exceeds_requested…` | same | error | 2 > 1 | Keep. |
| `fails with moderator_not_found…` | same | error | | Keep. |
| `marks an active order as returned` | `markReturned` | `{ok:true}`; `returnedByUserId` set | | Keep. |
| `fails with not_active for a requested order` | same | error | | Keep. |
| `fails with moderator_not_found…` | same | error | | Keep. |
| `warns when a later order needs this order's item back on time` | `getFollowingRentalWorries` | 1 warning | | Keep. |
| `counts a later partially handed-out order by its retrieved quantity` | same | `[]` | | Keep. |
| `returns no warnings when no later order is affected` | same | `[]` | | Keep. |
| `lists every member's orders, filtered by status when given` | `getAllOrderRows` | filtered rows | | Keep. |

#### `src/pages/api/moderator/__tests__/retrieve.test.ts` (Route, with `getOrderIdByCode` mocked)

| Test | Function | Expected codomain | Inputs | Evaluation |
|---|---|---|---|---|
| `returns 403 for a member (requireModerator gate)` | `POST` | 403; no lookup | a member | Keep. |
| `redirects back to the form with error=not_found when the code matches no order` | same | 303 to `?error=not_found` | | Keep. |
| `redirects to the order hub on a successful lookup` | same | 303 to `/moderator/retrieve/42`; code upper-cased | `'ab12cd'` | Keep. |
| `strips a leading "#" and any whitespace before the lookup` | same | `'23ABM'` | `' #23 abm '` | Keep. Members often read the code out with the `#` in front. |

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

### Current tests: `src/lib/__tests__/messages.test.ts`

| Test | Function | Expected codomain | Type | Inputs | Evaluation |
|---|---|---|---|---|---|
| `creating then listing round-trips, newest first` | `createMessage`, `listMessages` | ordered rows | Integration (DB) | | Keep. |
| `trims content, and reports a blank message as not written` | `createMessage` | `true`, `false` | Integration (DB) | padded text; spaces only | Keep. |
| `deleting removes the message` | `deleteMessage` | `[]` | Integration (DB) | | Keep. The `beforeEach` cleanup also relies on deleting, but an explicit test is clearer. |
| `pinned messages sort before unpinned ones regardless of post order` | `pinMessage` | the pinned one first | Integration (DB) | | Keep. |
| `unpinning drops a message back into newest-first order` | `unpinMessage` | | Integration (DB) | | Keep. |
| `getMessageById returns the matching row, or undefined when there is none` | `getMessageById` | row; `undefined` | Integration (DB) | | Keep. |
| `keeps the first name and the initial of the next one` | `shortAuthorName` | `'John A.'`… | Unit | 2 names, 4 names, extra spaces | Keep. Privacy: the full name isn't shown on the board. |
| `returns a single name as is` | same | `'Cher'`, `''` | Unit | | Keep. |
| `lets an admin delete any message, anyone else only their own` | `canDeleteMessage` | `{true,false}` | Unit | admin, author, another user, signed out | Keep. Authorisation. |

Unit notes (messages with `unitId`) are tested in §3, `units.test.ts`.

### Removed

None.

---

## 8. Users and sign-in

### Functions

| Function | File | Return type | Bounds |
|---|---|---|---|
| `upsertSignedInUser(db, user)` | `src/lib/upsertUser.ts` | `Promise<void>` | never throws on an email collision; afterwards the signing-in id owns the email |

### Current tests: `src/lib/__tests__/upsertUser.test.ts` (Integration (DB), fresh DB per test)

| Test | Function | Expected codomain | Inputs | Evaluation |
|---|---|---|---|---|
| `inserts a new user` | `upsertSignedInUser` | the row | | Keep. |
| `updates name/email in place on a repeat sign-in with the same id` | same | 1 row, updated | | Keep. |
| `does not throw when a different id collides on an existing email, and moves the email onto the new sign-in` | same | 2 rows; the email has moved; the old name is kept | | Keep. Without it, sign-in would fail. |
| `does not throw when the signing-in user already has a row and a different existing user owns the incoming email` | same | 2 rows | | Keep. A different path through the code from the previous test (an update rather than an insert). |
| `keeps the stale row and its order history when two ids collide on an email` | same | 2 rows; order history untouched | the stale row has an order | Keep. Without it, a member's order history could be lost. |
| `treats a missing name as null` | same | `name: null` | | Keep. |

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

### Current tests: `src/lib/__tests__/http.test.ts` (Unit; gate helpers are in §1)

| Test | Function | Expected codomain | Inputs | Evaluation |
|---|---|---|---|---|
| `passes through a same-origin absolute path` | `safeRedirectTarget` | the path | | Keep. |
| `preserves query string and hash on a same-origin path` | same | the path | | Keep. |
| `falls back to /admin/items for a protocol-relative URL (open redirect)` | same | the fallback | `//evil.com/x` | Keep. Security. |
| `falls back to /admin/items for an absolute cross-origin URL` | same | the fallback | `https://evil.com` | Keep. Security. |
| `falls back to /admin/items for an absolute cross-origin URL with a matching-looking path` | same | the fallback | `https://evil.com/admin/items` | Keep. Security. |
| `falls back to /admin/items when redirectTo is missing` | same | the fallback | | Keep. |
| `falls back to /admin/items when redirectTo does not start with a slash` | same | the fallback | `admin/items` | Keep. |
| `falls back to /admin/items for a non-string redirectTo (e.g. a File)` | same | the fallback | a `File` | Keep. |
| `normalizes a non-canonical origin (trailing slash)` | same | the path | | Keep. |
| `normalizes an origin passed as a full URL with a path` | same | the path | | Keep. |
| `rejects the falsy-zero produced by Number(null) or Number("")` | `isPositiveInteger` | `false` | 0 | Keep. |
| `rejects negative numbers and non-integers` | same | `false` | −1, 1.5, `NaN` | Keep. |
| `accepts a positive integer` | same | `true` | 1, 42 | Keep. |
| `returns every field parsed as a number when all are positive integers` | `requirePositiveIntFields` | record | | Keep. |
| `returns null (not a partial object) when any one field is missing` | same | `null` | | Keep. |
| `returns null when any one field is zero, negative, or non-numeric` | same | `null` | | Keep. |
| `works with a subset of fields` | same | record | | Keep. |
| `returns the trimmed name and imageUrl` | `parseNamedEntityForm` | object | | Keep. |
| `returns a null imageUrl when it is missing or blank` | same | `imageUrl: null` | | Keep. |
| `returns null when the name is missing or blank` | same | `null` | | Keep. |
| `sets status 200 and a JSON Content-Type by default` | `json` | 200 | | Keep. |
| `uses the given status` | `json` | 201 | | Keep. |
| `jsonError wraps the code as { error } with the status` | `jsonError` | 400 | | Keep. |
| `appends ?error= to a plain path` | `redirectWithError` | string | | Keep. |
| `preserves an existing query string` | same | string | | Keep. |
| `replaces an existing error param and keeps the hash` | same | string | | Keep. |
| `url-encodes the code` | same | `a+b` | | Keep. |
| `parses a positive integer string` | `parseIdParam` | 42 | | Keep. |
| `returns null for %j` (10 cases) | same | `null` | `undefined`, `null`, `''`, `'0'`, `'-1'`, `'1.5'`, `'abc'`, `'12abc'`, `' 1'`, `'1e3'` | Keep. Strict URL id parsing. |
| `returns the parsed object` | `readJson` | object | | Keep. |
| `returns null for malformed JSON` | same | `null` | | Keep. |
| `returns null for an empty body` | same | `null` | | Keep. |
| `returns null for a literal null body` | same | `null` | | Keep. |
| `returns null for non-object JSON (array, number)` | same | `null` | | Keep. |

### Removed

None.

---

## 10. Database

### Current tests: `src/db/__tests__/migrations.test.ts`

| Test | Function | Expected codomain | Type | Inputs | Evaluation |
|---|---|---|---|---|---|
| `applies cleanly to a fresh db and creates every schema table` | drizzle `migrate` on `src/db/migrations` | every table from `schema.ts` exists | Smoke (Integration (FS)) | a temp SQLite file | Keep. Catches migrations that drift from the schema. Every Integration (DB) test depends on the same migrations, but this is the only one that checks *all* tables, including ones no other test touches. |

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


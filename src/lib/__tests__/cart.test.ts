import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { AstroCookies } from 'astro';
import { getCart, setCart, addToCart, updateCartQuantity, removeFromCart, getCartLines, parseCartEntries, subtractFromCart } from '../cart';

// getCartLines joins the cookie cart against the db (src/lib/cart.ts imports
// ../db/client, which itself opens a fixed `./data/rental.db` file that
// doesn't exist in a bare checkout/CI runner) — swap it here for a seeded
// in-memory sqlite db instead. The factory is self-contained (only dynamic
// imports + local variables) because vi.mock factories run once, lazily, the
// first time the mocked module is imported — before any outer-scope `let`
// declared later in this file would be initialized.
vi.mock('../../db/client', async () => {
  const { createTestDb, insertItems } = await import('../../db/testDb');
  const schema = await import('../../db/schema');

  const db = createTestDb();

  const [category] = await db.insert(schema.categories).values({ name: 'Ropes', slug: 'ropes' }).returning();
  const [product] = await db
    .insert(schema.products)
    .values({
      slug: 'test-rope',
      title: 'Test Rope',
      categoryId: category.id,
      status: 'published',
      thumbnailImageUrl: '/rope-thumb.jpg',
    })
    .returning();
  const [lengthKey] = await db
    .insert(schema.productAttributeKeys)
    .values({ productId: product.id, name: 'Length' })
    .returning();

  // Deterministic ids: these are the only rows ever inserted into `items` in
  // this fixture, and sqlite autoincrement counters start at 1 per table —
  // item60.id === 1, item70.id === 2, archivedItem.id === 3.
  await insertItems(db, { productId: product.id, slug: 'test-rope-60m', name: 'Test Rope 60m (internal)', imageUrl: '/rope-60.jpg', stockCount: 5 });
  await insertItems(db, { productId: product.id, slug: 'test-rope-70m', name: 'Test Rope 70m (internal)', stockCount: 2 });
  await insertItems(db, { slug: 'archived-rope', name: 'Archived Rope', stockCount: 3, archived: true });

  // item4.id === 4 — tied to a 'hidden' product, for asserting getCartLines
  // drops items whose product has been unpublished (not just archived items).
  const [hiddenProduct] = await db
    .insert(schema.products)
    .values({ slug: 'hidden-rope', title: 'Hidden Rope', categoryId: category.id, status: 'hidden' })
    .returning();
  await insertItems(db, { productId: hiddenProduct.id, slug: 'hidden-rope-item', name: 'Hidden Rope Item', stockCount: 4 });

  // item5.id === 5 — two attributes whose sortOrder (Length=0, Color=1) is
  // the reverse of insertion order below, for asserting getCartLines sorts
  // attributes by sortOrder rather than returning them in whatever order the
  // db/query happens to yield.
  const [colorKey] = await db
    .insert(schema.productAttributeKeys)
    .values({ productId: product.id, name: 'Color', sortOrder: 1 })
    .returning();
  await insertItems(db, { productId: product.id, slug: 'test-rope-80m', name: 'Test Rope 80m (internal)', stockCount: 6 });

  await db.insert(schema.itemAttributeValues).values([
    { itemId: 1, attributeId: lengthKey.id, value: '60m' },
    { itemId: 2, attributeId: lengthKey.id, value: '70m' },
    { itemId: 5, attributeId: colorKey.id, value: 'Red' },
    { itemId: 5, attributeId: lengthKey.id, value: '80m' },
  ]);

  // Kits — same autoincrement-per-table determinism as items above:
  // testKit.id === 1, archivedKit.id === 2, hiddenProductKit.id === 3.
  const [testKit] = await db
    .insert(schema.kits)
    .values({ productId: product.id, slug: 'test-kit', name: 'Test Kit (internal)', label: 'M' })
    .returning();
  await db.insert(schema.kitComponents).values([
    { kitId: testKit.id, itemId: 1, quantity: 1 },
    { kitId: testKit.id, itemId: 2, quantity: 2 },
  ]);
  await db.insert(schema.kits).values({ productId: product.id, slug: 'archived-kit', name: 'Archived Kit', archived: true });
  await db.insert(schema.kits).values({ productId: hiddenProduct.id, slug: 'hidden-product-kit', name: 'Hidden Product Kit' });
  // emptyKit.id === 4 (no components); archivedComponentKit.id === 5 (its
  // only component is the archived item 3) — both visible but unorderable.
  await db.insert(schema.kits).values({ productId: product.id, slug: 'empty-kit', name: 'Empty Kit' });
  const [archivedComponentKit] = await db
    .insert(schema.kits)
    .values({ productId: product.id, slug: 'archived-component-kit', name: 'Archived Component Kit' })
    .returning();
  await db.insert(schema.kitComponents).values({ kitId: archivedComponentKit.id, itemId: 3, quantity: 1 });

  return { db };
});

// Minimal fake of the AstroCookies surface cart.ts actually uses: `.get(name)`
// returning `{ value } | undefined`, and `.set(name, value, opts)`. Cast to
// AstroCookies at the call site rather than implementing Astro's much larger
// real interface.
function createFakeCookies() {
  const store = new Map<string, string>();
  return {
    get(name: string) {
      const value = store.get(name);
      return value === undefined ? undefined : { value };
    },
    set(name: string, value: string, _opts?: unknown) {
      store.set(name, value);
    },
  };
}

function asCookies(fake: ReturnType<typeof createFakeCookies>): AstroCookies {
  return fake as unknown as AstroCookies;
}

describe('cart', () => {
  let fake: ReturnType<typeof createFakeCookies>;
  let cookies: AstroCookies;

  beforeEach(() => {
    fake = createFakeCookies();
    cookies = asCookies(fake);
  });

  it('getCart returns [] when the cart cookie is missing', () => {
    expect(getCart(cookies)).toEqual([]);
  });

  it('getCart returns [] for an empty-string cookie value', () => {
    fake.set('cart', '');
    expect(getCart(cookies)).toEqual([]);
  });

  it('getCart returns [] and does not throw on malformed JSON', () => {
    fake.set('cart', '{not valid json');
    expect(getCart(cookies)).toEqual([]);
  });

  it('setCart followed by getCart round-trips the cart contents', () => {
    const cart = [
      { itemId: 1, quantity: 2 },
      { itemId: 5, quantity: 1 },
    ];
    setCart(cookies, cart);
    expect(getCart(cookies)).toEqual(cart);
  });

  it('addToCart adds a new item entry to an empty cart', () => {
    addToCart(cookies, { itemId: 42, quantity: 3 });
    expect(getCart(cookies)).toEqual([{ itemId: 42, quantity: 3 }]);
  });

  it('addToCart adds a new kit entry to an empty cart', () => {
    addToCart(cookies, { kitId: 1, quantity: 2 });
    expect(getCart(cookies)).toEqual([{ kitId: 1, quantity: 2 }]);
  });

  it('addToCart increments quantity for an existing itemId rather than duplicating it', () => {
    addToCart(cookies, { itemId: 42, quantity: 3 });
    addToCart(cookies, { itemId: 42, quantity: 2 });
    expect(getCart(cookies)).toEqual([{ itemId: 42, quantity: 5 }]);
  });

  it('addToCart increments quantity for an existing kitId rather than duplicating it', () => {
    addToCart(cookies, { kitId: 1, quantity: 1 });
    addToCart(cookies, { kitId: 1, quantity: 2 });
    expect(getCart(cookies)).toEqual([{ kitId: 1, quantity: 3 }]);
  });

  it('keeps an item entry and a kit entry with the same numeric id as separate lines', () => {
    addToCart(cookies, { itemId: 1, quantity: 1 });
    addToCart(cookies, { kitId: 1, quantity: 1 });
    expect(getCart(cookies)).toEqual([
      { itemId: 1, quantity: 1 },
      { kitId: 1, quantity: 1 },
    ]);
  });

  it('addToCart keeps separate entries for different itemIds', () => {
    addToCart(cookies, { itemId: 1, quantity: 1 });
    addToCart(cookies, { itemId: 2, quantity: 4 });
    addToCart(cookies, { itemId: 1, quantity: 1 });
    expect(getCart(cookies)).toEqual([
      { itemId: 1, quantity: 2 },
      { itemId: 2, quantity: 4 },
    ]);
  });

  it('setCart persists an empty cart', () => {
    addToCart(cookies, { itemId: 1, quantity: 1 });
    setCart(cookies, []);
    expect(getCart(cookies)).toEqual([]);
  });
});

describe('updateCartQuantity', () => {
  let fake: ReturnType<typeof createFakeCookies>;
  let cookies: AstroCookies;

  beforeEach(() => {
    fake = createFakeCookies();
    cookies = asCookies(fake);
  });

  it('sets the quantity for an existing item entry (not additive, unlike addToCart)', () => {
    addToCart(cookies, { itemId: 1, quantity: 2 });
    updateCartQuantity(cookies, { itemId: 1 }, 5);
    expect(getCart(cookies)).toEqual([{ itemId: 1, quantity: 5 }]);
  });

  it('sets the quantity for an existing kit entry', () => {
    addToCart(cookies, { kitId: 1, quantity: 2 });
    updateCartQuantity(cookies, { kitId: 1 }, 5);
    expect(getCart(cookies)).toEqual([{ kitId: 1, quantity: 5 }]);
  });

  it('adds a new item entry when it was not already in the cart', () => {
    updateCartQuantity(cookies, { itemId: 9 }, 4);
    expect(getCart(cookies)).toEqual([{ itemId: 9, quantity: 4 }]);
  });

  it('adds a new kit entry when it was not already in the cart', () => {
    updateCartQuantity(cookies, { kitId: 9 }, 4);
    expect(getCart(cookies)).toEqual([{ kitId: 9, quantity: 4 }]);
  });

  it('removes the line when quantity is set to 0', () => {
    addToCart(cookies, { itemId: 1, quantity: 2 });
    updateCartQuantity(cookies, { itemId: 1 }, 0);
    expect(getCart(cookies)).toEqual([]);
  });

  it('removes the line when quantity is negative', () => {
    addToCart(cookies, { itemId: 1, quantity: 2 });
    updateCartQuantity(cookies, { itemId: 1 }, -3);
    expect(getCart(cookies)).toEqual([]);
  });

  it('is a no-op removal when quantity is 0 for an item not in the cart', () => {
    updateCartQuantity(cookies, { itemId: 42 }, 0);
    expect(getCart(cookies)).toEqual([]);
  });

  it('leaves other entries untouched', () => {
    addToCart(cookies, { itemId: 1, quantity: 1 });
    addToCart(cookies, { itemId: 2, quantity: 1 });
    updateCartQuantity(cookies, { itemId: 1 }, 9);
    expect(getCart(cookies)).toEqual([
      { itemId: 1, quantity: 9 },
      { itemId: 2, quantity: 1 },
    ]);
  });
});

describe('removeFromCart', () => {
  let fake: ReturnType<typeof createFakeCookies>;
  let cookies: AstroCookies;

  beforeEach(() => {
    fake = createFakeCookies();
    cookies = asCookies(fake);
  });

  it('removes the matching item entry', () => {
    addToCart(cookies, { itemId: 1, quantity: 1 });
    addToCart(cookies, { itemId: 2, quantity: 1 });
    removeFromCart(cookies, { itemId: 1 });
    expect(getCart(cookies)).toEqual([{ itemId: 2, quantity: 1 }]);
  });

  it('removes the matching kit entry without touching an item entry sharing the same id', () => {
    addToCart(cookies, { itemId: 1, quantity: 1 });
    addToCart(cookies, { kitId: 1, quantity: 1 });
    removeFromCart(cookies, { kitId: 1 });
    expect(getCart(cookies)).toEqual([{ itemId: 1, quantity: 1 }]);
  });

  it('is a no-op when the item is not in the cart', () => {
    addToCart(cookies, { itemId: 1, quantity: 1 });
    removeFromCart(cookies, { itemId: 99 });
    expect(getCart(cookies)).toEqual([{ itemId: 1, quantity: 1 }]);
  });
});

describe('parseCartEntries', () => {
  it('parses item and kit entries', () => {
    expect(parseCartEntries('[{"itemId":1,"quantity":2},{"kitId":3,"quantity":1}]')).toEqual([
      { itemId: 1, quantity: 2 },
      { kitId: 3, quantity: 1 },
    ]);
  });

  it('accepts an empty array', () => {
    expect(parseCartEntries('[]')).toEqual([]);
  });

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
    ['both ids', '[{"itemId":1,"kitId":1,"quantity":1}]'],
    ['no id', '[{"quantity":1}]'],
    ['no quantity', '[{"itemId":1}]'],
    ['unknown field', '[{"itemId":1,"quantity":1,"extra":true}]'],
    ['__proto__ field', '[{"itemId":1,"quantity":1,"__proto__":{"kitId":1}}]'],
    ['zero quantity', '[{"itemId":1,"quantity":0}]'],
    ['negative quantity', '[{"itemId":1,"quantity":-2}]'],
    ['fractional quantity', '[{"itemId":1,"quantity":1.5}]'],
    ['string quantity', '[{"itemId":1,"quantity":"2"}]'],
    ['unsafe integer quantity', '[{"itemId":1,"quantity":1e300}]'],
    ['string id', '[{"itemId":"1","quantity":1}]'],
    ['negative id', '[{"kitId":-1,"quantity":1}]'],
    ['unsafe integer id', '[{"itemId":9007199254740993,"quantity":1}]'],
    ['duplicate line', '[{"itemId":1,"quantity":1},{"itemId":1,"quantity":2}]'],
  ])('rejects %s', (_label, raw) => {
    expect(parseCartEntries(raw)).toBeNull();
  });
});

describe('getCart with a malformed cookie', () => {
  let fake: ReturnType<typeof createFakeCookies>;
  let cookies: AstroCookies;

  beforeEach(() => {
    fake = createFakeCookies();
    cookies = asCookies(fake);
  });

  // Each of these used to reach callers as-is (only invalid JSON was caught)
  // and then 500 or produce an unorderable cart; the whole cookie is now
  // rejected instead.
  it.each([
    ['non-array', '{}'],
    ['JSON null', 'null'],
    ['null entry', '[null]'],
    ['string quantity', '[{"itemId":1,"quantity":"2"}]'],
    ['duplicate line', '[{"itemId":1,"quantity":1},{"itemId":1,"quantity":2}]'],
    ['one bad line among good ones', '[{"itemId":1,"quantity":1},{"itemId":2,"quantity":0}]'],
  ])('treats %s as an empty cart', (_label, raw) => {
    fake.set('cart', raw);
    expect(getCart(cookies)).toEqual([]);
  });

  it('getCartLines returns [] instead of throwing', async () => {
    fake.set('cart', '{}');
    expect(await getCartLines(cookies)).toEqual([]);
  });

  it('addToCart replaces the malformed cookie with a valid cart', () => {
    fake.set('cart', '[{"itemId":1,"quantity":"2"}]');
    addToCart(cookies, { itemId: 1, quantity: 1 });
    expect(getCart(cookies)).toEqual([{ itemId: 1, quantity: 1 }]);
  });
});

describe('subtractFromCart', () => {
  let cookies: AstroCookies;

  beforeEach(() => {
    cookies = asCookies(createFakeCookies());
  });

  it('removes ordered lines and keeps lines added since', () => {
    setCart(cookies, [
      { itemId: 1, quantity: 2 },
      { kitId: 1, quantity: 1 },
      { itemId: 2, quantity: 1 },
    ]);
    subtractFromCart(cookies, [
      { itemId: 1, quantity: 2 },
      { kitId: 1, quantity: 1 },
    ]);
    expect(getCart(cookies)).toEqual([{ itemId: 2, quantity: 1 }]);
  });

  it('keeps quantity added to an ordered line since', () => {
    setCart(cookies, [{ itemId: 1, quantity: 3 }]);
    subtractFromCart(cookies, [{ itemId: 1, quantity: 2 }]);
    expect(getCart(cookies)).toEqual([{ itemId: 1, quantity: 1 }]);
  });

  it('drops a line whose quantity was lowered since', () => {
    setCart(cookies, [{ itemId: 1, quantity: 1 }]);
    subtractFromCart(cookies, [{ itemId: 1, quantity: 2 }]);
    expect(getCart(cookies)).toEqual([]);
  });

  it('does not confuse an item and a kit sharing an id', () => {
    setCart(cookies, [
      { itemId: 1, quantity: 1 },
      { kitId: 1, quantity: 1 },
    ]);
    subtractFromCart(cookies, [{ kitId: 1, quantity: 1 }]);
    expect(getCart(cookies)).toEqual([{ itemId: 1, quantity: 1 }]);
  });
});

describe('getCartLines', () => {
  let fake: ReturnType<typeof createFakeCookies>;
  let cookies: AstroCookies;

  beforeEach(() => {
    fake = createFakeCookies();
    cookies = asCookies(fake);
  });

  it('returns [] for an empty cart', async () => {
    expect(await getCartLines(cookies)).toEqual([]);
  });

  it('joins a cookie item entry against items/products for display', async () => {
    setCart(cookies, [{ itemId: 1, quantity: 2 }]);
    expect(await getCartLines(cookies)).toEqual([
      {
        itemId: 1,
        productSlug: 'test-rope',
        productTitle: 'Test Rope',
        imageUrl: '/rope-60.jpg',
        quantity: 2,
        stockCount: 5,
        inStock: 5,
        attributes: [{ key: 'Length', value: '60m' }],
      },
    ]);
  });

  it('falls back to the product thumbnail when the item has no image of its own', async () => {
    setCart(cookies, [{ itemId: 2, quantity: 1 }]);
    const [result] = await getCartLines(cookies);
    expect(result).toMatchObject({ imageUrl: '/rope-thumb.jpg' });
  });

  it('drops entries for items that no longer exist', async () => {
    setCart(cookies, [{ itemId: 999, quantity: 1 }]);
    expect(await getCartLines(cookies)).toEqual([]);
  });

  it('drops entries for items that have since been archived', async () => {
    setCart(cookies, [{ itemId: 3, quantity: 1 }]);
    expect(await getCartLines(cookies)).toEqual([]);
  });

  it('drops entries whose product has since been unpublished', async () => {
    setCart(cookies, [{ itemId: 4, quantity: 1 }]);
    expect(await getCartLines(cookies)).toEqual([]);
  });

  it('sorts attributes by sortOrder, not by insertion/query order', async () => {
    setCart(cookies, [{ itemId: 5, quantity: 1 }]);
    const [result] = await getCartLines(cookies);
    expect(result).toMatchObject({
      attributes: [
        { key: 'Length', value: '80m' },
        { key: 'Color', value: 'Red' },
      ],
    });
  });

  it('preserves cart order across multiple item entries', async () => {
    setCart(cookies, [
      { itemId: 2, quantity: 1 },
      { itemId: 1, quantity: 3 },
    ]);
    const result = await getCartLines(cookies);
    expect(result.map((line) => ('itemId' in line ? line.itemId : undefined))).toEqual([2, 1]);
    expect(result.map((line) => line.quantity)).toEqual([1, 3]);
  });

  it('joins a cookie kit entry against kits/products for display, with resolved children', async () => {
    // testKit resolves to item 1 (stock 5, qty 1 per kit) and item 2 (stock
    // 2, qty 2 per kit) — the kit's own inStock/stockCount is capped by
    // item 2 (floor(2/2) = 1), not item 1 (floor(5/1) = 5).
    setCart(cookies, [{ kitId: 1, quantity: 1 }]);
    expect(await getCartLines(cookies)).toEqual([
      {
        kitId: 1,
        productSlug: 'test-rope',
        productTitle: 'Test Rope',
        imageUrl: '/rope-thumb.jpg',
        quantity: 1,
        stockCount: 1,
        inStock: 1,
        label: 'M',
        children: [
          { itemId: 1, productTitle: 'Test Rope', quantityPerKit: 1 },
          { itemId: 2, productTitle: 'Test Rope', quantityPerKit: 2 },
        ],
      },
    ]);
  });

  it('drops kit entries for kits that have since been archived', async () => {
    setCart(cookies, [{ kitId: 2, quantity: 1 }]);
    expect(await getCartLines(cookies)).toEqual([]);
  });

  it('drops kit entries whose product has since been unpublished', async () => {
    setCart(cookies, [{ kitId: 3, quantity: 1 }]);
    expect(await getCartLines(cookies)).toEqual([]);
  });

  it('reports a kit with no components as having nothing in stock', async () => {
    setCart(cookies, [{ kitId: 4, quantity: 1 }]);
    const [line] = await getCartLines(cookies);
    expect(line).toMatchObject({ kitId: 4, stockCount: 0, inStock: 0 });
  });

  it('reports a kit with an archived component as having nothing in stock', async () => {
    setCart(cookies, [{ kitId: 5, quantity: 1 }]);
    const [line] = await getCartLines(cookies);
    expect(line).toMatchObject({ kitId: 5, stockCount: 0, inStock: 0 });
  });

  it('preserves cart order when items and kits are mixed', async () => {
    setCart(cookies, [
      { itemId: 2, quantity: 1 },
      { kitId: 1, quantity: 2 },
    ]);
    const result = await getCartLines(cookies);
    expect(result).toHaveLength(2);
    expect('itemId' in result[0] && result[0].itemId).toBe(2);
    expect('kitId' in result[1] && result[1].kitId).toBe(1);
  });
});

import { describe, it, expect, vi } from 'vitest';
import { findRentable, isRentable } from '../rentable';

// findRentable queries the db — swap it for a seeded in-memory sqlite db,
// same pattern as sets.test.ts/orders.test.ts. Deterministic ids:
//   products: 1 published, 2 hidden
//   items: 1 rentable, 2 archived, 3 under the hidden product, 4 unassigned,
//          5 a component under the hidden product
//   sets: 1 rentable, 2 archived, 3 under the hidden product, 4 unassigned,
//         5 has an archived component, 6 has no components,
//         7 its only component's product is hidden (still rentable)
vi.mock('../../db/client', async () => {
	const schema = await import('../../db/schema');
	const { createTestDb, insertItems } = await import('../../db/testDb');
	const db = createTestDb();

	await db.insert(schema.products).values([
		{ slug: 'published', title: 'Published', status: 'published' },
		{ slug: 'hidden', title: 'Hidden', status: 'hidden' },
	]);
	await insertItems(db, [
		{ productId: 1, slug: 'item-1', name: 'Item 1' },
		{ productId: 1, slug: 'item-2', name: 'Item 2', archived: true },
		{ productId: 2, slug: 'item-3', name: 'Item 3' },
		{ slug: 'item-4', name: 'Item 4' },
		{ productId: 2, slug: 'item-5', name: 'Item 5' },
	]);

	await db.insert(schema.sets).values([
		{ productId: 1, slug: 'set-1', name: 'Set 1' },
		{ productId: 1, slug: 'set-2', name: 'Set 2', archived: true },
		{ productId: 2, slug: 'set-3', name: 'Set 3' },
		{ slug: 'set-4', name: 'Set 4' },
		{ productId: 1, slug: 'set-5', name: 'Set 5' },
		{ productId: 1, slug: 'set-6', name: 'Set 6' },
		{ productId: 1, slug: 'set-7', name: 'Set 7' },
	]);
	await db.insert(schema.setItems).values([
		{ setId: 1, itemId: 1 },
		{ setId: 2, itemId: 1 },
		{ setId: 3, itemId: 1 },
		{ setId: 4, itemId: 1 },
		{ setId: 5, itemId: 1 },
		{ setId: 5, itemId: 2 },
		{ setId: 7, itemId: 5 },
	]);

	return { db };
});

const published = { status: 'published' as const };
const hidden = { status: 'hidden' as const };

describe('isRentable', () => {
	it.each([
		['a live item under a published product', { kind: 'item', archived: false, product: published }, true],
		['an archived item', { kind: 'item', archived: true, product: published }, false],
		['an item under a hidden product', { kind: 'item', archived: false, product: hidden }, false],
		['an unassigned item', { kind: 'item', archived: false, product: null }, false],
		['a set with live components', { kind: 'set', archived: false, product: published, components: [{ archived: false }] }, true],
		['an archived set', { kind: 'set', archived: true, product: published, components: [{ archived: false }] }, false],
		['a set under a hidden product', { kind: 'set', archived: false, product: hidden, components: [{ archived: false }] }, false],
		['an unassigned set', { kind: 'set', archived: false, product: null, components: [{ archived: false }] }, false],
		['a set with an archived component', { kind: 'set', archived: false, product: published, components: [{ archived: false }, { archived: true }] }, false],
		['a set with no components', { kind: 'set', archived: false, product: published, components: [] }, false],
	] as const)('%s → %s', (_label, candidate, expected) => {
		expect(isRentable(candidate)).toBe(expected);
	});
});

describe('findRentable', () => {
	it('returns an empty set for no refs', async () => {
		expect(await findRentable([])).toEqual(new Set());
	});

	it('keeps only rentable items, by entryKey', async () => {
		const refs = [1, 2, 3, 4, 999].map((itemId) => ({ itemId }));
		expect(await findRentable(refs)).toEqual(new Set(['item:1']));
	});

	it('keeps only rentable sets, by entryKey', async () => {
		const refs = [1, 2, 3, 4, 5, 6, 7, 999].map((setId) => ({ setId }));
		// Set 7's only component sits under a hidden product: components'
		// products are deliberately not checked.
		expect(await findRentable(refs)).toEqual(new Set(['set:1', 'set:7']));
	});

	it('keeps an item and a set sharing an id apart', async () => {
		expect(await findRentable([{ itemId: 2 }, { setId: 1 }])).toEqual(new Set(['set:1']));
	});
});

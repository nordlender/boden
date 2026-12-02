import { describe, it, expect, vi } from 'vitest';
import { getShopItems, getShopProductBySlug, getShopSets } from '../shop';

// The shop lists only rentable variants (rentable.ts's isRentable) — the
// same ones the cart accepts. Seeded in-memory db, same pattern as
// sets.test.ts. Deterministic ids:
//   products: 1 "kit" (published, sets), 2 "rope" (published, items),
//             3 "hidden" (hidden)
//   items: 1 rope, 2 archived rope, 3 under the hidden product, 4 archived part
//   sets: 1 ok (item 1), 2 with an archived component (items 1 + 4),
//         3 with no components
vi.mock('../../db/client', async () => {
	const schema = await import('../../db/schema');
	const { createTestDb, insertItems } = await import('../../db/testDb');
	const db = createTestDb();

	await db.insert(schema.products).values([
		{ slug: 'kit', title: 'Kit', status: 'published' },
		{ slug: 'rope', title: 'Rope', status: 'published' },
		{ slug: 'hidden', title: 'Hidden', status: 'hidden' },
	]);
	await insertItems(db, [
		{ productId: 2, slug: 'rope-1', name: 'Rope 1' },
		{ productId: 2, slug: 'rope-2', name: 'Rope 2', archived: true },
		{ productId: 3, slug: 'hidden-1', name: 'Hidden 1' },
		{ productId: 3, slug: 'part', name: 'Part', archived: true },
	]);
	await db.insert(schema.sets).values([
		{ productId: 1, slug: 'kit-ok', name: 'Kit OK', label: 'OK' },
		{ productId: 1, slug: 'kit-broken', name: 'Kit broken', label: 'Broken' },
		{ productId: 1, slug: 'kit-empty', name: 'Kit empty', label: 'Empty' },
	]);
	await db.insert(schema.setItems).values([
		{ setId: 1, itemId: 1 },
		{ setId: 2, itemId: 1 },
		{ setId: 2, itemId: 4 },
	]);

	return { db };
});

describe('shop listing', () => {
	it('lists only rentable items', async () => {
		expect((await getShopItems()).map((item) => item.id)).toEqual([1]);
	});

	it('lists only rentable sets, not ones with an archived or no component', async () => {
		expect((await getShopSets()).map((set) => set.id)).toEqual([1]);
	});

	it('shows only rentable sets on the product page', async () => {
		const product = await getShopProductBySlug('kit');
		expect(product?.sets.map((set) => set.id)).toEqual([1]);
	});

	it('shows only rentable items on the product page, and hides a hidden product', async () => {
		expect((await getShopProductBySlug('rope'))?.items.map((item) => item.id)).toEqual([1]);
		expect(await getShopProductBySlug('hidden')).toBeNull();
	});
});

import { describe, it, expect, vi } from 'vitest';
import {
	computeKitAvailability,
	getKitChildren,
	getKitComponentDisplay,
	getKitComponentContentBulk,
	getKitComponentDisplayBulk,
	getValidKitIds,
	kitPhotos,
	resolveEntriesToItemQuantities,
} from '../kits';

// getKitChildren/getValidKitIds/resolveEntriesToItemQuantities/
// getKitComponentDisplayBulk all join against the db (src/lib/kits.ts
// imports ../db/client) — swap it here for a seeded in-memory sqlite db,
// same pattern as cart.test.ts/orders.test.ts. Deterministic ids:
// item1..item7 (the only rows ever inserted into `items`), set1..set4
// (`kits`) — see the comments alongside each insert below.
vi.mock('../../db/client', async () => {
	const schema = await import('../../db/schema');
	const { createTestDb, insertItems } = await import('../../db/testDb');
	const db = createTestDb();

	await insertItems(db, { slug: 'item-1', name: 'Item 1', stockCount: 5 });
	await insertItems(db, { slug: 'item-2', name: 'Item 2', stockCount: 2 });
	await insertItems(db, { slug: 'item-3', name: 'Item 3', stockCount: 5 });

	await db.insert(schema.kits).values({ slug: 'kit-1', name: 'Kit 1' }); // id === 1
	await db.insert(schema.kitComponents).values([
		{ kitId: 1, itemId: 1, quantity: 1 },
		{ kitId: 1, itemId: 2, quantity: 2 },
	]);
	await db.insert(schema.kits).values({ slug: 'archived-kit', name: 'Archived Kit', archived: true }); // id === 2

	// "Widget" product: two items (4, 5) sharing an identical attribute-key
	// signature (Size, Color) — both leave Color blank, to also exercise the
	// all-blank-column trim.
	const [widget] = await db.insert(schema.products).values({ slug: 'widget', title: 'Widget', status: 'published' }).returning();
	const [sizeKey] = await db.insert(schema.productAttributeKeys).values({ productId: widget.id, name: 'Size', sortOrder: 0 }).returning();
	const [colorKey] = await db
		.insert(schema.productAttributeKeys)
		.values({ productId: widget.id, name: 'Color', sortOrder: 1 })
		.returning();
	await insertItems(db, { productId: widget.id, slug: 'item-4', name: 'Item 4', stockCount: 5 }); // id === 4
	await insertItems(db, { productId: widget.id, slug: 'item-5', name: 'Item 5', stockCount: 5 }); // id === 5
	await db.insert(schema.itemAttributeValues).values([
		{ itemId: 4, attributeId: sizeKey.id, value: 'S' },
		{ itemId: 4, attributeId: colorKey.id, value: '' },
		{ itemId: 5, attributeId: sizeKey.id, value: 'M' },
		{ itemId: 5, attributeId: colorKey.id, value: '' },
	]);

	// "Gadget" product: one item (6), no siblings sharing its signature.
	const [gadget] = await db.insert(schema.products).values({ slug: 'gadget', title: 'Gadget', status: 'published' }).returning();
	const [typeKey] = await db.insert(schema.productAttributeKeys).values({ productId: gadget.id, name: 'Type', sortOrder: 0 }).returning();
	await insertItems(db, { productId: gadget.id, slug: 'item-6', name: 'Item 6', stockCount: 5 }); // id === 6
	await db.insert(schema.itemAttributeValues).values({ itemId: 6, attributeId: typeKey.id, value: 'Standard' });

	// Unassigned item (7) — no product, so no attribute keys/values at all.
	await insertItems(db, { slug: 'item-7', name: 'Item 7 (internal)', stockCount: 5 }); // id === 7

	await db.insert(schema.kits).values({ slug: 'kit-2', name: 'Kit 2' }); // id === 3
	await db.insert(schema.kitComponents).values([
		{ kitId: 3, itemId: 4, quantity: 1 },
		{ kitId: 3, itemId: 5, quantity: 2 },
	]);
	await db.insert(schema.kits).values({ slug: 'kit-3', name: 'Kit 3' }); // id === 4
	await db.insert(schema.kitComponents).values({ kitId: 4, itemId: 6, quantity: 1 });
	await db.insert(schema.kits).values({ slug: 'kit-4', name: 'Kit 4' }); // id === 5
	await db.insert(schema.kitComponents).values({ kitId: 5, itemId: 7, quantity: 1 });

	// Kit 5 (id === 6) has one non-archived component (item 1) and one
	// archived one (item 8) — for getValidKitIds's "a non-archived kit can
	// still be invalid if one of its own components is archived" case.
	await insertItems(db, { slug: 'item-8', name: 'Item 8', stockCount: 5, archived: true }); // id === 8
	await db.insert(schema.kits).values({ slug: 'kit-5', name: 'Kit 5' }); // id === 6
	await db.insert(schema.kitComponents).values([
		{ kitId: 6, itemId: 1, quantity: 1 },
		{ kitId: 6, itemId: 8, quantity: 1 },
	]);

	// Kit 6 (id === 7): not archived, but has no components at all.
	await db.insert(schema.kits).values({ slug: 'kit-6', name: 'Kit 6' }); // id === 7

	return { db };
});

describe('computeKitAvailability', () => {
	it('returns 0/0 for a kit with no children', () => {
		expect(computeKitAvailability([], new Map())).toEqual({ stockCount: 0, inStock: 0 });
	});

	it('caps stockCount/inStock by whichever component has the least room', () => {
		const children = [
			{ itemId: 1, quantity: 1, stockCount: 5 }, // floor(5/1) = 5
			{ itemId: 2, quantity: 2, stockCount: 2 }, // floor(2/2) = 1, the binding constraint
		];
		expect(computeKitAvailability(children, new Map())).toEqual({ stockCount: 1, inStock: 1 });
	});

	it('subtracts reservations per component before taking the minimum', () => {
		const children = [
			{ itemId: 1, quantity: 1, stockCount: 5 },
			{ itemId: 2, quantity: 1, stockCount: 5 },
		];
		const reserved = new Map([[1, 3]]); // item 1 has only 2 free, item 2 has 5 free
		expect(computeKitAvailability(children, reserved)).toEqual({ stockCount: 5, inStock: 2 });
	});

	it('never returns a negative inStock when reservations exceed stock', () => {
		const children = [{ itemId: 1, quantity: 1, stockCount: 5 }];
		const reserved = new Map([[1, 9]]);
		expect(computeKitAvailability(children, reserved)).toEqual({ stockCount: 5, inStock: 0 });
	});
});

describe('getKitChildren', () => {
	it('returns a kit’s components with their per-kit quantities', async () => {
		expect(await getKitChildren(1)).toEqual([
			{ itemId: 1, quantity: 1 },
			{ itemId: 2, quantity: 2 },
		]);
	});

	it('returns [] for a kit with no components', async () => {
		expect(await getKitChildren(2)).toEqual([]);
	});

	it('returns [] for a kit id that does not exist', async () => {
		expect(await getKitChildren(999)).toEqual([]);
	});
});

describe('getValidKitIds', () => {
	it('returns [] for an empty input', async () => {
		expect(await getValidKitIds([])).toEqual(new Set());
	});

	it('includes a non-archived kit and excludes an archived one', async () => {
		expect(await getValidKitIds([1, 2, 999])).toEqual(new Set([1]));
	});

	it('excludes a non-archived kit that has an archived component', async () => {
		// Kit 5 (id 6) isn't archived itself, but one of its two components
		// (item 8) is — the whole kit must still come back invalid, same as
		// orders.ts's resolveOrderableEntries already does for a plain
		// archived item entry (drop the whole line, not a partial resolve).
		expect(await getValidKitIds([1, 6])).toEqual(new Set([1]));
	});

	it('excludes a non-archived kit that has no components at all', async () => {
		expect(await getValidKitIds([1, 7])).toEqual(new Set([1]));
	});
});

describe('resolveEntriesToItemQuantities', () => {
	it('passes plain item entries through unchanged', async () => {
		const result = await resolveEntriesToItemQuantities([{ itemId: 3, quantity: 4 }]);
		expect(result).toEqual([{ itemId: 3, quantity: 4 }]);
	});

	it('expands a kit entry into its components, multiplying by the kit quantity', async () => {
		const result = await resolveEntriesToItemQuantities([{ kitId: 1, quantity: 3 }]);
		expect(result.sort((a, b) => a.itemId - b.itemId)).toEqual([
			{ itemId: 1, quantity: 3 }, // 1 per kit × 3 kits
			{ itemId: 2, quantity: 6 }, // 2 per kit × 3 kits
		]);
	});

	it('merges a direct item entry with the same item pulled in via a kit into one summed quantity', async () => {
		const result = await resolveEntriesToItemQuantities([
			{ itemId: 1, quantity: 5 },
			{ kitId: 1, quantity: 2 }, // also resolves to 2× item 1
		]);
		const item1 = result.find((r) => r.itemId === 1);
		expect(item1?.quantity).toBe(7);
	});

	it('returns [] for an empty input', async () => {
		expect(await resolveEntriesToItemQuantities([])).toEqual([]);
	});

	it('contributes nothing for a kit that no longer has any components', async () => {
		const result = await resolveEntriesToItemQuantities([{ kitId: 2, quantity: 5 }]);
		expect(result).toEqual([]);
	});
});

describe('getKitComponentDisplayBulk', () => {
	it('groups components sharing an identical attribute-key signature into one table, dropping all-blank columns', async () => {
		const result = await getKitComponentDisplayBulk([3]);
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

	it('renders a lone component (no signature siblings) as a plain line with its non-blank attributes', async () => {
		const result = await getKitComponentDisplayBulk([4]);
		expect(result.get(4)).toEqual([{ kind: 'line', productTitle: 'Gadget', quantity: 1, attributes: [{ key: 'Type', value: 'Standard' }] }]);
	});

	it('falls back to the item’s own internal name only for an unassigned component with no product', async () => {
		const result = await getKitComponentDisplayBulk([5]);
		expect(result.get(5)).toEqual([{ kind: 'line', productTitle: 'Item 7 (internal)', quantity: 1, attributes: [] }]);
	});

	it('returns [] for a kit with no components', async () => {
		const result = await getKitComponentDisplayBulk([2]);
		expect(result.get(2)).toEqual([]);
	});

	it('returns an empty map for an empty input', async () => {
		expect(await getKitComponentDisplayBulk([])).toEqual(new Map());
	});
});

describe('getKitComponentDisplay', () => {
	it('is the singular convenience wrapper around the bulk version', async () => {
		expect(await getKitComponentDisplay(3)).toEqual([
			{
				kind: 'table',
				keys: ['Size'],
				rows: [
					{ productTitle: 'Widget', quantity: 1, values: ['S'] },
					{ productTitle: 'Widget', quantity: 2, values: ['M'] },
				],
			},
		]);
	});
});

describe('getKitComponentContentBulk', () => {
	it("lists each component's photo and item name in component order, null without a photo", async () => {
		const content = (await getKitComponentContentBulk([1])).get(1);
		expect(content?.componentPhotos).toEqual([
			{ url: null, title: 'Item 1' },
			{ url: null, title: 'Item 2' },
		]);
	});
});

describe('kitPhotos', () => {
	const components = [
		{ url: '/a.jpg', title: 'Harness' },
		{ url: null, title: 'Helmet' },
		{ url: '/kit.jpg', title: 'Rope' },
		{ url: '/b.jpg', title: 'Belay device' },
		{ url: '/a.jpg', title: 'Harness' },
	];

	it("shows only the kit's own photo when component photos are off", () => {
		expect(kitPhotos({ imageUrl: '/kit.jpg', title: 'Kit', includeComponentPhotos: false }, components)).toEqual([{ src: '/kit.jpg', alt: 'Kit', caption: 'Whole kit' }]);
	});

	it("puts the kit's photo first, then components in order, skipping missing photos and repeated URLs", () => {
		expect(kitPhotos({ imageUrl: '/kit.jpg', title: 'Kit', includeComponentPhotos: true }, components)).toEqual([
			{ src: '/kit.jpg', alt: 'Kit', caption: 'Whole kit' },
			{ src: '/a.jpg', alt: 'Harness', caption: 'Harness' },
			{ src: '/b.jpg', alt: 'Belay device', caption: 'Belay device' },
		]);
	});

	it('starts with the components when the kit has no photo of its own', () => {
		expect(kitPhotos({ imageUrl: null, title: 'Kit', includeComponentPhotos: true }, components).map((photo) => photo.src)).toEqual(['/a.jpg', '/kit.jpg', '/b.jpg']);
		expect(kitPhotos({ imageUrl: null, title: 'Kit', includeComponentPhotos: false }, components)).toEqual([]);
	});
});

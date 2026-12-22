import { describe, it, expect, beforeEach, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import * as schema from '../../db/schema';
import { createTestDb } from '../../db/testDb';

let testDb: BetterSQLite3Database<typeof schema>;

vi.mock('../../db/client', () => ({
	get db() {
		return testDb;
	},
}));

const { preview } = await import('../productGuard');
const { archiveArticles, archiveArticlesTx } = await import('../wizardArticles');
const { setItemsProduct, setBulkAttributeValues, createItem } = await import('../wizard');
const { createKit } = await import('../kitWizard');
const { saveProduct } = await import('../productSave');

// A published Harness product (Size: S, M) and a published Rope Kits
// product whose kits M and L each hold one harness. Every listing detail is
// filled in, so only blocking issues can show up.
function seed() {
	const listing = { status: 'published' as const, description: 'Text.', thumbnailImageUrl: '/p.jpg' };
	const category = testDb.insert(schema.categories).values({ name: 'Gear', slug: 'gear' }).returning().get();
	const harness = testDb.insert(schema.products).values({ slug: 'harness', title: 'Harness', categoryId: category.id, ...listing }).returning().get();
	const size = testDb.insert(schema.productAttributeKeys).values({ productId: harness.id, name: 'Size', isVariant: true, sortOrder: 0 }).returning().get();
	const [s, m] = ['S', 'M'].map((value) => {
		const item = testDb.insert(schema.items).values({ slug: `harness-${value}`, name: `harness-${value.toLowerCase()}`, productId: harness.id }).returning().get();
		testDb.insert(schema.itemAttributeValues).values({ itemId: item.id, attributeId: size.id, value }).run();
		return item;
	});
	const ropeKits = testDb.insert(schema.products).values({ slug: 'rope-kits', title: 'Rope Kits', categoryId: category.id, ...listing }).returning().get();
	const [kitM, kitL] = [
		['M', m.id],
		['L', s.id],
	].map(([label, itemId]) => {
		const kit = testDb.insert(schema.kits).values({ slug: `kit-${label}`, name: `rope-kits-${String(label).toLowerCase()}`, label: String(label), productId: ropeKits.id }).returning().get();
		testDb.insert(schema.kitComponents).values({ kitId: kit.id, itemId: Number(itemId), quantity: 1 }).run();
		return kit;
	});
	return { harness, ropeKits, s, m, kitM, kitL, size };
}

const statusOf = (id: number) => testDb.select({ status: schema.products.status }).from(schema.products).where(eq(schema.products.id, id)).get()!.status;
const componentsOf = (kitId: number) => testDb.select().from(schema.kitComponents).where(eq(schema.kitComponents.kitId, kitId)).all();

describe('productGuard', () => {
	beforeEach(() => {
		testDb = createTestDb();
	});

	describe('Delete', () => {
		it('takes a deleted item out of its kits and unpublishes a product left with an empty kit', () => {
			const { harness, ropeKits, m, kitM } = seed();

			const result = archiveArticles('item', [m.id]);

			expect(componentsOf(kitM.id)).toEqual([]);
			expect(result.kits).toEqual([{ id: kitM.id, name: 'rope-kits-m', productTitle: 'Rope Kits', left: 0 }]);
			expect(result.unpublished).toEqual([{ id: ropeKits.id, title: 'Rope Kits', reasons: ['A kit is empty'] }]);
			expect(statusOf(ropeKits.id)).toBe('hidden');
			// One harness left needs nothing to tell it apart: still published.
			expect(statusOf(harness.id)).toBe('published');
		});

		it('leaves an unpublished product unpublished and reports nothing for it', () => {
			const { ropeKits, m } = seed();
			testDb.update(schema.products).set({ status: 'hidden' }).where(eq(schema.products.id, ropeKits.id)).run();
			expect(archiveArticles('item', [m.id]).unpublished).toEqual([]);
		});

		it('keeps a product published when its last kit is deleted: empty is work, not blocking', () => {
			const { ropeKits, kitM, kitL } = seed();
			expect(archiveArticles('kit', [kitM.id, kitL.id]).unpublished).toEqual([]);
			expect(statusOf(ropeKits.id)).toBe('published');
		});
	});

	describe('preview', () => {
		it('reports what a Delete would do and changes nothing', () => {
			const { ropeKits, m, kitM } = seed();

			const result = preview((tx) => archiveArticlesTx(tx, 'item', [m.id]));

			expect(result.unpublished.map((product) => product.title)).toEqual(['Rope Kits']);
			expect(result.kits.map((kit) => kit.left)).toEqual([0]);
			expect(componentsOf(kitM.id)).toHaveLength(1);
			expect(statusOf(ropeKits.id)).toBe('published');
			expect(testDb.select().from(schema.items).where(eq(schema.items.id, m.id)).get()!.archived).toBe(false);
		});
	});

	describe('other writes', () => {
		it('Set product keeps a product published when what is left still works', async () => {
			const { harness, m } = seed();
			const other = testDb.insert(schema.products).values({ slug: 'other', title: 'Other' }).returning().get();
			// One harness left needs nothing to tell it apart from.
			expect((await setItemsProduct([m.id], other.id)).unpublished).toEqual([]);
			expect(statusOf(harness.id)).toBe('published');
		});

		it('Set product leaves an emptied product published, and unpublishes the one joined with a blank value', async () => {
			const { harness, s, m } = seed();
			const other = testDb.insert(schema.products).values({ slug: 'other', title: 'Other', status: 'published' }).returning().get();
			testDb.insert(schema.productAttributeKeys).values({ productId: other.id, name: 'Color', sortOrder: 0 }).run();
			const result = await setItemsProduct([s.id, m.id], other.id);
			expect(statusOf(harness.id)).toBe('published');
			expect(result.unpublished).toEqual([{ id: other.id, title: 'Other', reasons: ['No variant chosen', '2 blank values'] }]);
		});

		it('Set product unpublishes a published product that gains a blank value', async () => {
			const { harness } = seed();
			const loose = testDb.insert(schema.items).values({ slug: 'loose', name: 'loose' }).returning().get();
			const result = await setItemsProduct([loose.id], harness.id);
			expect(result.unpublished.map((p) => p.reasons)).toEqual([['1 blank value']]);
			expect(statusOf(harness.id)).toBe('hidden');
		});

		it('Set attributes unpublishes when two items end up with the same variant value', async () => {
			const { harness, s, m } = seed();
			const result = await setBulkAttributeValues([s.id, m.id], [{ key: 'Size', value: 'M' }]);
			expect(result.ok && result.unpublished.map((p) => p.reasons)).toEqual([['Size repeats']]);
			expect(statusOf(harness.id)).toBe('hidden');
		});

		it('Add item unpublishes on a blank variant value, and stays published on a good one', async () => {
			const { harness } = seed();
			expect((await createItem({ productId: harness.id, variantValue: 'L' })).unpublished).toEqual([]);
			expect(statusOf(harness.id)).toBe('published');
			expect((await createItem({ productId: harness.id, variantValue: '' })).unpublished.map((p) => p.title)).toEqual(['Harness']);
			expect(statusOf(harness.id)).toBe('hidden');
		});

		it('Add kit unpublishes on an empty kit', async () => {
			const { ropeKits } = seed();
			const result = await createKit({ productId: ropeKits.id, label: 'S' });
			expect(result.unpublished.map((p) => p.reasons)).toEqual([['A kit is empty']]);
		});
	});

	describe('saveProduct', () => {
		it('drops a kit component deleted since the editor opened instead of refusing the save', async () => {
			const { ropeKits, s, m, kitM, kitL } = seed();
			testDb.update(schema.items).set({ archived: true }).where(eq(schema.items.id, m.id)).run();
			const result = await saveProduct(ropeKits.id, {
				details: { title: 'Rope Kits', status: 'hidden', description: 'Text.', categoryId: null, subcategoryId: null, thumbnailImageUrl: null, links: [] },
				newKeys: [],
				variantKey: undefined,
				items: [],
				kits: [
					{ ref: { kind: 'existing', id: kitM.id }, name: '', label: 'M', includeComponentPhotos: false, components: [{ itemId: m.id, quantity: 1 }, { itemId: s.id, quantity: 1 }] },
					{ ref: { kind: 'existing', id: kitL.id }, name: '', label: 'L', includeComponentPhotos: false, components: [{ itemId: s.id, quantity: 1 }] },
				],
			});
			expect(result.ok).toBe(true);
			expect(componentsOf(kitM.id).map((row) => row.itemId)).toEqual([s.id]);
		});

		it('names an existing row from its stored variant value when the form leaves that cell out', async () => {
			const { harness, s } = seed();
			const color = testDb.insert(schema.productAttributeKeys).values({ productId: harness.id, name: 'Color', sortOrder: 1 }).returning().get();
			testDb.insert(schema.itemAttributeValues).values({ itemId: s.id, attributeId: color.id, value: 'Red' }).run();
			const result = await saveProduct(harness.id, {
				details: { title: 'Harness', status: 'published', description: 'Text.', categoryId: null, subcategoryId: null, thumbnailImageUrl: '/p.jpg', links: [] },
				newKeys: [],
				variantKey: undefined,
				items: [{ ref: { kind: 'existing', id: s.id }, name: '', values: new Map([['Color', 'Blue']]) }],
				kits: [],
			});
			expect(testDb.select().from(schema.items).where(eq(schema.items.id, s.id)).get()!.name).toBe('harness-s');
			// The stored Size counts, so nothing blocks publishing (M has a blank Color, which does).
			expect(result.ok && result.blocked.map((issue) => issue.kind)).toEqual(['blank_values']);
		});
	});
});

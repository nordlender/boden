import { describe, it, expect, beforeEach, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import * as schema from '../../db/schema';
import { createTestDb } from '../../db/testDb';

// products.ts imports `db` from '../db/client', which unconditionally opens
// './data/rental.db'; swap in a fresh in-memory db per test (see createTestDb).
let testDb: BetterSQLite3Database<typeof schema>;

vi.mock('../../db/client', () => ({
	get db() {
		return testDb;
	},
}));

const { createProduct, updateProduct, getProductForEdit, ProductInputError, setProductVariantKey, addProductAttributeKeys } = await import('../products');

describe('products', () => {
	beforeEach(() => {
		testDb = createTestDb();
	});

	describe('variant attribute keys', () => {
		const flags = (productId: number) =>
			Object.fromEntries(
				testDb
					.select()
					.from(schema.productAttributeKeys)
					.where(eq(schema.productAttributeKeys.productId, productId))
					.all()
					.map((k) => [k.name, k.isVariant]),
			);

		it('flags the named key on create and leaves the others unflagged', async () => {
			const id = await createProduct({ title: 'Cams', links: [], attributeKeys: ['Size', 'Weight'], variantAttributeKeys: ['Size'] });
			expect(flags(id)).toEqual({ Size: true, Weight: false });
		});

		it('moves the flag on update, and leaves it alone when the input omits it', async () => {
			const id = await createProduct({ title: 'Cams', links: [], attributeKeys: ['Size', 'Weight'], variantAttributeKeys: ['Size'] });

			await updateProduct(id, { title: 'Cams', links: [], attributeKeys: [] });
			expect(flags(id)).toEqual({ Size: true, Weight: false });

			await updateProduct(id, { title: 'Cams', links: [], attributeKeys: ['Color'], variantAttributeKeys: ['Color'] });
			expect(flags(id)).toEqual({ Size: false, Weight: false, Color: true });

			await updateProduct(id, { title: 'Cams', links: [], attributeKeys: [], variantAttributeKeys: [] });
			expect(flags(id)).toEqual({ Size: false, Weight: false, Color: false });
		});

		it('sets or clears the variant on its own with setProductVariantKey', async () => {
			const id = await createProduct({ title: 'Cams', links: [], attributeKeys: ['Size', 'Weight'] });

			await setProductVariantKey(id, 'Weight');
			expect(flags(id)).toEqual({ Size: false, Weight: true });

			await setProductVariantKey(id, null);
			expect(flags(id)).toEqual({ Size: false, Weight: false });
		});

		it('adds only new keys with addProductAttributeKeys', async () => {
			const id = await createProduct({ title: 'Cams', links: [], attributeKeys: ['Size'] });

			await addProductAttributeKeys(id, ['Size', ' Color ', 'Color', '']);
			expect(flags(id)).toEqual({ Size: false, Color: false });
		});
	});

	describe('updatedAt', () => {
		it('is refreshed on update and leaves createdAt alone', async () => {
			const id = await createProduct({ title: 'Rope', links: [], attributeKeys: [] });
			const stale = new Date('2020-01-01T00:00:00Z');
			testDb.update(schema.products).set({ createdAt: stale, updatedAt: stale }).where(eq(schema.products.id, id)).run();

			await updateProduct(id, { title: 'Dynamic rope', links: [], attributeKeys: [] });

			const row = testDb.select().from(schema.products).where(eq(schema.products.id, id)).get()!;
			expect(row.updatedAt.getTime()).toBeGreaterThan(stale.getTime());
			expect(row.createdAt.getTime()).toBe(stale.getTime());
		});
	});

	describe('createProduct', () => {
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

		it('dedupes a title collision by appending a numeric suffix', async () => {
			await createProduct({ title: 'Edelrid Harness', links: [], attributeKeys: [] });
			const secondId = await createProduct({ title: 'Edelrid Harness', links: [], attributeKeys: [] });

			const row = testDb.select().from(schema.products).where(eq(schema.products.id, secondId)).get();
			expect(row?.slug).toBe('edelrid-harness-2');
		});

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
	});

	describe('updateProduct', () => {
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
	});

	describe('classification validation', () => {
		function seedCategories() {
			const [protection] = testDb.insert(schema.categories).values({ name: 'Protection', slug: 'protection' }).returning({ id: schema.categories.id }).all();
			const [apparel] = testDb.insert(schema.categories).values({ name: 'Apparel', slug: 'apparel' }).returning({ id: schema.categories.id }).all();
			const [cams] = testDb
				.insert(schema.subcategories)
				.values({ categoryId: protection.id, name: 'Cams', slug: 'cams' })
				.returning({ id: schema.subcategories.id })
				.all();
			return { protection: protection.id, apparel: apparel.id, cams: cams.id };
		}

		it('rejects an unknown category', async () => {
			await expect(createProduct({ title: 'X', categoryId: 999, links: [], attributeKeys: [] })).rejects.toBeInstanceOf(ProductInputError);
		});

		it('rejects a subcategory from a different category, on create and update', async () => {
			const ids = seedCategories();
			const mismatched = { title: 'X', categoryId: ids.apparel, subcategoryId: ids.cams, links: [], attributeKeys: [] };

			await expect(createProduct(mismatched)).rejects.toBeInstanceOf(ProductInputError);

			const id = await createProduct({ title: 'X', categoryId: ids.protection, subcategoryId: ids.cams, links: [], attributeKeys: [] });
			await expect(updateProduct(id, mismatched)).rejects.toBeInstanceOf(ProductInputError);
		});

		it('rejects a subcategory with no category', async () => {
			const ids = seedCategories();
			await expect(createProduct({ title: 'X', subcategoryId: ids.cams, links: [], attributeKeys: [] })).rejects.toBeInstanceOf(ProductInputError);
		});
	});
});

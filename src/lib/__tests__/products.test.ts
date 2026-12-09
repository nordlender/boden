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

const { createProduct, ProductInputError } = await import('../products');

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
	});

	describe('updatedAt', () => {
		it('is refreshed on update and leaves createdAt alone', async () => {
			const id = await createProduct({ title: 'Rope', links: [], attributeKeys: [] });
			const stale = new Date('2020-01-01T00:00:00Z');
			testDb.update(schema.products).set({ createdAt: stale, updatedAt: stale }).where(eq(schema.products.id, id)).run();

			// Any update through Drizzle ($onUpdate), as productSave.ts's is.
			testDb.update(schema.products).set({ title: 'Dynamic rope' }).where(eq(schema.products.id, id)).run();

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

			const links = testDb.select({ label: schema.productLinks.label, url: schema.productLinks.url }).from(schema.productLinks).where(eq(schema.productLinks.productId, id)).all();
			expect(links).toEqual([{ label: 'Manual', url: 'https://example.com/manual' }]);
			const keys = testDb.select({ name: schema.productAttributeKeys.name }).from(schema.productAttributeKeys).where(eq(schema.productAttributeKeys.productId, id)).orderBy(schema.productAttributeKeys.sortOrder).all();
			expect(keys.map((k) => k.name)).toEqual(['Size', 'Color']);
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

		it('rejects a subcategory from a different category', async () => {
			const ids = seedCategories();
			await expect(createProduct({ title: 'X', categoryId: ids.apparel, subcategoryId: ids.cams, links: [], attributeKeys: [] })).rejects.toBeInstanceOf(ProductInputError);
			await createProduct({ title: 'Y', categoryId: ids.protection, subcategoryId: ids.cams, links: [], attributeKeys: [] });
		});

		it('rejects a subcategory with no category', async () => {
			const ids = seedCategories();
			await expect(createProduct({ title: 'X', subcategoryId: ids.cams, links: [], attributeKeys: [] })).rejects.toBeInstanceOf(ProductInputError);
		});
	});
});

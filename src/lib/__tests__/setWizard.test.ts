import { describe, it, expect, beforeEach, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import * as schema from '../../db/schema';
import { createTestDb } from '../../db/testDb';

// A fresh in-memory db per test (via createTestDb, same as wizard.test.ts)
// rather than one shared for the whole file — the mock below hands
// setWizard.ts whichever one the current test's beforeEach assigned.
let testDb: BetterSQLite3Database<typeof schema>;

vi.mock('../../db/client', () => ({
	get db() {
		return testDb;
	},
}));

const { setSetsProduct, createSet } = await import('../setWizard');
const { ProductKindConflictError } = await import('../wizardVariants');

function seedProduct(database: BetterSQLite3Database<typeof schema>, slug: string) {
	const [product] = database.insert(schema.products).values({ slug, title: slug }).returning({ id: schema.products.id }).all();
	return product.id;
}

function seedSet(database: BetterSQLite3Database<typeof schema>, opts: { slug: string; productId?: number | null }) {
	const [set] = database
		.insert(schema.sets)
		.values({ slug: opts.slug, name: opts.slug, productId: opts.productId ?? null })
		.returning({ id: schema.sets.id })
		.all();
	return set.id;
}

describe('setWizard', () => {
	beforeEach(() => {
		testDb = createTestDb();
	});

	describe('setSetsProduct', () => {
		it('assigns the set to the product when the product has no items', async () => {
			const productId = seedProduct(testDb, 'product-x');
			const setId = seedSet(testDb, { slug: 'set-1' });

			await setSetsProduct([setId], productId);

			const [row] = testDb.select({ productId: schema.sets.productId }).from(schema.sets).where(eq(schema.sets.id, setId)).all();
			expect(row.productId).toBe(productId);
		});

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

		it('still allows assigning a set to a product whose only item is archived', async () => {
			const productId = seedProduct(testDb, 'product-x');
			testDb.insert(schema.items).values({ slug: 'item-1', name: 'Item 1', productId, archived: true }).run();
			const setId = seedSet(testDb, { slug: 'set-1' });

			await setSetsProduct([setId], productId);

			const [row] = testDb.select({ productId: schema.sets.productId }).from(schema.sets).where(eq(schema.sets.id, setId)).all();
			expect(row.productId).toBe(productId);
		});
	});

	describe('createSet', () => {
		const setRow = (id: number) => testDb.select().from(schema.sets).where(eq(schema.sets.id, id)).get()!;
		const contents = (id: number) =>
			testDb.select({ itemId: schema.setItems.itemId, quantity: schema.setItems.quantity }).from(schema.setItems).where(eq(schema.setItems.setId, id)).all();

		it('goes straight under its product, named from product and label, with its contents', async () => {
			const [product] = testDb.insert(schema.products).values({ slug: 'kit', title: 'Indoor Rope Kit' }).returning({ id: schema.products.id }).all();
			const [item] = testDb.insert(schema.items).values({ slug: 'item-1', name: 'Item 1' }).returning({ id: schema.items.id }).all();

			const id = await createSet({ productId: product.id, label: 'M', components: [{ itemId: item.id, quantity: 1 }, { itemId: item.id, quantity: 2 }] });

			expect(setRow(id)).toMatchObject({ name: 'indoor-rope-kit-m', label: 'M', productId: product.id });
			expect(contents(id)).toEqual([{ itemId: item.id, quantity: 3 }]);
		});

		it('needs a name without a product, and refuses archived or missing items', async () => {
			await expect(createSet({ name: ' ' })).rejects.toThrow();
			const [archived] = testDb.insert(schema.items).values({ slug: 'old', name: 'old', archived: true }).returning({ id: schema.items.id }).all();
			await expect(createSet({ name: 'kit', components: [{ itemId: archived.id, quantity: 1 }] })).rejects.toThrow();
			await expect(createSet({ name: 'kit', components: [{ itemId: 999, quantity: 1 }] })).rejects.toThrow();
			expect(testDb.select().from(schema.sets).all()).toEqual([]);
		});

		it('takes the new product name when an auto-named set moves', async () => {
			const [from] = testDb.insert(schema.products).values({ slug: 'a', title: 'Rope Kit' }).returning({ id: schema.products.id }).all();
			const [to] = testDb.insert(schema.products).values({ slug: 'b', title: 'Trad Rack' }).returning({ id: schema.products.id }).all();
			const id = await createSet({ productId: from.id, label: 'S' });
			await setSetsProduct([id], to.id);
			expect(setRow(id).name).toBe('trad-rack-s');
		});
	});
});

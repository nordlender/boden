import { describe, it, expect, beforeEach, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import * as schema from '../../db/schema';
import { createTestDb } from '../../db/testDb';

// A fresh in-memory db per test (via createTestDb, same as wizard.test.ts)
// rather than one shared for the whole file — the mock below hands
// kitWizard.ts whichever one the current test's beforeEach assigned.
let testDb: BetterSQLite3Database<typeof schema>;

vi.mock('../../db/client', () => ({
	get db() {
		return testDb;
	},
}));

const { setKitsProduct, createKit } = await import('../kitWizard');
const { ProductKindConflictError } = await import('../wizardArticles');

function seedProduct(database: BetterSQLite3Database<typeof schema>, slug: string) {
	const [product] = database.insert(schema.products).values({ slug, title: slug }).returning({ id: schema.products.id }).all();
	return product.id;
}

function seedKit(database: BetterSQLite3Database<typeof schema>, opts: { slug: string; productId?: number | null }) {
	const [kit] = database
		.insert(schema.kits)
		.values({ slug: opts.slug, name: opts.slug, productId: opts.productId ?? null })
		.returning({ id: schema.kits.id })
		.all();
	return kit.id;
}

describe('kitWizard', () => {
	beforeEach(() => {
		testDb = createTestDb();
	});

	describe('setKitsProduct', () => {
		it('assigns the kit to the product when the product has no items', async () => {
			const productId = seedProduct(testDb, 'product-x');
			const kitId = seedKit(testDb, { slug: 'kit-1' });

			await setKitsProduct([kitId], productId);

			const [row] = testDb.select({ productId: schema.kits.productId }).from(schema.kits).where(eq(schema.kits.id, kitId)).all();
			expect(row.productId).toBe(productId);
		});

		it('rejects assigning a kit to a product that already has a non-archived item', async () => {
			const productId = seedProduct(testDb, 'product-x');
			testDb.insert(schema.items).values({ slug: 'item-1', name: 'Item 1', productId }).run();
			const kitId = seedKit(testDb, { slug: 'kit-1' });

			const error = await setKitsProduct([kitId], productId).catch((e: unknown) => e);
			expect(error).toBeInstanceOf(ProductKindConflictError);
			expect(error).toMatchObject({ existing: 'item', reason: 'product_has_items' });

			const [row] = testDb.select({ productId: schema.kits.productId }).from(schema.kits).where(eq(schema.kits.id, kitId)).all();
			expect(row.productId).toBeNull();
		});

		it('still allows assigning a kit to a product whose only item is archived', async () => {
			const productId = seedProduct(testDb, 'product-x');
			testDb.insert(schema.items).values({ slug: 'item-1', name: 'Item 1', productId, archived: true }).run();
			const kitId = seedKit(testDb, { slug: 'kit-1' });

			await setKitsProduct([kitId], productId);

			const [row] = testDb.select({ productId: schema.kits.productId }).from(schema.kits).where(eq(schema.kits.id, kitId)).all();
			expect(row.productId).toBe(productId);
		});
	});

	describe('createKit', () => {
		const kitRow = (id: number) => testDb.select().from(schema.kits).where(eq(schema.kits.id, id)).get()!;
		const contents = (id: number) =>
			testDb.select({ itemId: schema.kitComponents.itemId, quantity: schema.kitComponents.quantity }).from(schema.kitComponents).where(eq(schema.kitComponents.kitId, id)).all();

		it('goes straight under its product, named from product and label, with its contents', async () => {
			const [product] = testDb.insert(schema.products).values({ slug: 'kit', title: 'Indoor Rope Kit' }).returning({ id: schema.products.id }).all();
			const [item] = testDb.insert(schema.items).values({ slug: 'item-1', name: 'Item 1' }).returning({ id: schema.items.id }).all();

			const { id } = await createKit({ productId: product.id, label: 'M', components: [{ itemId: item.id, quantity: 1 }, { itemId: item.id, quantity: 2 }] });

			expect(kitRow(id)).toMatchObject({ name: 'indoor-rope-kit-m', label: 'M', productId: product.id });
			expect(contents(id)).toEqual([{ itemId: item.id, quantity: 3 }]);
		});

		it('needs a name without a product, and refuses archived or missing items', async () => {
			await expect(createKit({ name: ' ' })).rejects.toThrow();
			const [archived] = testDb.insert(schema.items).values({ slug: 'old', name: 'old', archived: true }).returning({ id: schema.items.id }).all();
			await expect(createKit({ name: 'kit', components: [{ itemId: archived.id, quantity: 1 }] })).rejects.toThrow();
			await expect(createKit({ name: 'kit', components: [{ itemId: 999, quantity: 1 }] })).rejects.toThrow();
			expect(testDb.select().from(schema.kits).all()).toEqual([]);
		});

		it('takes the new product name when an auto-named kit moves', async () => {
			const [from] = testDb.insert(schema.products).values({ slug: 'a', title: 'Rope Kit' }).returning({ id: schema.products.id }).all();
			const [to] = testDb.insert(schema.products).values({ slug: 'b', title: 'Trad Rack' }).returning({ id: schema.products.id }).all();
			const { id } = await createKit({ productId: from.id, label: 'S' });
			await setKitsProduct([id], to.id);
			expect(kitRow(id).name).toBe('trad-rack-s');
		});
	});
});

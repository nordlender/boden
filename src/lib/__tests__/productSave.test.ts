import { describe, it, expect, beforeEach, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import * as schema from '../../db/schema';
import { createTestDb } from '../../db/testDb';
import type { ProductSaveInput } from '../productSaveForm';

let testDb: BetterSQLite3Database<typeof schema>;

vi.mock('../../db/client', () => ({
	get db() {
		return testDb;
	},
}));

const { saveProduct } = await import('../productSave');

const details = (status: 'hidden' | 'published' = 'hidden'): ProductSaveInput['details'] => ({
	title: 'Climbing Harness',
	status,
	description: 'Sit harness.',
	categoryId: null,
	subcategoryId: null,
	thumbnailImageUrl: null,
	links: [{ label: 'Maker', url: 'https://example.com' }],
});

function seed() {
	const product = testDb.insert(schema.products).values({ slug: 'harness', title: 'Harness' }).returning().get();
	const size = testDb.insert(schema.productAttributeKeys).values({ productId: product.id, name: 'Size', sortOrder: 0 }).returning().get();
	const item = testDb.insert(schema.items).values({ slug: 'h1', name: 'harness', productId: product.id }).returning().get();
	testDb.insert(schema.itemAttributeValues).values({ itemId: item.id, attributeId: size.id, value: 'S' }).run();
	return { productId: product.id, itemId: item.id };
}

const valuesOf = (itemId: number) =>
	testDb
		.select({ key: schema.productAttributeKeys.name, value: schema.itemAttributeValues.value })
		.from(schema.itemAttributeValues)
		.innerJoin(schema.productAttributeKeys, eq(schema.itemAttributeValues.attributeId, schema.productAttributeKeys.id))
		.where(eq(schema.itemAttributeValues.itemId, itemId))
		.all()
		.sort((a, b) => a.key.localeCompare(b.key));

describe('saveProduct', () => {
	beforeEach(() => {
		testDb = createTestDb();
	});

	it('saves details, a new column, the variant, values, auto names and a new row in one go', async () => {
		const { productId, itemId } = seed();
		const result = await saveProduct(productId, {
			details: details(),
			newKeys: ['Color'],
			variantKey: 'Size',
			items: [
				{ ref: { kind: 'existing', id: itemId }, name: '', values: new Map([['Size', 'M'], ['Color', 'Red']]) },
				{ ref: { kind: 'new', key: '1' }, name: '', values: new Map([['Size', 'L'], ['Color', 'Blue']]) },
			],
			kits: [],
		});
		expect(result).toEqual({ ok: true, status: 'hidden', blocked: [] });

		const product = testDb.select().from(schema.products).where(eq(schema.products.id, productId)).get()!;
		expect(product).toMatchObject({ title: 'Climbing Harness', slug: 'climbing-harness', description: 'Sit harness.' });
		const keys = testDb.select().from(schema.productAttributeKeys).where(eq(schema.productAttributeKeys.productId, productId)).all();
		expect(keys.map((key) => [key.name, key.isVariant])).toEqual([['Size', true], ['Color', false]]);

		const rows = testDb.select().from(schema.items).where(eq(schema.items.productId, productId)).all();
		expect(rows.map((row) => row.name)).toEqual(['climbing-harness-m', 'climbing-harness-l']);
		expect(valuesOf(itemId)).toEqual([{ key: 'Color', value: 'Red' }, { key: 'Size', value: 'M' }]);
		// The new row gets one placeholder unit, like Add item.
		expect(testDb.select().from(schema.units).where(eq(schema.units.itemId, rows[1].id)).all()).toHaveLength(1);
		expect(testDb.select().from(schema.productLinks).all()).toHaveLength(1);
	});

	it('keeps a typed name', async () => {
		const { productId, itemId } = seed();
		await saveProduct(productId, { details: details(), newKeys: [], variantKey: 'Size', items: [{ ref: { kind: 'existing', id: itemId }, name: 'Spare Harness', values: new Map([['Size', 'S']]) }], kits: [] });
		expect(testDb.select().from(schema.items).where(eq(schema.items.id, itemId)).get()!.name).toBe('spare-harness');
	});

	it('saves but stays unpublished while a blocking issue remains', async () => {
		const { productId, itemId } = seed();
		const result = await saveProduct(productId, {
			details: details('published'),
			newKeys: [],
			variantKey: 'Size',
			items: [
				{ ref: { kind: 'existing', id: itemId }, name: '', values: new Map([['Size', 'M']]) },
				{ ref: { kind: 'new', key: '1' }, name: '', values: new Map([['Size', 'M']]) },
			],
			kits: [],
		});
		expect(result.ok && result.status).toBe('hidden');
		expect(result.ok && result.blocked.map((issue) => issue.kind)).toEqual(['variant_repeats']);
		expect(testDb.select().from(schema.products).where(eq(schema.products.id, productId)).get()!.status).toBe('hidden');
		expect(valuesOf(itemId)).toEqual([{ key: 'Size', value: 'M' }]);
	});

	it('publishes when nothing blocks', async () => {
		const { productId, itemId } = seed();
		const result = await saveProduct(productId, { details: details('published'), newKeys: [], variantKey: null, items: [{ ref: { kind: 'existing', id: itemId }, name: '', values: new Map([['Size', 'S']]) }], kits: [] });
		expect(result).toEqual({ ok: true, status: 'published', blocked: [] });
	});

	it('refuses rows from another product and a variant column that does not exist', async () => {
		const { productId } = seed();
		const other = testDb.insert(schema.items).values({ slug: 'x', name: 'x' }).returning().get();
		expect((await saveProduct(productId, { details: details(), newKeys: [], variantKey: undefined, items: [{ ref: { kind: 'existing', id: other.id }, name: '', values: new Map() }], kits: [] })).ok).toBe(false);
		expect((await saveProduct(productId, { details: details(), newKeys: [], variantKey: 'Weight', items: [], kits: [] })).ok).toBe(false);
		// Nothing was written.
		expect(testDb.select().from(schema.products).where(eq(schema.products.id, productId)).get()!.title).toBe('Harness');
	});

	it('saves kit labels, names and whole contents, and adds new kits', async () => {
		const product = testDb.insert(schema.products).values({ slug: 'kit', title: 'Rope Kit' }).returning().get();
		const kit = testDb.insert(schema.kits).values({ slug: 'kit-1', name: 'kit', productId: product.id }).returning().get();
		const [a, b] = ['a', 'b'].map((slug) => testDb.insert(schema.items).values({ slug, name: slug }).returning().get());
		testDb.insert(schema.kitComponents).values({ kitId: kit.id, itemId: a.id, quantity: 1 }).run();

		const result = await saveProduct(product.id, {
			details: { ...details(), title: 'Rope Kit' },
			newKeys: [],
			variantKey: undefined,
			items: [],
			kits: [
				{ ref: { kind: 'existing', id: kit.id }, name: '', label: 'S', includeComponentPhotos: true, components: [{ itemId: b.id, quantity: 2 }] },
				{ ref: { kind: 'new', key: '1' }, name: '', label: 'M', includeComponentPhotos: false, components: [{ itemId: a.id, quantity: 1 }] },
			],
		});
		expect(result.ok).toBe(true);
		const rows = testDb.select().from(schema.kits).where(eq(schema.kits.productId, product.id)).all();
		expect(rows.map((row) => [row.name, row.label, row.includeComponentPhotos])).toEqual([['rope-kit-s', 'S', true], ['rope-kit-m', 'M', false]]);
		expect(testDb.select({ itemId: schema.kitComponents.itemId, quantity: schema.kitComponents.quantity }).from(schema.kitComponents).where(eq(schema.kitComponents.kitId, kit.id)).all()).toEqual([{ itemId: b.id, quantity: 2 }]);
	});

	it('refuses adding items to a product of kits', async () => {
		const product = testDb.insert(schema.products).values({ slug: 'kit', title: 'Kit' }).returning().get();
		testDb.insert(schema.kits).values({ slug: 'kit-1', name: 'kit', productId: product.id }).run();
		const result = await saveProduct(product.id, { details: details(), newKeys: [], variantKey: undefined, items: [{ ref: { kind: 'new', key: '1' }, name: '', values: new Map() }], kits: [] });
		expect(result).toEqual({ ok: false, error: 'A product holds items or kits, not both', code: 'kind_conflict' });
	});

	it('gives new columns a blank value on every existing item, and sortOrders after the existing ones', async () => {
		const { productId, itemId } = seed();
		await saveProduct(productId, { details: details(), newKeys: ['Color', 'Weight'], variantKey: undefined, items: [], kits: [] });

		const keys = testDb
			.select({ name: schema.productAttributeKeys.name, sortOrder: schema.productAttributeKeys.sortOrder })
			.from(schema.productAttributeKeys)
			.where(eq(schema.productAttributeKeys.productId, productId))
			.orderBy(schema.productAttributeKeys.sortOrder)
			.all();
		expect(keys).toEqual([
			{ name: 'Size', sortOrder: 0 },
			{ name: 'Color', sortOrder: 1 },
			{ name: 'Weight', sortOrder: 2 },
		]);
		expect(valuesOf(itemId)).toEqual([{ key: 'Color', value: '' }, { key: 'Size', value: 'S' }, { key: 'Weight', value: '' }]);
	});

	it('refuses a sub-category from another category, writing nothing', async () => {
		const { productId } = seed();
		const protection = testDb.insert(schema.categories).values({ name: 'Protection', slug: 'protection' }).returning().get();
		const apparel = testDb.insert(schema.categories).values({ name: 'Apparel', slug: 'apparel' }).returning().get();
		const cams = testDb.insert(schema.subcategories).values({ categoryId: protection.id, name: 'Cams', slug: 'cams' }).returning().get();
		const result = await saveProduct(productId, { details: { ...details(), categoryId: apparel.id, subcategoryId: cams.id }, newKeys: [], variantKey: undefined, items: [], kits: [] });
		expect(result.ok).toBe(false);
		expect(testDb.select().from(schema.products).where(eq(schema.products.id, productId)).get()!.title).toBe('Harness');
	});

	it('refuses a new column named like an existing one, keeping its values', async () => {
		const { productId, itemId } = seed();
		const result = await saveProduct(productId, {
			details: details(),
			newKeys: ['size'],
			variantKey: undefined,
			items: [{ ref: { kind: 'existing', id: itemId }, name: '', values: new Map([['size', '']]) }],
			kits: [],
		});
		expect(result).toMatchObject({ ok: false, code: 'column_exists' });
		expect(valuesOf(itemId)).toEqual([{ key: 'Size', value: 'S' }]);
	});
});

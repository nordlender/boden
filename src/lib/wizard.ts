import { db, type Tx } from '../db/client';
import { items, products, productAttributeKeys, itemAttributeValues, units } from '../db/schema';
import { eq, and, inArray } from 'drizzle-orm';
import { enforcePublishRuleTx, noConsequences, type Consequences, type UnpublishedProduct } from './productGuard';
import { getRealAvailability } from './availability';
import { itemStockExtras } from './units';
import { assertProductAcceptsKind } from './wizardArticles';
import { autoArticleName, isAutoName, resolveArticleName } from './articleNames';

export interface WizardAttribute {
	key: string;
	value: string;
}

export interface WizardItem {
	id: number;
	name: string;
	imageUrl: string | null;
	// Real availability: units on the shelf right now (stockCount minus what's
	// handed out on active orders) — see src/lib/availability.ts.
	inStock: number;
	totalStock: number;
	productId: number | null;
	productTitle?: string;
	subCategory?: string;
	description?: string | null;
	attributes: WizardAttribute[];
	// The item's product currently has zero productAttributeKeys rows —
	// docs/schema.md's "UI cue for a product with no attribute template yet".
	missingAttributeTemplate: boolean;
}

function slugify(input: string): string {
	const base = input
		.toLowerCase()
		.trim()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');
	return base || 'item';
}

export async function getWizardItems(): Promise<{ unassigned: WizardItem[]; assigned: WizardItem[] }> {
	const rows = await db.query.items.findMany({
		where: (t, { eq }) => eq(t.archived, false),
		orderBy: (t, { asc }) => asc(t.id),
		extras: itemStockExtras,
		with: {
			product: {
				with: {
					subcategory: true,
					attributeKeys: true,
				},
			},
			attributeValues: {
				with: { attribute: true },
			},
		},
	});

	// Real availability: what's physically on the shelf now, for admins to
	// check against what they see (src/lib/availability.ts).
	const onShelf = getRealAvailability(rows.map((row) => row.id));

	const wizardItems: WizardItem[] = rows.map((row) => ({
		id: row.id,
		name: row.name,
		imageUrl: row.imageUrl,
		inStock: onShelf.get(row.id) ?? row.stockCount,
		totalStock: row.stockCount,
		productId: row.productId,
		productTitle: row.product?.title,
		subCategory: row.product?.subcategory?.name,
		description: row.product?.description ?? null,
		attributes: row.attributeValues.map((v) => ({ key: v.attribute.name, value: v.value })),
		missingAttributeTemplate: row.productId !== null && (row.product?.attributeKeys.length ?? 0) === 0,
	}));

	return {
		unassigned: wizardItems.filter((item) => item.productId === null),
		assigned: wizardItems.filter((item) => item.productId !== null),
	};
}

export interface ProductOption {
	id: number;
	title: string;
	// What it holds now. A product holds items or kits, never both, so an
	// item can only go under an 'items' or 'empty' product, a kit under a
	// 'kits' or 'empty' one.
	kind: 'items' | 'kits' | 'empty';
	// The column members choose by, if chosen: an item added under it is
	// named from its value here.
	variantKey: string | null;
	status: 'hidden' | 'published';
}

export async function listProductOptions(): Promise<ProductOption[]> {
	const rows = await db.query.products.findMany({
		columns: { id: true, title: true, status: true },
		orderBy: (t, { asc }) => asc(t.title),
		with: {
			attributeKeys: { columns: { name: true, isVariant: true } },
			items: { columns: { id: true }, where: (t, { eq }) => eq(t.archived, false), limit: 1 },
			kits: { columns: { id: true }, where: (t, { eq }) => eq(t.archived, false), limit: 1 },
		},
	});
	return rows.map((row) => ({
		id: row.id,
		title: row.title,
		status: row.status,
		kind: row.kits.length > 0 ? 'kits' : row.items.length > 0 ? 'items' : 'empty',
		variantKey: row.attributeKeys.find((key) => key.isVariant)?.name ?? null,
	}));
}

// A product's title and its keys (variant flagged), read on the caller's
// transaction.
function productTemplate(tx: Tx, productId: number) {
	const product = tx.select({ title: products.title }).from(products).where(eq(products.id, productId)).get();
	if (!product) throw new Error(`Product ${productId} not found`);
	const keys = tx
		.select({ id: productAttributeKeys.id, name: productAttributeKeys.name, isVariant: productAttributeKeys.isVariant })
		.from(productAttributeKeys)
		.where(eq(productAttributeKeys.productId, productId))
		.all();
	return { title: product.title, keys, variant: keys.find((key) => key.isVariant) ?? null };
}

// Each item's name, product title and variant value as stored now, so a
// change can tell which names were auto (articleNames.ts) and should follow.
function autoNamedItems(tx: Tx, itemIds: number[]): Set<number> {
	if (itemIds.length === 0) return new Set();
	const rows = tx
		.select({ id: items.id, name: items.name, title: products.title, productId: items.productId })
		.from(items)
		.leftJoin(products, eq(items.productId, products.id))
		.where(inArray(items.id, itemIds))
		.all();
	const auto = new Set<number>();
	for (const row of rows) {
		const variantValue = row.productId === null ? null : variantValueOf(tx, row.id, row.productId);
		if (isAutoName(row.name, row.title, variantValue)) auto.add(row.id);
	}
	return auto;
}

function variantValueOf(tx: Tx, itemId: number, productId: number): string | null {
	const row = tx
		.select({ value: itemAttributeValues.value })
		.from(itemAttributeValues)
		.innerJoin(productAttributeKeys, eq(itemAttributeValues.attributeId, productAttributeKeys.id))
		.where(and(eq(itemAttributeValues.itemId, itemId), eq(productAttributeKeys.productId, productId), eq(productAttributeKeys.isVariant, true)))
		.get();
	return row?.value ?? null;
}

// Re-derives the names of the given (previously auto-named) items from
// their current product and variant value.
function refreshAutoNames(tx: Tx, itemIds: Iterable<number>): void {
	for (const id of itemIds) {
		const row = tx
			.select({ productId: items.productId, title: products.title })
			.from(items)
			.leftJoin(products, eq(items.productId, products.id))
			.where(eq(items.id, id))
			.get();
		if (!row || row.productId === null) continue;
		const name = autoArticleName(row.title, variantValueOf(tx, id, row.productId));
		if (name) tx.update(items).set({ name }).where(eq(items.id, id)).run();
	}
}

export class ItemInputError extends Error {}

// Creates the item with `unitCount` blank placeholder units (default 1, the
// old stockCount default) — the admin fills in brand/serial/etc. per unit
// afterwards on /admin/items/[id]/units.
//
// With a product, the item goes straight under it with a value for every
// field of its template (the variant field takes `variantValue`), and a
// blank name is derived from the product and that value (articleNames.ts).
// Without one, the name is required.
export async function createItem(input: {
	name?: string;
	imageUrl?: string | null;
	unitCount?: number;
	productId?: number | null;
	variantValue?: string | null;
}): Promise<{ id: number; unpublished: UnpublishedProduct[] }> {
	const unitCount = input.unitCount ?? 1;
	return db.transaction((tx) => {
		const template = input.productId ? productTemplate(tx, input.productId) : null;
		if (input.productId) assertProductAcceptsKind(tx, input.productId, 'item');
		const variantValue = input.variantValue?.trim() ?? '';
		const name = resolveArticleName(input.name ?? '', template?.title, template?.variant ? variantValue : null);
		if (!name) throw new ItemInputError('Give the item a name, or choose its product');

		const created = tx
			.insert(items)
			.values({ name, slug: uniqueItemSlugTx(tx, name), imageUrl: input.imageUrl?.trim() || null, productId: input.productId ?? null })
			.returning({ id: items.id })
			.get();
		if (unitCount > 0) {
			tx.insert(units).values(Array.from({ length: unitCount }, () => ({ itemId: created.id }))).run();
		}
		if (template && template.keys.length > 0) {
			tx.insert(itemAttributeValues)
				.values(template.keys.map((key) => ({ itemId: created.id, attributeId: key.id, value: key.isVariant ? variantValue : '' })))
				.run();
		}
		// A blank cell or a repeated variant value can't stay Published.
		return { id: created.id, unpublished: enforcePublishRuleTx(tx, [input.productId]) };
	});
}

function uniqueItemSlugTx(tx: Tx, name: string): string {
	const base = slugify(name);
	let candidate = base;
	for (let suffix = 2; tx.select({ id: items.id }).from(items).where(eq(items.slug, candidate)).get(); suffix++) {
		candidate = `${base}-${suffix}`;
	}
	return candidate;
}

// docs/schema.md Work item: "'Set product' reassignment must keep attribute
// values consistent" — one transaction: drop the old product's values,
// point the items at the new product, then stub in a blank value for every
// field the new product's template defines.
//
// Only items whose productId is actually *changing* get their attribute
// values wiped and re-blanked. An item already on `productId` (e.g. a
// misclick, or an explicit re-assign to the same product) is left alone —
// its existing values are already correct for that product's template, and
// wiping them would be silent, uninvited data loss.
//
// Both the products the items leave and the one they join are then held to
// the publish rule (productGuard.ts).
export async function setItemsProduct(itemIds: number[], productId: number): Promise<Consequences> {
	return db.transaction((tx) => setItemsProductTx(tx, itemIds, productId));
}

export function setItemsProductTx(tx: Tx, itemIds: number[], productId: number): Consequences {
	if (itemIds.length === 0) return noConsequences();
	{
		// Enforced on the write side, not only defended against on the read
		// side, so the invalid mixed state can't be created in the first place.
		assertProductAcceptsKind(tx, productId, 'item');

		const current = tx
			.select({ id: items.id, productId: items.productId })
			.from(items)
			.where(inArray(items.id, itemIds))
			.all();

		const changingIds = current.filter((item) => item.productId !== productId).map((item) => item.id);
		const touched = [productId, ...current.map((item) => item.productId)];
		const done = (): Consequences => ({ kits: [], unpublished: enforcePublishRuleTx(tx, touched) });
		// Auto-named items take the new product's name (their values start blank).
		const followNames = autoNamedItems(tx, changingIds);

		tx.update(items).set({ productId }).where(inArray(items.id, itemIds)).run();

		if (changingIds.length === 0) return done();

		tx.delete(itemAttributeValues).where(inArray(itemAttributeValues.itemId, changingIds)).run();

		const keys = tx
			.select({ id: productAttributeKeys.id })
			.from(productAttributeKeys)
			.where(eq(productAttributeKeys.productId, productId))
			.all();

		if (keys.length > 0) {
			tx.insert(itemAttributeValues)
				.values(changingIds.flatMap((itemId) => keys.map((key) => ({ itemId, attributeId: key.id, value: '' }))))
				.run();
		}
		refreshAutoNames(tx, followNames);
		return done();
	}
}

// null return means "no single shared product" — either the items span more
// than one product, or none of them are assigned to a product at all. Both
// are treated the same by the bulk-attributes caller: nothing to attach the
// values to.
async function sharedProductId(itemIds: number[]): Promise<number | null> {
	if (itemIds.length === 0) return null;
	const rows = await db.select({ productId: items.productId }).from(items).where(inArray(items.id, itemIds));
	const productIds = new Set(rows.map((row) => row.productId));
	if (productIds.size !== 1) return null;
	const [only] = productIds;
	return only ?? null;
}

export type BulkAttributeResult = { ok: true; unpublished: UnpublishedProduct[] } | { ok: false; error: 'no_shared_product' | 'unknown_key' };

// The selection bar's Set attributes (docs/schema.md's "attribute editing
// entry points", bulk). Applies every key/value pair to every selected
// item, after confirming they all share one product (one attribute
// template). Only that product's existing keys: new columns are added in the
// product's edit mode, never from here. Auto-named items (articleNames.ts)
// follow a changed variant value.
export async function setBulkAttributeValues(itemIds: number[], values: WizardAttribute[]): Promise<BulkAttributeResult> {
	const productId = await sharedProductId(itemIds);
	if (productId === null) return { ok: false, error: 'no_shared_product' };

	return db.transaction((tx): BulkAttributeResult => {
		const keyIds = new Map(
			tx.select({ id: productAttributeKeys.id, name: productAttributeKeys.name }).from(productAttributeKeys).where(eq(productAttributeKeys.productId, productId)).all().map((key) => [key.name, key.id]),
		);
		const pairs = values.map(({ key, value }) => ({ key: key.trim(), value: value.trim() })).filter((pair) => pair.key);
		if (pairs.some((pair) => !keyIds.has(pair.key))) return { ok: false, error: 'unknown_key' };

		const followNames = autoNamedItems(tx, itemIds);
		for (const { key, value } of pairs) {
			tx.insert(itemAttributeValues)
				.values(itemIds.map((itemId) => ({ itemId, attributeId: keyIds.get(key)!, value })))
				.onConflictDoUpdate({
					target: [itemAttributeValues.itemId, itemAttributeValues.attributeId],
					set: { value },
				})
				.run();
		}
		refreshAutoNames(tx, followNames);
		// e.g. two items given the same variant value
		return { ok: true, unpublished: enforcePublishRuleTx(tx, [productId]) };
	});
}

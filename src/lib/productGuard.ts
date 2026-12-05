// The catalogue's one rule about what members see: a Published product never
// has a blocking issue (productReadiness.ts). Every write that can change a
// product's contents runs through here, on its own transaction:
//
//   archive (Delete)   items also leave every kit they were in
//   Set product        both the products they leave and the one they join
//   Set attributes     the items' product
//   Add item / kit     the product they go under
//   Save               the product being saved (productSave.ts)
//
// enforcePublishRuleTx re-reads each touched product as it now stands and
// moves a Published one with a blocking issue back to Unpublished, saying
// which and why. The admin's change always goes through; nothing is refused.
//
// preview() runs the very same write and rolls it back, so the warning a
// dialog shows before Delete or Set product is exactly what would happen.
import { db, type Tx } from '../db/client';
import { itemAttributeValues, items, kitComponents, kits, productAttributeKeys, products } from '../db/schema';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { blockingIssues, listingIssues, type ListingIssue } from './productReadiness';

export interface UnpublishedProduct {
	id: number;
	title: string;
	// The blocking issues' labels, e.g. "A kit is empty".
	reasons: string[];
}

// A kit that lost items because they were deleted.
export interface ChangedKit {
	id: number;
	name: string;
	productTitle: string | null;
	// Items left in it (lines, not quantities); 0 means it is now empty.
	left: number;
}

export interface Consequences {
	kits: ChangedKit[];
	unpublished: UnpublishedProduct[];
}

export const noConsequences = (): Consequences => ({ kits: [], unpublished: [] });

// A product's listing issues as it stands in this transaction. Deleted
// (archived) items and kits don't count, nor do archived items in a kit.
export function productIssuesTx(tx: Tx, productId: number): { title: string; status: 'hidden' | 'published'; issues: ListingIssue[] } | null {
	const product = tx
		.select({ title: products.title, status: products.status, thumbnailImageUrl: products.thumbnailImageUrl, description: products.description, categoryId: products.categoryId })
		.from(products)
		.where(eq(products.id, productId))
		.get();
	if (!product) return null;

	const keys = tx
		.select({ name: productAttributeKeys.name, isVariant: productAttributeKeys.isVariant })
		.from(productAttributeKeys)
		.where(eq(productAttributeKeys.productId, productId))
		.orderBy(asc(productAttributeKeys.sortOrder))
		.all();
	const ownItems = tx.select({ id: items.id }).from(items).where(and(eq(items.productId, productId), eq(items.archived, false))).all();
	const values = ownItems.length
		? tx
				.select({ itemId: itemAttributeValues.itemId, key: productAttributeKeys.name, value: itemAttributeValues.value })
				.from(itemAttributeValues)
				.innerJoin(productAttributeKeys, eq(itemAttributeValues.attributeId, productAttributeKeys.id))
				.where(and(inArray(itemAttributeValues.itemId, ownItems.map((item) => item.id)), eq(productAttributeKeys.productId, productId)))
				.all()
		: [];
	const ownKits = tx.select({ id: kits.id, label: kits.label }).from(kits).where(and(eq(kits.productId, productId), eq(kits.archived, false))).all();

	const issues = listingIssues({
		thumbnailImageUrl: product.thumbnailImageUrl,
		description: product.description,
		categoryId: product.categoryId,
		keys,
		items: ownItems.map((item) => ({ attributes: values.filter((value) => value.itemId === item.id) })),
		kits: ownKits.map((kit) => ({ label: kit.label, componentCount: activeComponentCount(tx, kit.id) })),
	});
	return { title: product.title, status: product.status, issues };
}

function activeComponentCount(tx: Tx, kitId: number): number {
	return tx
		.select({ id: kitComponents.id })
		.from(kitComponents)
		.innerJoin(items, eq(kitComponents.itemId, items.id))
		.where(and(eq(kitComponents.kitId, kitId), eq(items.archived, false)))
		.all().length;
}

// The rule itself. Takes every product a write touched (nulls and repeats
// are fine) and returns the ones it had to unpublish.
export function enforcePublishRuleTx(tx: Tx, productIds: Iterable<number | null | undefined>): UnpublishedProduct[] {
	const unpublished: UnpublishedProduct[] = [];
	for (const id of new Set([...productIds].filter((id): id is number => typeof id === 'number'))) {
		const current = productIssuesTx(tx, id);
		if (!current || current.status !== 'published') continue;
		const blocking = blockingIssues(current.issues);
		if (blocking.length === 0) continue;
		tx.update(products).set({ status: 'hidden', updatedAt: new Date() }).where(eq(products.id, id)).run();
		unpublished.push({ id, title: current.title, reasons: blocking.map((issue) => issue.label) });
	}
	return unpublished;
}

// Deleting an item takes it out of every kit that holds it: a kit never
// points at something that can't be rented. Returns the (current) kits that
// changed, with how many items each has left.
export function detachItemsFromKitsTx(tx: Tx, itemIds: number[]): (ChangedKit & { productId: number | null })[] {
	if (itemIds.length === 0) return [];
	const affected = tx
		.selectDistinct({ id: kits.id, name: kits.name, productId: kits.productId, productTitle: products.title })
		.from(kitComponents)
		.innerJoin(kits, eq(kitComponents.kitId, kits.id))
		.leftJoin(products, eq(kits.productId, products.id))
		.where(and(inArray(kitComponents.itemId, itemIds), eq(kits.archived, false)))
		.all();
	tx.delete(kitComponents).where(inArray(kitComponents.itemId, itemIds)).run();
	return affected.map((kit) => ({ ...kit, productTitle: kit.productTitle ?? null, left: activeComponentCount(tx, kit.id) }));
}

// Runs `write` in a transaction and always rolls it back: what it returns
// describes what the real write would do, against the data as it is now.
const ROLLBACK = Symbol('preview rollback');
export function preview<T>(write: (tx: Tx) => T): T {
	let result: { value: T } | null = null;
	try {
		db.transaction((tx) => {
			result = { value: write(tx) };
			throw ROLLBACK;
		});
	} catch (error) {
		if (error !== ROLLBACK) throw error;
	}
	return (result as { value: T } | null)!.value;
}

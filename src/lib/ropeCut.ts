// "Cut rope" — the one way a unit changes which item it belongs to.
//
// A rope that's cut shorter (e.g. after core damage near one end) is no
// longer the item it was: members choose ropes by length in the shop, and
// rentals reference items, never units (see AGENTS.md), so a 58 m rope must
// be a unit of a "58 m" item, not a unit of the 60 m item with a note. This
// moves the unit to the sibling item (same product, same attribute values
// except Length) for the new length, creating that item if there isn't one
// yet, and posts the cut as a note on the unit.
//
// What counts as a rope: an item whose product is in the category with slug
// `ropes` AND has a Length attribute whose value is in metres. Both are
// needed — slings have a Length too (in cm, and in another category), and
// the Ropes category also holds products without a length. Renaming the
// category's slug turns the tool off for every rope.
import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import { db, type Tx } from '../db/client';
import { categories, itemAttributeValues, items, messages, productAttributeKeys, products, units } from '../db/schema';

export const ROPE_CATEGORY_SLUG = 'ropes';

type Executor = Pick<typeof db, 'select'> | Tx;

// The product's Length key, matched case-insensitively since admins type
// attribute names freehand.
const isLengthKey = sql`lower(trim(${productAttributeKeys.name})) = 'length'`;

/** "58", "58 m", "58m", "58,5 m" → metres; anything else (incl. "60 cm") → null. */
export function parseMetres(value: string): number | null {
	const match = /^\s*(\d+(?:[.,]\d+)?)\s*(?:m|meters?|metres?)?\s*$/i.exec(value);
	if (!match) return null;
	const metres = Number(match[1].replace(',', '.'));
	return metres > 0 ? metres : null;
}

export function formatMetres(metres: number): string {
	return `${Number(metres.toFixed(2))} m`;
}

/**
 * The current length (metres) of every given item that is a rope — items
 * that aren't ropes are absent from the map. Used both to decide which
 * units get the "Cut rope" button and, by cutRope, to validate a cut.
 */
export function getRopeLengths(itemIds: number[], executor: Executor = db): Map<number, number> {
	const lengths = new Map<number, number>();
	if (itemIds.length === 0) return lengths;
	const rows = executor
		.select({ itemId: items.id, value: itemAttributeValues.value })
		.from(items)
		.innerJoin(products, eq(items.productId, products.id))
		.innerJoin(categories, eq(products.categoryId, categories.id))
		.innerJoin(productAttributeKeys, and(eq(productAttributeKeys.productId, products.id), isLengthKey))
		.innerJoin(itemAttributeValues, and(eq(itemAttributeValues.itemId, items.id), eq(itemAttributeValues.attributeId, productAttributeKeys.id)))
		.where(and(inArray(items.id, itemIds), eq(categories.slug, ROPE_CATEGORY_SLUG)))
		.all();
	for (const row of rows) {
		const metres = parseMetres(row.value);
		if (metres !== null) lengths.set(row.itemId, metres);
	}
	return lengths;
}

// The new item's admin-only name: the old name with its length swapped
// ("Dynamic Climbing Rope 60m" → "Dynamic Climbing Rope 58m"), or the new
// length appended when the name doesn't mention the old one.
export function nameForLength(name: string, from: number, to: number): string {
	let replaced = false;
	const renamed = name.replace(/(\d+(?:[.,]\d+)?)(\s?)m\b/gi, (whole, number: string, space: string) => {
		if (replaced || Number(number.replace(',', '.')) !== from) return whole;
		replaced = true;
		return `${Number(to.toFixed(2))}${space}m`;
	});
	return replaced ? renamed : `${name} (${formatMetres(to)})`;
}

function slugify(input: string): string {
	return (
		input
			.toLowerCase()
			.trim()
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-+|-+$/g, '') || 'item'
	);
}

function uniqueItemSlug(tx: Tx, name: string): string {
	const base = slugify(name);
	let candidate = base;
	for (let suffix = 2; tx.select({ id: items.id }).from(items).where(eq(items.slug, candidate)).get(); suffix++) {
		candidate = `${base}-${suffix}`;
	}
	return candidate;
}

/** attributeId → value, per item. */
function attributeValuesOf(tx: Tx, itemIds: number[]): Map<number, Map<number, string>> {
	const byItem = new Map<number, Map<number, string>>(itemIds.map((id) => [id, new Map()]));
	if (itemIds.length === 0) return byItem;
	const rows = tx.select().from(itemAttributeValues).where(inArray(itemAttributeValues.itemId, itemIds)).all();
	for (const row of rows) byItem.get(row.itemId)?.set(row.attributeId, row.value.trim());
	return byItem;
}

export interface RopeCutResult {
	fromItemId: number;
	toItemId: number;
	// True when no item existed for the new length and one was made.
	createdItem: boolean;
}

/**
 * Cuts a rope unit to `newLength` (metres, as typed: "58" or "58 m") and
 * moves it to the item for that length — in one transaction, with a note on
 * the unit recording the cut and the optional reason. The old item's stock
 * drops by one and the new item's rises by one, since both are derived from
 * active units; if the old item's bookings no longer fit, its units page
 * says so (getOverbookedOrders).
 *
 * The target is an unarchived item of the same product whose attribute
 * values all match the unit's current item except Length, which must equal
 * the new length. If none exists, one is created with the current item's
 * image and attribute values and the new Length — so it shows up in the
 * shop as a new variant of the same product straight away.
 *
 * Returns null if the unit doesn't exist; throws an admin-readable Error
 * for anything else that stops the cut.
 */
export function cutRope(
	unitId: number,
	newLength: string,
	author: { id: string; name: string },
	reason = '',
): RopeCutResult | null {
	return db.transaction((tx) => {
		const unit = tx.select().from(units).where(eq(units.id, unitId)).get();
		if (!unit) return null;
		if (unit.status === 'retired') throw new Error("A retired unit can't be cut.");

		const current = getRopeLengths([unit.itemId], tx).get(unit.itemId);
		if (current === undefined) {
			throw new Error('Only ropes can be cut: an item in the Ropes category with a Length in metres.');
		}
		const to = parseMetres(newLength);
		if (to === null) throw new Error('Enter the new length in metres, e.g. 58.');
		if (to >= current) throw new Error(`The new length must be shorter than ${formatMetres(current)}.`);

		const source = tx.select().from(items).where(eq(items.id, unit.itemId)).get()!;
		// getRopeLengths only returns items with a product.
		const productId = source.productId!;
		const keys = tx
			.select({ id: productAttributeKeys.id, isLength: sql<number>`${isLengthKey}` })
			.from(productAttributeKeys)
			.where(eq(productAttributeKeys.productId, productId))
			.all();
		const lengthKeyIds = new Set(keys.filter((key) => key.isLength).map((key) => key.id));

		const siblings = tx
			.select({ id: items.id, name: items.name })
			.from(items)
			.where(and(eq(items.productId, productId), eq(items.archived, false), ne(items.id, source.id)))
			.orderBy(items.id)
			.all();
		const values = attributeValuesOf(tx, [source.id, ...siblings.map((sibling) => sibling.id)]);
		const sourceValues = values.get(source.id)!;
		const matches = (itemId: number) => {
			const own = values.get(itemId)!;
			return keys.every((key) =>
				lengthKeyIds.has(key.id) ? parseMetres(own.get(key.id) ?? '') === to : (own.get(key.id) ?? '') === (sourceValues.get(key.id) ?? ''),
			);
		};

		let target = siblings.find((sibling) => matches(sibling.id));
		const createdItem = !target;
		if (!target) {
			const name = nameForLength(source.name, current, to);
			const created = tx
				.insert(items)
				.values({ productId, name, slug: uniqueItemSlug(tx, name), imageUrl: source.imageUrl })
				.returning({ id: items.id, name: items.name })
				.get();
			if (keys.length > 0) {
				tx.insert(itemAttributeValues)
					.values(
						keys.map((key) => ({
							itemId: created.id,
							attributeId: key.id,
							value: lengthKeyIds.has(key.id) ? formatMetres(to) : (sourceValues.get(key.id) ?? ''),
						})),
					)
					.run();
			}
			target = created;
		}

		tx.update(units).set({ itemId: target.id }).where(eq(units.id, unitId)).run();
		const trimmedReason = reason.trim();
		const content = `Cut ${formatMetres(current)} → ${formatMetres(to)}, moved from "${source.name}" to "${target.name}"${trimmedReason ? ` — ${trimmedReason}` : ''}`;
		tx.insert(messages).values({ content, authorName: author.name, authorId: author.id, unitId }).run();

		return { fromItemId: source.id, toItemId: target.id, createdItem };
	});
}

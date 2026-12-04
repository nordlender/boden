// The catalogue's product edit mode saves everything at once: the details,
// new attribute columns, the variant, every row's values and name, new rows,
// and each kit's label and contents (productSaveForm.ts parses the form).
// One transaction, so a half-applied edit can't happen.
//
// Publishing is guarded here (the editor also checks as you type): a
// product whose saved state would still have a blocking issue
// (productReadiness.ts) isn't published. Everything else is saved and the
// product stays Unpublished, and the caller reports why, so nothing the
// admin typed is lost.
import { db, type Tx } from '../db/client';
import { items, itemAttributeValues, products, productAttributeKeys, productLinks, kits, kitComponents, units } from '../db/schema';
import { and, eq, inArray } from 'drizzle-orm';
import { applyVariantKeys, assertValidClassification, insertAttributeKeys, insertLinks, ProductInputError, uniqueProductSlug } from './products';
import { assertProductAcceptsKind, ProductKindConflictError } from './wizardArticles';
import { blockingIssues, listingIssues, type ListingIssue } from './productReadiness';
import { resolveArticleName } from './articleNames';
import type { ProductSaveInput } from './productSaveForm';

// Why a save was refused, as a stable code: the save route sends the admin
// back to edit mode with it (?error=<code>), and ProductEditor words it.
export type SaveErrorCode = 'product_gone' | 'no_such_column' | 'column_exists' | 'row_moved' | 'component_gone' | 'kind_conflict' | 'invalid';

export type SaveProductResult =
	| { ok: true; status: 'hidden' | 'published'; blocked: ListingIssue[] }
	| { ok: false; error: string; code: SaveErrorCode };

class SaveError extends ProductInputError {
	constructor(
		readonly code: SaveErrorCode,
		message: string,
	) {
		super(message);
	}
}

function slugBase(name: string, fallback: string): string {
	return name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).join('-') || fallback;
}

// Items and kits each keep a unique slug; checked on the save's own
// transaction so two saves can't pick the same one.
function uniqueSlug(tx: Tx, table: typeof items | typeof kits, name: string, fallback: string): string {
	const base = slugBase(name, fallback);
	let candidate = base;
	for (let suffix = 2; tx.select({ id: table.id }).from(table).where(eq(table.slug, candidate)).get(); suffix++) {
		candidate = `${base}-${suffix}`;
	}
	return candidate;
}

export async function saveProduct(productId: number, input: ProductSaveInput): Promise<SaveProductResult> {
	try {
		return db.transaction((tx) => save(tx, productId, input));
	} catch (error) {
		if (error instanceof SaveError) return { ok: false, error: error.message, code: error.code };
		// e.g. a sub-category from another category (assertValidClassification)
		if (error instanceof ProductInputError) return { ok: false, error: error.message, code: 'invalid' };
		if (error instanceof ProductKindConflictError) return { ok: false, error: 'A product holds items or kits, not both', code: 'kind_conflict' };
		throw error;
	}
}

function save(tx: Tx, productId: number, input: ProductSaveInput): SaveProductResult {
	const product = tx.select({ id: products.id }).from(products).where(eq(products.id, productId)).get();
	if (!product) throw new SaveError('product_gone', 'That product no longer exists');

	// --- Columns -----------------------------------------------------------
	const existingKeys = tx
		.select({ id: productAttributeKeys.id, name: productAttributeKeys.name, isVariant: productAttributeKeys.isVariant })
		.from(productAttributeKeys)
		.where(eq(productAttributeKeys.productId, productId))
		.all();
	// A new column may not repeat an existing one, in any case: its cells
	// would be read as that column's and overwrite its values.
	const existingNames = new Set(existingKeys.map((key) => key.name.toLocaleLowerCase()));
	const clash = input.newKeys.find((name) => existingNames.has(name.toLocaleLowerCase()));
	if (clash) throw new SaveError('column_exists', `There is already a ${clash} column`);
	const newKeys = input.newKeys;
	const keyNames = [...existingKeys.map((key) => key.name), ...newKeys];
	const currentVariant = existingKeys.find((key) => key.isVariant)?.name ?? null;
	const variant = input.variantKey === undefined ? currentVariant : input.variantKey;
	if (variant && !keyNames.includes(variant)) throw new SaveError('no_such_column', `There is no ${variant} column`);

	// --- What's in it -------------------------------------------------------
	const ownItems = tx.select({ id: items.id }).from(items).where(and(eq(items.productId, productId), eq(items.archived, false))).all();
	const ownKits = tx.select({ id: kits.id }).from(kits).where(and(eq(kits.productId, productId), eq(kits.archived, false))).all();
	const ownItemIds = new Set(ownItems.map((row) => row.id));
	const ownKitIds = new Set(ownKits.map((row) => row.id));
	for (const row of input.items) {
		if (row.ref.kind === 'existing' && !ownItemIds.has(row.ref.id)) throw new SaveError('row_moved', 'An item is no longer under this product');
	}
	for (const row of input.kits) {
		if (row.ref.kind === 'existing' && !ownKitIds.has(row.ref.id)) throw new SaveError('row_moved', 'A kit is no longer under this product');
	}
	if (input.items.some((row) => row.ref.kind === 'new')) assertProductAcceptsKind(tx, productId, 'item');
	if (input.kits.some((row) => row.ref.kind === 'new')) assertProductAcceptsKind(tx, productId, 'kit');

	// Every component must be a real, current item.
	const componentIds = [...new Set(input.kits.flatMap((kit) => kit.components.map((component) => component.itemId)))];
	if (componentIds.length > 0) {
		const usable = tx.select({ id: items.id }).from(items).where(and(inArray(items.id, componentIds), eq(items.archived, false))).all();
		if (usable.length !== componentIds.length) throw new SaveError('component_gone', 'A kit holds an item that no longer exists');
	}

	// --- Publish guard ------------------------------------------------------
	// The state after this save: submitted rows, plus any of its items or kits
	// the form didn't send (as they are in the database).
	const submittedItemIds = new Set(input.items.flatMap((row) => (row.ref.kind === 'existing' ? [row.ref.id] : [])));
	const unsentItemIds = [...ownItemIds].filter((id) => !submittedItemIds.has(id));
	const unsentValues = unsentItemIds.length
		? tx
				.select({ itemId: itemAttributeValues.itemId, key: productAttributeKeys.name, value: itemAttributeValues.value })
				.from(itemAttributeValues)
				.innerJoin(productAttributeKeys, eq(itemAttributeValues.attributeId, productAttributeKeys.id))
				.where(inArray(itemAttributeValues.itemId, unsentItemIds))
				.all()
		: [];
	const readinessItems = [
		...input.items.map((row) => ({ attributes: [...row.values].map(([key, value]) => ({ key, value })) })),
		...unsentItemIds.map((id) => ({ attributes: unsentValues.filter((value) => value.itemId === id) })),
	];
	const submittedKitIds = new Set(input.kits.flatMap((row) => (row.ref.kind === 'existing' ? [row.ref.id] : [])));
	const unsentKitIds = [...ownKitIds].filter((id) => !submittedKitIds.has(id));
	const unsentKits = unsentKitIds.map((id) => ({
		label: tx.select({ label: kits.label }).from(kits).where(eq(kits.id, id)).get()?.label ?? null,
		componentCount: tx.select({ id: kitComponents.id }).from(kitComponents).where(eq(kitComponents.kitId, id)).all().length,
	}));
	const issues = listingIssues({
		thumbnailImageUrl: input.details.thumbnailImageUrl ?? null,
		description: input.details.description ?? null,
		categoryId: input.details.categoryId ?? null,
		keys: keyNames.map((name) => ({ name, isVariant: name === variant })),
		items: readinessItems,
		kits: [...input.kits.map((kit) => ({ label: kit.label, componentCount: kit.components.length })), ...unsentKits],
	});
	const blocked = input.details.status === 'published' ? blockingIssues(issues) : [];
	const status = blocked.length > 0 ? 'hidden' : (input.details.status ?? 'hidden');

	// --- Details ------------------------------------------------------------
	assertValidClassification(tx, input.details.categoryId, input.details.subcategoryId);
	const title = input.details.title;
	tx.update(products)
		.set({
			slug: uniqueProductSlug(tx, title, productId),
			title,
			description: input.details.description?.trim() || null,
			categoryId: input.details.categoryId ?? null,
			subcategoryId: input.details.subcategoryId ?? null,
			status,
			thumbnailImageUrl: input.details.thumbnailImageUrl?.trim() || null,
			updatedAt: new Date(),
		})
		.where(eq(products.id, productId))
		.run();
	tx.delete(productLinks).where(eq(productLinks.productId, productId)).run();
	insertLinks(tx, productId, input.details.links);

	// --- Columns and variant ------------------------------------------------
	insertAttributeKeys(tx, productId, newKeys);
	if (input.variantKey !== undefined) applyVariantKeys(tx, productId, variant ? [variant] : []);
	const keyIds = new Map(
		tx.select({ id: productAttributeKeys.id, name: productAttributeKeys.name }).from(productAttributeKeys).where(eq(productAttributeKeys.productId, productId)).all().map((key) => [key.name, key.id]),
	);

	const writeValues = (itemId: number, values: Map<string, string>) => {
		for (const name of keyNames) {
			const attributeId = keyIds.get(name)!;
			const value = values.get(name) ?? '';
			tx.insert(itemAttributeValues)
				.values({ itemId, attributeId, value })
				.onConflictDoUpdate({ target: [itemAttributeValues.itemId, itemAttributeValues.attributeId], set: { value } })
				.run();
		}
	};

	// --- Items --------------------------------------------------------------
	for (const row of input.items) {
		const name = resolveArticleName(row.name, title, variant ? row.values.get(variant) : null);
		if (row.ref.kind === 'existing') {
			// A row only sends the cells it has; keep the stored value of any
			// other column rather than blanking it.
			const stored = tx
				.select({ key: productAttributeKeys.name, value: itemAttributeValues.value })
				.from(itemAttributeValues)
				.innerJoin(productAttributeKeys, eq(itemAttributeValues.attributeId, productAttributeKeys.id))
				.where(eq(itemAttributeValues.itemId, row.ref.id))
				.all();
			const values = new Map(stored.map((cell) => [cell.key, cell.value]));
			for (const [key, value] of row.values) values.set(key, value);
			tx.update(items).set({ name }).where(eq(items.id, row.ref.id)).run();
			writeValues(row.ref.id, values);
		} else {
			const created = tx
				.insert(items)
				.values({ name, slug: uniqueSlug(tx, items, name, 'item'), productId })
				.returning({ id: items.id })
				.get();
			// One placeholder unit, same as Add item: its details are filled in
			// on the item's units page.
			tx.insert(units).values({ itemId: created.id }).run();
			writeValues(created.id, row.values);
		}
	}

	// --- Kits ---------------------------------------------------------------
	for (const row of input.kits) {
		const name = resolveArticleName(row.name, title, row.label);
		let kitId: number;
		if (row.ref.kind === 'existing') {
			kitId = row.ref.id;
			tx.update(kits).set({ name, label: row.label || null }).where(eq(kits.id, kitId)).run();
			tx.delete(kitComponents).where(eq(kitComponents.kitId, kitId)).run();
		} else {
			kitId = tx
				.insert(kits)
				.values({ name, label: row.label || null, slug: uniqueSlug(tx, kits, name, 'kit'), productId })
				.returning({ id: kits.id })
				.get().id;
		}
		if (row.components.length > 0) {
			tx.insert(kitComponents).values(row.components.map((component) => ({ kitId, itemId: component.itemId, quantity: component.quantity }))).run();
		}
	}

	return { ok: true, status, blocked };
}

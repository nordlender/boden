// Admin authoring layer for sets in the catalogue (/admin/products; issue #214) — mirrors
// wizard.ts's shape (list/create/bulk-assign) for the `sets` table; archive
// and "Set image" are shared with items in wizardVariants.ts.
// Kept separate from sets.ts: that file is the schema-level "resolve a set
// to its components" API shared by cart/orders/reservation/shop, not the
// admin-authoring surface.
import { db, type Tx } from '../db/client';
import { items, products, sets, setItems } from '../db/schema';
import { eq, and, inArray } from 'drizzle-orm';
import { getHandedOut } from './availability';
import { itemStockExtras } from './units';
import { computeSetAvailability, getSetComponentDisplayBulk, type SetComponentDisplay } from './sets';
import { assertProductAcceptsKind } from './wizardVariants';
import { autoVariantName, isAutoName, resolveVariantName } from './variantNames';

export interface WizardSet {
	id: number;
	name: string;
	label: string | null;
	imageUrl: string | null;
	productId: number | null;
	productTitle?: string;
	// Real availability: whole sets that could be assembled from what's on
	// the shelf right now — see src/lib/availability.ts.
	inStock: number;
	totalStock: number;
	components: WizardSetComponent[];
	hasArchivedComponent: boolean;
	includes: SetComponentDisplay[];
}

export interface WizardSetComponent {
	itemId: number;
	name: string;
	productTitle?: string;
	imageUrl: string | null;
	archived: boolean;
	quantity: number;
}

function slugify(input: string): string {
	const base = input
		.toLowerCase()
		.trim()
		// Collapses every run of non-alphanumeric characters (globally) into
		// one dash first, so by construction there's at most one leading and
		// one trailing dash left to trim — no `+` needed on these two, which
		// is what keeps them out of super-linear-backtracking territory.
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-/, '')
		.replace(/-$/, '');
	return base || 'set';
}

export async function getWizardSets(): Promise<{ unassigned: WizardSet[]; assigned: WizardSet[] }> {
	const rows = await db.query.sets.findMany({
		where: (t, { eq }) => eq(t.archived, false),
		orderBy: (t, { asc }) => asc(t.id),
		with: {
			product: true,
			setItems: { with: { item: { extras: itemStockExtras, with: { product: true } } } },
		},
	});

	const componentItemIds = rows.flatMap((row) => row.setItems.map((setItem) => setItem.itemId));
	// Real availability (on the shelf now) — see src/lib/availability.ts.
	const handedOut = getHandedOut(componentItemIds);
	const includesBySet = await getSetComponentDisplayBulk(rows.map((row) => row.id));

	const wizardSets: WizardSet[] = rows.map((row) => {
		const { stockCount, inStock } = computeSetAvailability(
			row.setItems.map((setItem) => ({ itemId: setItem.itemId, quantity: setItem.quantity, stockCount: setItem.item.stockCount })),
			handedOut,
		);
		return {
			id: row.id,
			name: row.name,
			label: row.label,
			imageUrl: row.imageUrl,
			productId: row.productId,
			productTitle: row.product?.title,
			inStock,
			totalStock: stockCount,
			components: row.setItems.map((setItem) => ({
				itemId: setItem.itemId,
				name: setItem.item.name,
				productTitle: setItem.item.product?.title,
				imageUrl: setItem.item.imageUrl,
				archived: setItem.item.archived,
				quantity: setItem.quantity,
			})),
			hasArchivedComponent: row.setItems.some((setItem) => setItem.item.archived),
			includes: includesBySet.get(row.id) ?? [],
		};
	});

	return {
		unassigned: wizardSets.filter((set) => set.productId === null),
		assigned: wizardSets.filter((set) => set.productId !== null),
	};
}

// Candidate items for the component picker — every non-archived item,
// regardless of product assignment (an unassigned item can still be added;
// getSetComponentDisplayBulk just falls back to its internal name until
// it's assigned, same fallback sets.ts's SetChildDetail uses).
export async function listComponentItemOptions(): Promise<{ id: number; name: string; productTitle?: string }[]> {
	const rows = await db.query.items.findMany({
		where: (t, { eq }) => eq(t.archived, false),
		orderBy: (t, { asc }) => asc(t.name),
		with: { product: true },
	});
	return rows.map((row) => ({ id: row.id, name: row.name, productTitle: row.product?.title }));
}

export class SetInputError extends Error {}

// Add set: with a product the set goes straight under it, and a blank name
// is derived from the product and the set's label (variantNames.ts).
// `components` is its optional starting contents; the same item twice is
// one row with the quantities added. Without a product the name is required.
export async function createSet(input: {
	name?: string;
	imageUrl?: string | null;
	productId?: number | null;
	label?: string | null;
	components?: { itemId: number; quantity: number }[];
}): Promise<number> {
	const label = input.label?.trim() || null;
	const contents = new Map<number, number>();
	for (const { itemId, quantity } of input.components ?? []) contents.set(itemId, (contents.get(itemId) ?? 0) + quantity);

	return db.transaction((tx) => {
		let productTitle: string | null = null;
		if (input.productId) {
			productTitle = tx.select({ title: products.title }).from(products).where(eq(products.id, input.productId)).get()?.title ?? null;
			if (productTitle === null) throw new SetInputError('That product no longer exists');
			assertProductAcceptsKind(tx, input.productId, 'set');
		}
		const name = resolveVariantName(input.name ?? '', productTitle, label);
		if (!name) throw new SetInputError('Give the set a name, or choose its product');

		if (contents.size > 0) {
			const ids = [...contents.keys()];
			const usable = tx.select({ id: items.id }).from(items).where(and(inArray(items.id, ids), eq(items.archived, false))).all();
			if (usable.length !== ids.length) throw new SetInputError('A chosen item no longer exists');
		}

		const created = tx
			.insert(sets)
			.values({ name, slug: uniqueSetSlugTx(tx, name), label, imageUrl: input.imageUrl?.trim() || null, productId: input.productId ?? null })
			.returning({ id: sets.id })
			.get();
		if (contents.size > 0) {
			tx.insert(setItems).values([...contents].map(([itemId, quantity]) => ({ setId: created.id, itemId, quantity }))).run();
		}
		return created.id;
	});
}

function uniqueSetSlugTx(tx: Tx, name: string): string {
	const base = slugify(name);
	let candidate = base;
	for (let suffix = 2; tx.select({ id: sets.id }).from(sets).where(eq(sets.slug, candidate)).get(); suffix++) {
		candidate = `${base}-${suffix}`;
	}
	return candidate;
}

// No attribute fan-out to worry about on reassignment (unlike
// wizard.ts's setItemsProduct) — sets don't own attribute values. Same
// no-mixing guard as setItemsProduct, from the other side. Auto-named sets
// take the new product's name.
export async function setSetsProduct(setIds: number[], productId: number): Promise<void> {
	if (setIds.length === 0) return;

	db.transaction((tx) => {
		assertProductAcceptsKind(tx, productId, 'set');
		const target = tx.select({ title: products.title }).from(products).where(eq(products.id, productId)).get();
		const current = tx
			.select({ id: sets.id, name: sets.name, label: sets.label, title: products.title })
			.from(sets)
			.leftJoin(products, eq(sets.productId, products.id))
			.where(inArray(sets.id, setIds))
			.all();
		tx.update(sets).set({ productId }).where(inArray(sets.id, setIds)).run();
		for (const set of current) {
			if (!target || !isAutoName(set.name, set.title, set.label)) continue;
			tx.update(sets).set({ name: autoVariantName(target.title, set.label) }).where(eq(sets.id, set.id)).run();
		}
	});
}

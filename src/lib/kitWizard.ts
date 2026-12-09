// Admin authoring layer for kits in the catalogue (/admin/products; issue #214) — mirrors
// wizard.ts's shape (list/create/bulk-assign) for the `kits` table; archive
// and "Set image" are shared with items in wizardArticles.ts.
// Kept separate from kits.ts: that file is the schema-level "resolve a kit
// to its components" API shared by cart/orders/reservation/shop, not the
// admin-authoring surface.
import { db, type Tx } from '../db/client';
import { items, products, kits, kitComponents } from '../db/schema';
import { eq, and, inArray } from 'drizzle-orm';
import { enforcePublishRuleTx, noConsequences, type Consequences, type UnpublishedProduct } from './productGuard';
import { getHandedOut } from './availability';
import { itemStockExtras } from './units';
import { computeKitAvailability, getKitComponentDisplayBulk, type KitComponentDisplay } from './kits';
import { assertProductAcceptsKind } from './wizardArticles';
import { autoArticleName, isAutoName, resolveArticleName } from './articleNames';

export interface WizardKit {
	id: number;
	name: string;
	label: string | null;
	imageUrl: string | null;
	// Whether the shop page also shows the components' photos (schema.ts's
	// kits.includeComponentPhotos).
	includeComponentPhotos: boolean;
	productId: number | null;
	productTitle?: string;
	// Real availability: whole kits that could be assembled from what's on
	// the shelf right now — see src/lib/availability.ts.
	inStock: number;
	totalStock: number;
	components: WizardKitComponent[];
	hasArchivedComponent: boolean;
	includes: KitComponentDisplay[];
}

export interface WizardKitComponent {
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
	return base || 'kit';
}

export async function getWizardKits(): Promise<{ unassigned: WizardKit[]; assigned: WizardKit[] }> {
	const rows = await db.query.kits.findMany({
		where: (t, { eq }) => eq(t.archived, false),
		orderBy: (t, { asc }) => asc(t.id),
		with: {
			product: true,
			kitComponents: { with: { item: { extras: itemStockExtras, with: { product: true } } } },
		},
	});

	const componentItemIds = rows.flatMap((row) => row.kitComponents.map((setItem) => setItem.itemId));
	// Real availability (on the shelf now) — see src/lib/availability.ts.
	const handedOut = getHandedOut(componentItemIds);
	const includesByKit = await getKitComponentDisplayBulk(rows.map((row) => row.id));

	const wizardKits: WizardKit[] = rows.map((row) => {
		const { stockCount, inStock } = computeKitAvailability(
			row.kitComponents.map((setItem) => ({ itemId: setItem.itemId, quantity: setItem.quantity, stockCount: setItem.item.stockCount })),
			handedOut,
		);
		return {
			id: row.id,
			name: row.name,
			label: row.label,
			imageUrl: row.imageUrl,
			includeComponentPhotos: row.includeComponentPhotos,
			productId: row.productId,
			productTitle: row.product?.title,
			inStock,
			totalStock: stockCount,
			components: row.kitComponents.map((setItem) => ({
				itemId: setItem.itemId,
				name: setItem.item.name,
				productTitle: setItem.item.product?.title,
				imageUrl: setItem.item.imageUrl,
				archived: setItem.item.archived,
				quantity: setItem.quantity,
			})),
			hasArchivedComponent: row.kitComponents.some((setItem) => setItem.item.archived),
			includes: includesByKit.get(row.id) ?? [],
		};
	});

	return {
		unassigned: wizardKits.filter((kit) => kit.productId === null),
		assigned: wizardKits.filter((kit) => kit.productId !== null),
	};
}

// Candidate items for the component picker — every non-archived item,
// regardless of product assignment (an unassigned item can still be added;
// getKitComponentDisplayBulk just falls back to its internal name until
// it's assigned, same fallback kits.ts's KitChildDetail uses).
export async function listComponentItemOptions(): Promise<{ id: number; name: string; productTitle?: string }[]> {
	const rows = await db.query.items.findMany({
		where: (t, { eq }) => eq(t.archived, false),
		orderBy: (t, { asc }) => asc(t.name),
		with: { product: true },
	});
	return rows.map((row) => ({ id: row.id, name: row.name, productTitle: row.product?.title }));
}

export class KitInputError extends Error {}

// Add kit: with a product the kit goes straight under it, and a blank name
// is derived from the product and the kit's label (articleNames.ts).
// `components` is its optional starting contents; the same item twice is
// one row with the quantities added. Without a product the name is required.
export async function createKit(input: {
	name?: string;
	imageUrl?: string | null;
	productId?: number | null;
	label?: string | null;
	components?: { itemId: number; quantity: number }[];
}): Promise<{ id: number; unpublished: UnpublishedProduct[] }> {
	const label = input.label?.trim() || null;
	const contents = new Map<number, number>();
	for (const { itemId, quantity } of input.components ?? []) contents.set(itemId, (contents.get(itemId) ?? 0) + quantity);

	return db.transaction((tx) => {
		let productTitle: string | null = null;
		if (input.productId) {
			productTitle = tx.select({ title: products.title }).from(products).where(eq(products.id, input.productId)).get()?.title ?? null;
			if (productTitle === null) throw new KitInputError('That product no longer exists');
			assertProductAcceptsKind(tx, input.productId, 'kit');
		}
		const name = resolveArticleName(input.name ?? '', productTitle, label);
		if (!name) throw new KitInputError('Give the kit a name, or choose its product');

		if (contents.size > 0) {
			const ids = [...contents.keys()];
			const usable = tx.select({ id: items.id }).from(items).where(and(inArray(items.id, ids), eq(items.archived, false))).all();
			if (usable.length !== ids.length) throw new KitInputError('A chosen item no longer exists');
		}

		const created = tx
			.insert(kits)
			.values({ name, slug: uniqueKitSlugTx(tx, name), label, imageUrl: input.imageUrl?.trim() || null, productId: input.productId ?? null })
			.returning({ id: kits.id })
			.get();
		if (contents.size > 0) {
			tx.insert(kitComponents).values([...contents].map(([itemId, quantity]) => ({ kitId: created.id, itemId, quantity }))).run();
		}
		// An empty kit, or a label another kit already has, can't stay Published.
		return { id: created.id, unpublished: enforcePublishRuleTx(tx, [input.productId]) };
	});
}

function uniqueKitSlugTx(tx: Tx, name: string): string {
	const base = slugify(name);
	let candidate = base;
	for (let suffix = 2; tx.select({ id: kits.id }).from(kits).where(eq(kits.slug, candidate)).get(); suffix++) {
		candidate = `${base}-${suffix}`;
	}
	return candidate;
}

// No attribute fan-out to worry about on reassignment (unlike
// wizard.ts's setItemsProduct) — kits don't own attribute values. Same
// no-mixing guard as setItemsProduct, from the other side. Auto-named kits
// take the new product's name.
//
// Both the products the kits leave and the one they join are then held to
// the publish rule (productGuard.ts).
export async function setKitsProduct(kitIds: number[], productId: number): Promise<Consequences> {
	return db.transaction((tx) => setKitsProductTx(tx, kitIds, productId));
}

export function setKitsProductTx(tx: Tx, kitIds: number[], productId: number): Consequences {
	if (kitIds.length === 0) return noConsequences();
	{
		assertProductAcceptsKind(tx, productId, 'kit');
		const target = tx.select({ title: products.title }).from(products).where(eq(products.id, productId)).get();
		const current = tx
			.select({ id: kits.id, name: kits.name, label: kits.label, title: products.title, productId: kits.productId })
			.from(kits)
			.leftJoin(products, eq(kits.productId, products.id))
			.where(inArray(kits.id, kitIds))
			.all();
		tx.update(kits).set({ productId }).where(inArray(kits.id, kitIds)).run();
		for (const kit of current) {
			if (!target || !isAutoName(kit.name, kit.title, kit.label)) continue;
			tx.update(kits).set({ name: autoArticleName(target.title, kit.label) }).where(eq(kits.id, kit.id)).run();
		}
		return { kits: [], unpublished: enforcePublishRuleTx(tx, [productId, ...current.map((kit) => kit.productId)]) };
	}
}

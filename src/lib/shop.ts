// Customer-facing catalogue queries — the schema-v3 equivalent of what
// worktree-navbar-homepage's index.astro/[slug].astro queried directly
// against the old items-own-everything model. Deliberately a new file
// rather than additions to src/lib/wizard.ts (that file is owned by an
// already-merged, out-of-scope PR): the query shape below mirrors
// wizard.ts's getWizardItems (items -> product -> subcategory ->
// attributeKeys, join items -> attributeValues -> attribute), but is scoped
// to what a shopper should see rather than the admin wizard's full set.
import { db } from '../db/client';
import { getOccupiedToday } from './availability';
import { itemStockExtras } from './units';
import { isRentable } from './rentable';
import { computeSetAvailability, getSetChildrenDetailedBulk, getSetComponentDisplayBulk, type SetChildDetail, type SetComponentDisplay } from './sets';

export interface ShopAttribute {
	key: string;
	value: string;
}

export interface ShopItem {
	id: number;
	// Note: item.name is an internal/admin-only label (see schema.ts's
	// comment on items.name) — never rendered to a customer. It's kept here
	// only as a last-resort alt-text fallback.
	name: string;
	imageUrl: string | null;
	// Units available today (src/lib/availability.ts) — not just stockCount
	// minus every open order regardless of its dates.
	inStock: number;
	stockCount: number;
	productId: number;
	productSlug: string;
	productTitle: string;
	categoryName: string | null;
	subcategoryName: string | null;
	attributes: ShopAttribute[];
}

// A set's variant, shaped like ShopItem (same product-level fields) but
// resolving to a bundle of components rather than being one physical thing
// — see src/db/schema.ts's `sets` comment. `inStock`/`stockCount` are the
// most sets orderable right now/ever, capped by whichever component has the
// least room (src/lib/sets.ts's computeSetAvailability) — a set has no
// stock of its own. Unlike ShopItem, there's no `attributes` here — a set
// has no attribute template of its own (see schema.ts's `sets.label`
// comment): `label` is the admin's own short, manually-typed text
// distinguishing this set from its siblings, and `componentDisplay` is the
// automatically-derived "what this set includes" breakdown, sourced from
// the components' own real attribute values (src/lib/sets.ts's
// getSetComponentDisplayBulk).
export interface ShopSet {
	id: number;
	name: string;
	label: string | null;
	imageUrl: string | null;
	// Units available today (src/lib/availability.ts) — not just stockCount
	// minus every open order regardless of its dates.
	inStock: number;
	stockCount: number;
	productId: number;
	productSlug: string;
	productTitle: string;
	categoryName: string | null;
	subcategoryName: string | null;
	componentDisplay: SetComponentDisplay[];
}

export interface ShopProductLink {
	id: number;
	label: string;
	url: string;
}

export interface ShopProduct {
	id: number;
	slug: string;
	title: string;
	description: string | null;
	thumbnailImageUrl: string | null;
	categoryName: string | null;
	subcategoryName: string | null;
	links: ShopProductLink[];
	// Attribute key names from the product's template that the admin flagged
	// as the variant(s) — the product page renders these as picker buttons
	// and omits them from the attribute list.
	variantKeys: string[];
	items: ShopItem[];
	sets: ShopSet[];
}

export function sortAttributes(
	values: { value: string; attribute: { name: string; sortOrder: number } }[],
): ShopAttribute[] {
	return values
		.slice()
		.sort((a, b) => a.attribute.sortOrder - b.attribute.sortOrder)
		.map((v) => ({ key: v.attribute.name, value: v.value }));
}

interface ItemLike {
	id: number;
	name: string;
	imageUrl: string | null;
	stockCount: number;
	attributeValues: { value: string; attribute: { name: string; sortOrder: number } }[];
}

interface ProductLike {
	id: number;
	slug: string;
	title: string;
	thumbnailImageUrl: string | null;
	category?: { name: string } | null;
	subcategory?: { name: string } | null;
}

// Shared by getShopItems (product nested per-row) and getShopProductBySlug
// (one product, many sibling items) — kept as one mapping so the two never
// drift on what a "shop item" looks like.
function toShopItem(item: ItemLike, product: ProductLike, reserved: Map<number, number>): ShopItem {
	return {
		id: item.id,
		name: item.name,
		imageUrl: item.imageUrl ?? product.thumbnailImageUrl,
		inStock: item.stockCount - (reserved.get(item.id) ?? 0),
		stockCount: item.stockCount,
		productId: product.id,
		productSlug: product.slug,
		productTitle: product.title,
		categoryName: product.category?.name ?? null,
		subcategoryName: product.subcategory?.name ?? null,
		attributes: sortAttributes(item.attributeValues),
	};
}

// Shared by getShopSets (product nested per-row) and getShopProductBySlug
// (one product, many sibling sets) — mirrors toShopItem above.
function toShopSet(
	set: { id: number; name: string; label: string | null; imageUrl: string | null },
	product: ProductLike,
	children: SetChildDetail[],
	componentDisplay: SetComponentDisplay[],
	reserved: Map<number, number>,
): ShopSet {
	const { stockCount, inStock } = computeSetAvailability(children, reserved);
	return {
		id: set.id,
		name: set.name,
		label: set.label,
		imageUrl: set.imageUrl ?? product.thumbnailImageUrl,
		inStock,
		stockCount,
		productId: product.id,
		productSlug: product.slug,
		productTitle: product.title,
		categoryName: product.category?.name ?? null,
		subcategoryName: product.subcategory?.name ?? null,
		componentDisplay,
	};
}

// A rentable row's product is always there (rentable.ts's isRentable needs a
// published one) — this narrows the type to match.
type WithProduct<T extends { product: unknown }> = T & { product: NonNullable<T['product']> };

// Homepage listing: every rentable item (rentable.ts's isRentable).
export async function getShopItems(): Promise<ShopItem[]> {
	const rows = await db.query.items.findMany({
		where: (t, { eq }) => eq(t.archived, false),
		orderBy: (t, { asc }) => asc(t.id),
		extras: itemStockExtras,
		with: {
			product: {
				with: { category: true, subcategory: true },
			},
			attributeValues: { with: { attribute: true } },
		},
	});

	const rentable = rows.filter((row): row is WithProduct<typeof row> => isRentable({ kind: 'item', ...row }));
	const reserved = getOccupiedToday(rentable.map((row) => row.id));

	return rentable.map((row) => toShopItem(row, row.product, reserved));
}

// Same idea as getShopItems, for sets — every rentable set.
export async function getShopSets(): Promise<ShopSet[]> {
	const rows = await db.query.sets.findMany({
		where: (t, { eq }) => eq(t.archived, false),
		orderBy: (t, { asc }) => asc(t.id),
		with: {
			product: {
				with: { category: true, subcategory: true },
			},
		},
	});

	const childrenBySet = await getSetChildrenDetailedBulk(rows.map((row) => row.id));
	const rentable = rows.filter((row): row is WithProduct<typeof row> =>
		isRentable({ kind: 'set', ...row, components: childrenBySet.get(row.id) ?? [] }),
	);

	const componentDisplayBySet = await getSetComponentDisplayBulk(rentable.map((row) => row.id));
	const allChildItemIds = [...new Set(rentable.flatMap((row) => childrenBySet.get(row.id) ?? []).map((child) => child.itemId))];
	const reserved = getOccupiedToday(allChildItemIds);

	return rentable.map((row) =>
		toShopSet(row, row.product, childrenBySet.get(row.id) ?? [], componentDisplayBySet.get(row.id) ?? [], reserved),
	);
}

export interface ShopGridProduct {
	productId: number;
	productSlug: string;
	productTitle: string;
	// Representative item's image/id — see groupShopItemsByProduct for how
	// it's picked. Used for the tile's image and the `?item=<id>` link that
	// preselects a variant on /products/[slug].
	representativeItemId: number | null;
	// Set only for a product whose variants are sets (a product's variants are
	// all items or all sets, never a mix — see VariantPicker.astro). Exactly
	// one of representativeItemId / representativeSetId is non-null.
	representativeSetId: number | null;
	imageUrl: string | null;
	categoryName: string | null;
	subcategoryName: string | null;
	// Sum of every sibling variant's inStock — interim approach (issue #64
	// still owns the stock badge's final design), so this effectively reads
	// "in stock if any variant in the group is available."
	inStock: number;
	// How many variants (items, or sets) the product has — the shop tile's
	// "5 options" line.
	variantCount: number;
}

// What both an item and a set variant provide to the grid — ShopItem and
// ShopSet each satisfy this structurally, so one grouping routine serves both.
type GridVariant = Pick<
	ShopItem,
	'id' | 'productId' | 'productSlug' | 'productTitle' | 'imageUrl' | 'categoryName' | 'subcategoryName' | 'inStock'
>;

// Collapses one-row-per-variant rows into one row per product, for the
// homepage grid — a product with N size/color variants should render as one
// tile, not N. Preserves the input's ordering (first occurrence of each
// productId), since getShopItems/getShopSets already order by id ascending.
function groupVariantsByProduct(
	variants: GridVariant[],
): (Omit<ShopGridProduct, 'representativeItemId' | 'representativeSetId'> & { representativeId: number })[] {
	const order: number[] = [];
	const groups = new Map<number, GridVariant[]>();
	for (const variant of variants) {
		if (!groups.has(variant.productId)) {
			order.push(variant.productId);
			groups.set(variant.productId, []);
		}
		groups.get(variant.productId)!.push(variant);
	}

	return order.map((productId) => {
		const group = groups.get(productId)!;
		// Representative = first in-stock variant, falling back to the first
		// variant in the group if none are in stock.
		const representative = group.find((variant) => variant.inStock > 0) ?? group[0];
		return {
			productId,
			productSlug: representative.productSlug,
			productTitle: representative.productTitle,
			representativeId: representative.id,
			imageUrl: representative.imageUrl,
			categoryName: representative.categoryName,
			subcategoryName: representative.subcategoryName,
			inStock: group.reduce((sum, variant) => sum + variant.inStock, 0),
			variantCount: group.length,
		};
	});
}

export function groupShopItemsByProduct(items: ShopItem[]): ShopGridProduct[] {
	return groupVariantsByProduct(items).map(({ representativeId, ...tile }) => ({
		...tile,
		representativeItemId: representativeId,
		representativeSetId: null,
	}));
}

export function groupShopSetsByProduct(sets: ShopSet[]): ShopGridProduct[] {
	return groupVariantsByProduct(sets).map(({ representativeId, ...tile }) => ({
		...tile,
		representativeItemId: null,
		representativeSetId: representativeId,
	}));
}

// The homepage grid's data source: one row per published product,
// collapsing its variants into a single representative tile. Item products
// first (by item id), then set-only products (by set id). A product that
// somehow has both is shown as an item product — the same "items unless
// there are none" rule VariantPicker.astro applies.
export async function getShopGridProducts(): Promise<ShopGridProduct[]> {
	const [items, sets] = await Promise.all([getShopItems(), getShopSets()]);
	const itemTiles = groupShopItemsByProduct(items);
	const itemProductIds = new Set(itemTiles.map((tile) => tile.productId));
	const setTiles = groupShopSetsByProduct(sets).filter((tile) => !itemProductIds.has(tile.productId));
	return [...itemTiles, ...setTiles];
}

// Product detail page: the product plus its non-archived sibling items,
// each labeled by its own flat attribute values (schema v3 has no
// per-option-value images or mutually-exclusive option groups — see this
// PR's description for the ProductOptions simplification this implies).
// Returns null for a hidden/missing product so the page can 404.
export async function getShopProductBySlug(slug: string): Promise<ShopProduct | null> {
	const product = await db.query.products.findFirst({
		where: (t, { eq }) => eq(t.slug, slug),
		with: {
			category: true,
			subcategory: true,
			links: true,
			attributeKeys: { orderBy: (t, { asc }) => asc(t.sortOrder) },
			items: {
				extras: itemStockExtras,
				with: { attributeValues: { with: { attribute: true } } },
			},
			sets: true,
		},
	});

	if (!product || product.status !== 'published') return null;

	// Only rentable variants (rentable.ts's isRentable) — the product itself
	// was checked above, so it's passed along as each variant's product.
	const visibleItems = product.items.filter((item) => isRentable({ kind: 'item', ...item, product }));
	const childrenBySet = await getSetChildrenDetailedBulk(product.sets.map((set) => set.id));
	const visibleSets = product.sets.filter((set) =>
		isRentable({ kind: 'set', ...set, product, components: childrenBySet.get(set.id) ?? [] }),
	);
	const componentDisplayBySet = await getSetComponentDisplayBulk(visibleSets.map((set) => set.id));
	const allChildItemIds = visibleSets.flatMap((set) => childrenBySet.get(set.id) ?? []).map((child) => child.itemId);
	// One claims query covers both the product's own items and its sets'
	// components (getOccupiedToday dedupes the ids).
	const reserved = getOccupiedToday([...visibleItems.map((item) => item.id), ...allChildItemIds]);

	const items: ShopItem[] = visibleItems.map((item) => toShopItem(item, product, reserved));
	const sets: ShopSet[] = visibleSets.map((set) =>
		toShopSet(set, product, childrenBySet.get(set.id) ?? [], componentDisplayBySet.get(set.id) ?? [], reserved),
	);

	return {
		id: product.id,
		slug: product.slug,
		title: product.title,
		description: product.description,
		thumbnailImageUrl: product.thumbnailImageUrl,
		categoryName: product.category?.name ?? null,
		subcategoryName: product.subcategory?.name ?? null,
		links: product.links,
		variantKeys: product.attributeKeys.filter((key) => key.isVariant).map((key) => key.name),
		items,
		sets,
	};
}

// Which kind of variant a product page offers: its items, or its sets only if
// it has no items (a product's variants are never a mix — see
// VariantPicker.astro). The single source of this rule for both the page's
// initial selection (pickInitialVariant) and the picker's buttons.
export function productVariantKind(product: Pick<ShopProduct, 'items'>): 'item' | 'set' {
	return product.items.length > 0 ? 'item' : 'set';
}

// The product page's initially selected variant — chosen on the server so the
// first paint (picker button, details panel, image, availability calendar,
// form inputs) already matches a `?item=<id>`/`?set=<id>` preselect from an
// ItemCard link or a picker click (VariantPicker's script writes the URL),
// with or without JS. A preselect of the other kind than
// productVariantKind (or an unknown/archived id) falls back to the first
// variant. `?set=` wins if both are given. Null when there are none.
export interface InitialVariant {
	kind: 'item' | 'set';
	id: number;
	imageUrl: string | null;
}

export function pickInitialVariant(
	product: Pick<ShopProduct, 'items' | 'sets'>,
	searchParams: URLSearchParams,
): InitialVariant | null {
	const kind = productVariantKind(product);
	const variants: { id: number; imageUrl: string | null }[] = kind === 'item' ? product.items : product.sets;
	const presetKind = searchParams.has('set') ? 'set' : searchParams.has('item') ? 'item' : null;
	const presetId = presetKind === kind ? Number(searchParams.get(presetKind)) : NaN;
	const variant = variants.find((v) => v.id === presetId) ?? variants[0];
	return variant ? { kind, id: variant.id, imageUrl: variant.imageUrl } : null;
}

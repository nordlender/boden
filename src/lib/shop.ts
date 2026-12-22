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
import type { ArticleKind } from './articles';
import { computeKitAvailability, getKitChildrenDetailedBulk, getKitComponentContentBulk, kitPhotos, type KitChildDetail, type KitComponentContent, type KitComponentDisplay, type KitPhoto } from './kits';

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

// A kit's variant, shaped like ShopItem (same product-level fields) but
// resolving to a bundle of components rather than being one physical thing
// — see src/db/schema.ts's `kits` comment. `inStock`/`stockCount` are the
// most kits orderable right now/ever, capped by whichever component has the
// least room (src/lib/kits.ts's computeKitAvailability) — a kit has no
// stock of its own. Unlike ShopItem, there's no `attributes` here — a kit
// has no attribute template of its own (see schema.ts's `kits.label`
// comment): `label` is the admin's own short, manually-typed text
// distinguishing this kit from its siblings, and `componentDisplay` is the
// automatically-derived "what this kit includes" breakdown, sourced from
// the components' own real attribute values (src/lib/kits.ts's
// getKitComponentDisplayBulk).
export interface ShopKit {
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
	componentDisplay: KitComponentDisplay[];
	// What the product page's carousel shows for this kit: its photo (its
	// own, else the product's), then its components' photos when the admin
	// turned that on (src/lib/kits.ts's kitPhotos). Empty when there is no
	// photo at all.
	photos: KitPhoto[];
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
	kits: ShopKit[];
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

// Shared by getShopKits (product nested per-row) and getShopProductBySlug
// (one product, many sibling kits) — mirrors toShopItem above.
function toShopKit(
	kit: { id: number; name: string; label: string | null; imageUrl: string | null; includeComponentPhotos: boolean },
	product: ProductLike,
	children: KitChildDetail[],
	content: KitComponentContent | undefined,
	reserved: Map<number, number>,
): ShopKit {
	const { stockCount, inStock } = computeKitAvailability(children, reserved);
	const imageUrl = kit.imageUrl ?? product.thumbnailImageUrl;
	return {
		id: kit.id,
		name: kit.name,
		label: kit.label,
		imageUrl,
		inStock,
		stockCount,
		productId: product.id,
		productSlug: product.slug,
		productTitle: product.title,
		categoryName: product.category?.name ?? null,
		subcategoryName: product.subcategory?.name ?? null,
		componentDisplay: content?.display ?? [],
		photos: kitPhotos({ imageUrl, title: product.title, includeComponentPhotos: kit.includeComponentPhotos }, content?.componentPhotos ?? []),
	};
}

// Homepage listing: every non-archived item whose product is published.
// Items with no product (still mid-wizard, per wizard.ts's "unassigned"
// bucket) never have a product to be published, so they're excluded
// implicitly by the `product.status === 'published'` filter below.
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

	const published = rows.filter(
		(row): row is typeof row & { product: NonNullable<typeof row.product> } =>
			row.product?.status === 'published',
	);
	const reserved = getOccupiedToday(published.map((row) => row.id));

	return published.map((row) => toShopItem(row, row.product, reserved));
}

// Same idea as getShopItems, for kits — every non-archived kit whose
// product is published.
export async function getShopKits(): Promise<ShopKit[]> {
	const rows = await db.query.kits.findMany({
		where: (t, { eq }) => eq(t.archived, false),
		orderBy: (t, { asc }) => asc(t.id),
		with: {
			product: {
				with: { category: true, subcategory: true },
			},
		},
	});

	const published = rows.filter(
		(row): row is typeof row & { product: NonNullable<typeof row.product> } => row.product?.status === 'published',
	);

	const kitIds = published.map((row) => row.id);
	const [childrenByKit, contentByKit] = await Promise.all([
		getKitChildrenDetailedBulk(kitIds),
		getKitComponentContentBulk(kitIds),
	]);
	const allChildItemIds = [...new Set([...childrenByKit.values()].flat().map((child) => child.itemId))];
	const reserved = getOccupiedToday(allChildItemIds);

	return published.map((row) =>
		toShopKit(row, row.product, childrenByKit.get(row.id) ?? [], contentByKit.get(row.id), reserved),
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
	// Set only for a product whose variants are kits (a product's variants are
	// all items or all kits, never a mix — see VariantPicker.astro). Exactly
	// one of representativeItemId / representativeKitId is non-null.
	representativeKitId: number | null;
	imageUrl: string | null;
	categoryName: string | null;
	subcategoryName: string | null;
	// Sum of every sibling variant's inStock — interim approach (issue #64
	// still owns the stock badge's final design), so this effectively reads
	// "in stock if any variant in the group is available."
	inStock: number;
	// How many variants (items, or kits) the product has — the shop tile's
	// "5 options" line.
	variantCount: number;
}

// What both an item and a kit variant provide to the grid — ShopItem and
// ShopKit each satisfy this structurally, so one grouping routine serves both.
type GridArticle = Pick<
	ShopItem,
	'id' | 'productId' | 'productSlug' | 'productTitle' | 'imageUrl' | 'categoryName' | 'subcategoryName' | 'inStock'
>;

// Collapses one-row-per-variant rows into one row per product, for the
// homepage grid — a product with N size/color variants should render as one
// tile, not N. Preserves the input's ordering (first occurrence of each
// productId), since getShopItems/getShopKits already order by id ascending.
function groupArticlesByProduct(
	variants: GridArticle[],
): (Omit<ShopGridProduct, 'representativeItemId' | 'representativeKitId'> & { representativeId: number })[] {
	const order: number[] = [];
	const groups = new Map<number, GridArticle[]>();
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
	return groupArticlesByProduct(items).map(({ representativeId, ...tile }) => ({
		...tile,
		representativeItemId: representativeId,
		representativeKitId: null,
	}));
}

export function groupShopKitsByProduct(kits: ShopKit[]): ShopGridProduct[] {
	return groupArticlesByProduct(kits).map(({ representativeId, ...tile }) => ({
		...tile,
		representativeItemId: null,
		representativeKitId: representativeId,
	}));
}

// The homepage grid's data source: one row per published product,
// collapsing its variants into a single representative tile. Item products
// first (by item id), then kit-only products (by kit id). A product that
// somehow has both is shown as an item product — the same "items unless
// there are none" rule VariantPicker.astro applies.
export async function getShopGridProducts(): Promise<ShopGridProduct[]> {
	const [items, kits] = await Promise.all([getShopItems(), getShopKits()]);
	const itemTiles = groupShopItemsByProduct(items);
	const itemProductIds = new Set(itemTiles.map((tile) => tile.productId));
	const kitTiles = groupShopKitsByProduct(kits).filter((tile) => !itemProductIds.has(tile.productId));
	return [...itemTiles, ...kitTiles];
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
			kits: true,
		},
	});

	if (!product || product.status !== 'published') return null;

	const visibleItems = product.items.filter((item) => !item.archived);
	const visibleKits = product.kits.filter((kit) => !kit.archived);
	// An empty product may stay Published (productReadiness.ts: not
	// blocking); with nothing to rent it simply has no page, as it has no tile.
	if (visibleItems.length === 0 && visibleKits.length === 0) return null;
	const kitIds = visibleKits.map((kit) => kit.id);
	const [childrenByKit, contentByKit] = await Promise.all([
		getKitChildrenDetailedBulk(kitIds),
		getKitComponentContentBulk(kitIds),
	]);
	const allChildItemIds = [...childrenByKit.values()].flat().map((child) => child.itemId);
	// One claims query covers both the product's own items and its kits'
	// components (getOccupiedToday dedupes the ids).
	const reserved = getOccupiedToday([...visibleItems.map((item) => item.id), ...allChildItemIds]);

	const items: ShopItem[] = visibleItems.map((item) => toShopItem(item, product, reserved));
	const kits: ShopKit[] = visibleKits.map((kit) =>
		toShopKit(kit, product, childrenByKit.get(kit.id) ?? [], contentByKit.get(kit.id), reserved),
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
		kits,
	};
}

// Which kind of variant a product page offers: its items, or its kits only if
// it has no items (a product's variants are never a mix — see
// VariantPicker.astro). The single source of this rule for both the page's
// initial selection (pickInitialVariant) and the picker's buttons.
export function productArticleKind(product: Pick<ShopProduct, 'items'>): ArticleKind {
	return product.items.length > 0 ? 'item' : 'kit';
}

// The product page's initially selected variant — chosen on the server so the
// first paint (picker button, details panel, image, availability calendar,
// form inputs) already matches a `?item=<id>`/`?kit=<id>` preselect from an
// ItemCard link or a picker click (VariantPicker's script writes the URL),
// with or without JS. A preselect of the other kind than
// productArticleKind (or an unknown/archived id) falls back to the first
// variant. `?kit=` wins if both are given. Null when there are none.
export interface InitialVariant {
	kind: ArticleKind;
	id: number;
	imageUrl: string | null;
}

export function pickInitialVariant(
	product: Pick<ShopProduct, 'items' | 'kits'>,
	searchParams: URLSearchParams,
): InitialVariant | null {
	const kind = productArticleKind(product);
	const variants: { id: number; imageUrl: string | null }[] = kind === 'item' ? product.items : product.kits;
	const presetKind = searchParams.has('kit') ? 'kit' : searchParams.has('item') ? 'item' : null;
	const presetId = presetKind === kind ? Number(searchParams.get(presetKind)) : NaN;
	const variant = variants.find((v) => v.id === presetId) ?? variants[0];
	return variant ? { kind, id: variant.id, imageUrl: variant.imageUrl } : null;
}

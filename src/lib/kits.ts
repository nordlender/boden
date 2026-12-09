// Kit composition — the schema-level primitives for src/db/schema.ts's
// kits/kitComponents tables. A kit never appears in an order (orderItems always
// references items — see schema.ts), so every consumer here (cart.ts's kit
// cart lines, orders.ts's order creation, reservation.ts's cart-line
// availability, shop.ts's catalogue) needs the same thing: a kit's
// composition, expanded/merged down to real item quantities.
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../db/client';
import { kits } from '../db/schema';
import { itemStockExtras } from './units';
import type { ArticleEntry } from './articles';

export interface KitChild {
	itemId: number;
	quantity: number;
}

export interface KitChildDetail extends KitChild {
	// Customer-facing — the component's own product title, never its
	// items.name (that field is internal/admin-only everywhere else in this
	// codebase, see schema.ts's comment on it, and a kit's children are
	// shown to customers). Falls back to the item's internal name only in
	// the degenerate case of an unassigned component item, same fallback
	// cart.ts already uses for a plain item line's own productTitle.
	productTitle: string;
	imageUrl: string | null;
	archived: boolean;
	stockCount: number;
}

export async function getKitChildrenBulk(kitIds: number[]): Promise<Map<number, KitChild[]>> {
	if (kitIds.length === 0) return new Map();
	const rows = await db.query.kitComponents.findMany({
		where: (t, { inArray: inArrayCol }) => inArrayCol(t.kitId, kitIds),
	});

	const byKit = new Map<number, KitChild[]>();
	for (const row of rows) {
		const list = byKit.get(row.kitId) ?? [];
		list.push({ itemId: row.itemId, quantity: row.quantity });
		byKit.set(row.kitId, list);
	}
	return byKit;
}

export async function getKitChildren(kitId: number): Promise<KitChild[]> {
	return (await getKitChildrenBulk([kitId])).get(kitId) ?? [];
}

// Same as getKitChildrenBulk, joined against the component items — used
// wherever a kit needs to be *displayed* (cart/reservation rows' indented
// children, the shop catalogue), not just resolved to quantities.
export async function getKitChildrenDetailedBulk(kitIds: number[]): Promise<Map<number, KitChildDetail[]>> {
	if (kitIds.length === 0) return new Map();
	const rows = await db.query.kitComponents.findMany({
		where: (t, { inArray: inArrayCol }) => inArrayCol(t.kitId, kitIds),
		with: { item: { extras: itemStockExtras, with: { product: true } } },
	});

	const byKit = new Map<number, KitChildDetail[]>();
	for (const row of rows) {
		const list = byKit.get(row.kitId) ?? [];
		list.push({
			itemId: row.itemId,
			quantity: row.quantity,
			productTitle: row.item.product?.title ?? row.item.name,
			imageUrl: row.item.imageUrl,
			archived: row.item.archived,
			stockCount: row.item.stockCount,
		});
		byKit.set(row.kitId, list);
	}
	return byKit;
}

// Only ever true|false checked against: a soft-deleted kit behaves like an
// archived item everywhere (cart.ts, orders.ts) — dropped silently rather
// than erroring, same precedent as items.archived. A kit with an archived
// *component* is treated the same way, dropped as a whole rather than
// silently resolving to fewer items than it promises — without this, an
// archived component reachable only through a kit (never added to a cart
// directly) would bypass the exact same archived-item check a plain item
// entry already gets in orders.ts's resolveOrderableEntries.
export async function getValidKitIds(kitIds: number[]): Promise<Set<number>> {
	if (kitIds.length === 0) return new Set();
	const rows = await db
		.select({ id: kits.id })
		.from(kits)
		.where(and(inArray(kits.id, kitIds), eq(kits.archived, false)));
	const nonArchivedKitIds = rows.map((row) => row.id);
	if (nonArchivedKitIds.length === 0) return new Set();

	const childrenByKit = await getKitChildrenDetailedBulk(nonArchivedKitIds);
	return new Set(
		nonArchivedKitIds.filter((id) => {
			const children = childrenByKit.get(id) ?? [];
			// A kit with no components at all isn't orderable either — without
			// the length check, `[].every(...)` would make it vacuously valid.
			return children.length > 0 && children.every((child) => !child.archived);
		}),
	);
}

// Shared by src/lib/cart.ts (computing a cart's total demand per item, e.g.
// for the reservation-availability check) and src/lib/orders.ts (what
// actually gets inserted as orderItems at checkout — see schema.ts's note
// that orders/rentals always reference items, never kits). Expands every
// kit entry into its components (quantity multiplied by how many kits were
// requested) and merges everything down to one summed quantity per itemId —
// merging, not just concatenating, is what makes a component shared by two
// different cart lines (e.g. the same chalk bag sold loose *and* inside a
// kit) correctly counted once against real stock, rather than checked twice
// against the same stock independently.
export async function resolveEntriesToItemQuantities(
	entries: ArticleEntry[],
): Promise<{ itemId: number; quantity: number }[]> {
	const kitIds = entries.filter((entry): entry is { kitId: number; quantity: number } => 'kitId' in entry).map((entry) => entry.kitId);
	const childrenByKit = await getKitChildrenBulk(kitIds);

	const totals = new Map<number, number>();
	for (const entry of entries) {
		if ('itemId' in entry) {
			totals.set(entry.itemId, (totals.get(entry.itemId) ?? 0) + entry.quantity);
		} else {
			for (const child of childrenByKit.get(entry.kitId) ?? []) {
				totals.set(child.itemId, (totals.get(child.itemId) ?? 0) + child.quantity * entry.quantity);
			}
		}
	}
	return Array.from(totals, ([itemId, quantity]) => ({ itemId, quantity }));
}

/**
 * How many whole kits fit, given how many of each component are available:
 * the scarcest component (available / quantity per kit) decides, never below
 * zero. A kit with no components fits zero. Shared by computeKitAvailability
 * and availability.ts's per-day setDailyAvailability.
 */
export function kitsThatFit(components: { available: number; quantity: number }[]): number {
	if (components.length === 0) return 0;
	return Math.max(0, Math.min(...components.map((c) => Math.floor(c.available / c.quantity))));
}

// Max number of the kit orderable right now: the smallest ratio of any
// component's current stock to how many of it the kit needs — one
// insufficient component caps the whole kit, same idea as items'
// stockCount/inStock split but computed on the fly rather than stored (a kit
// has no stock of its own).
export function computeKitAvailability(
	children: { itemId: number; quantity: number; stockCount: number }[],
	reservedByItem: Map<number, number>,
): { stockCount: number; inStock: number } {
	return {
		stockCount: kitsThatFit(children.map((child) => ({ available: child.stockCount, quantity: child.quantity }))),
		inStock: kitsThatFit(
			children.map((child) => ({ available: child.stockCount - (reservedByItem.get(child.itemId) ?? 0), quantity: child.quantity })),
		),
	};
}

// ---------------------------------------------------------------------------
// Kit contents display — a kit has no attribute template of its own (see
// schema.ts's `kits.label` comment): what it "includes" is derived
// automatically from its components' own, already-existing attribute
// values, never entered separately by an admin. Components that share the
// exact same attribute-key signature (same product template) are rendered
// as one table with a shared header, e.g. a rack of cams at different
// sizes; anything else — a component with no siblings sharing its
// signature, or none with attributes at all — is just a line.
// ---------------------------------------------------------------------------

export interface KitComponentTableRow {
	productTitle: string;
	quantity: number;
	// Aligned to the table's own `keys` — null where this row's own item has
	// no value for that key (shouldn't normally happen once a column has
	// been kept at all, see buildComponentDisplay's blank-column trim, but
	// kept nullable rather than assumed non-empty).
	values: (string | null)[];
}

export interface KitComponentTable {
	kind: 'table';
	keys: string[];
	rows: KitComponentTableRow[];
}

export interface KitComponentLine {
	kind: 'line';
	productTitle: string;
	quantity: number;
	attributes: { key: string; value: string }[];
}

export type KitComponentDisplay = KitComponentTable | KitComponentLine;

interface ComponentRow {
	quantity: number;
	item: {
		name: string;
		imageUrl: string | null;
		product: { title: string; thumbnailImageUrl: string | null; attributeKeys: { name: string }[] } | null;
		attributeValues: { value: string; attribute: { name: string } }[];
	};
}

interface ComponentInfo {
	productTitle: string;
	quantity: number;
	keys: string[]; // this component's own product's attribute-key names, in template order
	valueByKey: Map<string, string>;
}

// Groups a kit's components by whether they share the exact same
// attribute-key signature (same set of key names, in the same order — keys
// come from a per-product template, so this really means "do these
// components' products define an identical attribute schema"). A group of
// 2+ components sharing a non-empty signature becomes one table, since the
// same columns then mean the same thing across every row; a lone component,
// or one whose product has no attribute keys at all, is just a line.
function buildComponentDisplay(rows: ComponentRow[]): KitComponentDisplay[] {
	const components: ComponentInfo[] = rows.map((row) => ({
		productTitle: row.item.product?.title ?? row.item.name,
		quantity: row.quantity,
		keys: row.item.product?.attributeKeys.map((key) => key.name) ?? [],
		valueByKey: new Map(row.item.attributeValues.map((value) => [value.attribute.name, value.value])),
	}));

	const groups = new Map<string, ComponentInfo[]>();
	for (const component of components) {
		// \0 can't appear in a real attribute-key name, so joining on it is a
		// safe way to turn an ordered key list into one comparable string.
		const signature = component.keys.join('\u0000');
		const group = groups.get(signature) ?? [];
		group.push(component);
		groups.set(signature, group);
	}

	const display: KitComponentDisplay[] = [];
	for (const [signature, group] of groups) {
		const keys = signature ? signature.split('\u0000') : [];
		// Drop a column entirely if every row in the group left it blank — a
		// stub itemAttributeValues row (schema.ts's Work notes on fanning out
		// new template fields to existing items) shouldn't show up as an
		// empty column. Reused as-is for the single-component line case
		// below: there, this is just "that component's own non-blank
		// attributes".
		const usedKeys = keys.filter((key) => group.some((component) => (component.valueByKey.get(key) ?? '') !== ''));

		if (group.length > 1 && usedKeys.length > 0) {
			display.push({
				kind: 'table',
				keys: usedKeys,
				rows: group.map((component) => ({
					productTitle: component.productTitle,
					quantity: component.quantity,
					values: usedKeys.map((key) => component.valueByKey.get(key) ?? null),
				})),
			});
		} else {
			for (const component of group) {
				display.push({
					kind: 'line',
					productTitle: component.productTitle,
					quantity: component.quantity,
					attributes: usedKeys
						.map((key) => ({ key, value: component.valueByKey.get(key) ?? '' }))
						.filter((attribute) => attribute.value !== ''),
				});
			}
		}
	}
	return display;
}

// A kit's contents as the shop shows them: the "Includes" breakdown, and
// each component's photo in component order (kitComponents.id, which is
// the order the admin listed them in — productSave.ts rewrites the rows on
// every save). A component's photo is its own, else its product's, the
// same fallback the shop uses for an item; null when it has neither.
export interface KitComponentContent {
	display: KitComponentDisplay[];
	componentPhotos: { url: string | null; title: string }[];
}

export async function getKitComponentContentBulk(kitIds: number[]): Promise<Map<number, KitComponentContent>> {
	if (kitIds.length === 0) return new Map();
	const rows = await db.query.kitComponents.findMany({
		where: (t, { inArray: inArrayCol }) => inArrayCol(t.kitId, kitIds),
		orderBy: (t, { asc }) => asc(t.id),
		with: {
			item: {
				with: {
					product: { with: { attributeKeys: { orderBy: (t, { asc }) => asc(t.sortOrder) } } },
					attributeValues: { with: { attribute: true } },
				},
			},
		},
	});

	const rowsByKit = new Map<number, ComponentRow[]>();
	for (const row of rows) {
		const list = rowsByKit.get(row.kitId) ?? [];
		list.push(row);
		rowsByKit.set(row.kitId, list);
	}

	const result = new Map<number, KitComponentContent>();
	for (const kitId of kitIds) {
		const kitRows = rowsByKit.get(kitId) ?? [];
		result.set(kitId, {
			display: buildComponentDisplay(kitRows),
			componentPhotos: kitRows.map((row) => ({
				url: row.item.imageUrl ?? row.item.product?.thumbnailImageUrl ?? null,
				// The item's own name ("Dragon Cam #2"), not its product's
				// title: a kit often holds several sizes of one product, and the
				// caption has to tell them apart.
				title: row.item.name || (row.item.product?.title ?? ''),
			})),
		});
	}
	return result;
}

export async function getKitComponentDisplayBulk(kitIds: number[]): Promise<Map<number, KitComponentDisplay[]>> {
	const content = await getKitComponentContentBulk(kitIds);
	return new Map([...content].map(([kitId, { display }]) => [kitId, display]));
}

// The photos a kit's shop page shows, in order: the kit's own photo first,
// then — only when the admin turned on includeComponentPhotos — each
// component's photo in component order. Components without a photo are
// skipped, and a URL already shown (two components sharing a product photo,
// or a component pictured by the kit's own fallback) is shown once. `alt`
// is the kit's title for its own photo, the component's for the rest;
// `caption` (shown beside the carousel's position) is "Whole kit" for the
// kit's own photo and the component's title for the rest.
export interface KitPhoto {
	src: string;
	alt: string;
	caption: string;
}

export function kitPhotos(
	kit: { imageUrl: string | null; title: string; includeComponentPhotos: boolean },
	componentPhotos: { url: string | null; title: string }[],
): KitPhoto[] {
	const candidates = [
		{ url: kit.imageUrl, title: kit.title, caption: 'Whole kit' },
		...(kit.includeComponentPhotos ? componentPhotos.map((photo) => ({ ...photo, caption: photo.title })) : []),
	];
	const photos: KitPhoto[] = [];
	const seen = new Set<string>();
	for (const { url, title, caption } of candidates) {
		if (!url || seen.has(url)) continue;
		seen.add(url);
		photos.push({ src: url, alt: title, caption });
	}
	return photos;
}

export async function getKitComponentDisplay(kitId: number): Promise<KitComponentDisplay[]> {
	return (await getKitComponentDisplayBulk([kitId])).get(kitId) ?? [];
}

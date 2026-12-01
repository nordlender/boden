// Groups an order's lines for display: a set that was ordered becomes one
// parent entry with the items it was expanded into nested under it, instead
// of loose rows with no link back to the set (#425). Shared by the member
// order views (orderItemView.ts), the order tables (orders.ts's OrderRow)
// and the moderator order views (moderatorOrders.ts's OrderDetail) — each
// keeps its own line shape and only adds `orderSetId`.
//
// Rentals still reference items only: the grouping comes from
// schema.ts's orderSets/orderItems.orderSetId and is purely for display.

// A set line as shown above its children. Customer-facing, like the cart's
// set line (src/lib/cart.ts's CartSetLine): the set's product title, never
// sets.name (internal), plus its short label (e.g. "M").
export interface OrderSetHeader {
	orderSetId: number;
	name: string;
	label: string | null;
	imageUrl: string | null;
	href: string | null;
	// How many of the set were ordered.
	quantity: number;
}

export interface OrderSetHeaderSource {
	id: number;
	quantity: number;
	set: {
		name: string;
		label: string | null;
		imageUrl: string | null;
		product: { slug: string; title: string; thumbnailImageUrl: string | null } | null;
	};
}

// Same image and title fallbacks as the cart's set line.
export function toOrderSetHeader({ id, quantity, set }: OrderSetHeaderSource): OrderSetHeader {
	return {
		orderSetId: id,
		name: set.product?.title ?? set.name,
		label: set.label,
		imageUrl: set.imageUrl ?? set.product?.thumbnailImageUrl ?? null,
		href: set.product ? `/products/${set.product.slug}` : null,
		quantity,
	};
}

// "Indoor Rope Climbing Set (M)" — for text-only lists with no subtitle line.
export function orderSetTitle(set: Pick<OrderSetHeader, 'name' | 'label'>): string {
	return set.label ? `${set.name} (${set.label})` : set.name;
}

export type OrderLineGroup<T> = { kind: 'item'; line: T } | { kind: 'set'; set: OrderSetHeader; lines: T[] };

// Keeps the lines' own order: a set's group sits where its first child
// does. A line pointing at a set missing from `sets` is shown loose rather
// than dropped.
export function groupOrderLines<T extends { orderSetId: number | null }>(
	lines: T[],
	sets: OrderSetHeader[],
): OrderLineGroup<T>[] {
	const setById = new Map(sets.map((set) => [set.orderSetId, set]));
	const groupBySetId = new Map<number, { kind: 'set'; set: OrderSetHeader; lines: T[] }>();
	const groups: OrderLineGroup<T>[] = [];
	for (const line of lines) {
		const set = line.orderSetId === null ? undefined : setById.get(line.orderSetId);
		if (!set) {
			groups.push({ kind: 'item', line });
			continue;
		}
		let group = groupBySetId.get(set.orderSetId);
		if (!group) {
			group = { kind: 'set', set, lines: [] };
			groupBySetId.set(set.orderSetId, group);
			groups.push(group);
		}
		group.lines.push(line);
	}
	return groups;
}

// The `with` clause every order query adds to load what toOrderSetHeader needs.
export const orderSetsWith = { orderSets: { with: { set: { with: { product: true } } } } } as const;

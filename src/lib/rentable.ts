// The one rule for whether an item or a set can be rented right now — shown
// in the shop and cart, added to a cart, ordered at checkout, and not flagged
// to moderators as pulled from rotation. Every one of those places goes
// through isRentable (rows already loaded) or findRentable (only ids), so
// they can't drift apart.
import { db } from '../db/client';
import { entryKey, type EntryRef } from './cartEntries';

type ProductRef = { status: 'hidden' | 'published' } | null;

// `kind` is what makes a set without its components a type error instead of
// passing as an item; `components` is the set's own component items.
export type RentableCandidate =
	| { kind: 'item'; archived: boolean; product: ProductRef }
	| { kind: 'set'; archived: boolean; product: ProductRef; components: readonly { archived: boolean }[] };

// Rentable = not archived, under a published product (an unassigned item or
// set has none, so it never is) and, for a set, at least one component with
// none archived. An empty set would otherwise pass `[].every(...)`, and a set
// with an archived component is dropped whole rather than renting out fewer
// items than it promises.
//
// A component's own product is deliberately not checked: a part can live
// under a hidden product and only be rentable inside a set.
export function isRentable(candidate: RentableCandidate): boolean {
	if (candidate.archived || candidate.product?.status !== 'published') return false;
	if (candidate.kind === 'item') return true;
	return candidate.components.length > 0 && candidate.components.every((component) => !component.archived);
}

// isRentable for callers that only have ids: loads the items and sets named
// (one query each, components included) and returns the entryKey of every
// rentable one. Missing ids are simply not rentable.
export async function findRentable(refs: EntryRef[]): Promise<Set<string>> {
	const itemIds = refs.flatMap((ref) => ('itemId' in ref ? [ref.itemId] : []));
	const setIds = refs.flatMap((ref) => ('setId' in ref ? [ref.setId] : []));

	const [itemRows, setRows] = await Promise.all([
		itemIds.length
			? db.query.items.findMany({
					where: (t, { inArray }) => inArray(t.id, itemIds),
					columns: { id: true, archived: true },
					with: { product: { columns: { status: true } } },
				})
			: [],
		setIds.length
			? db.query.sets.findMany({
					where: (t, { inArray }) => inArray(t.id, setIds),
					columns: { id: true, archived: true },
					with: {
						product: { columns: { status: true } },
						setItems: { columns: {}, with: { item: { columns: { archived: true } } } },
					},
				})
			: [],
	]);

	const rentable = new Set<string>();
	for (const row of itemRows) {
		if (isRentable({ kind: 'item', ...row })) rentable.add(entryKey({ itemId: row.id }));
	}
	for (const row of setRows) {
		const components = row.setItems.map((setItem) => setItem.item);
		if (isRentable({ kind: 'set', ...row, components })) rentable.add(entryKey({ setId: row.id }));
	}
	return rentable;
}

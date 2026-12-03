// A product's variants are either items or sets (a set is a bundle of items,
// see docs/schema.md). This is the one vocabulary for "an item or a set",
// shared by the cart, orders, shop, availability calendars and admin wizard.
// No db or Astro imports, so browser scripts (cartView.ts,
// reservationFormState.ts) can use it too.

export type VariantKind = 'item' | 'set';

/** Which item or set — the shape cart entries and posted forms use. */
export type VariantRef = { itemId: number } | { setId: number };

/** A variant plus how many of it, e.g. a cart line. */
export type VariantEntry = VariantRef & { quantity: number };

export function variantRef(kind: VariantKind, id: number): VariantRef {
	return kind === 'item' ? { itemId: id } : { setId: id };
}

export function variantKind(ref: VariantRef): VariantKind {
	return 'itemId' in ref ? 'item' : 'set';
}

/**
 * `item:<id>` / `set:<id>` — one string identity for a variant, keeping an
 * item and a set with the same numeric id apart. Used as map keys and in
 * data-* attributes (cart and reservation rows, the shop's variant picker and
 * availability calendars), so server and browser always agree on it.
 */
export function variantKey(ref: VariantRef): string;
export function variantKey(kind: VariantKind, id: number): string;
export function variantKey(refOrKind: VariantRef | VariantKind, id?: number): string {
	if (typeof refOrKind === 'string') return `${refOrKind}:${id}`;
	return 'itemId' in refOrKind ? `item:${refOrKind.itemId}` : `set:${refOrKind.setId}`;
}

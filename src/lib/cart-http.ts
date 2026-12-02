// Shared helpers for src/pages/api/cart/{add,update-all}.ts: which of
// itemId/setId a request names, and whether that item/set can be added
// right now — one implementation so the routes can't drift apart.
import { entryKey } from './cartEntries';
import { findRentable } from './rentable';

export type CartEntryKind = 'item' | 'set';

// A product's variant picker (or a route's own hidden inputs) submits
// exactly one of itemId/setId — see cartEntries.ts's entryKey for the same
// item-or-set split on the read side. Returns null when neither is present.
export function parseCartEntryKind(rawItemId: FormDataEntryValue | null, rawSetId: FormDataEntryValue | null): CartEntryKind | null {
	if (rawItemId !== null) return 'item';
	if (rawSetId !== null) return 'set';
	return null;
}

// The `{ itemId } | { setId }` ref (cartEntries.ts's EntryRef) for a parsed
// kind + id — what cart.ts keys a line by.
export function cartEntryRef(kind: CartEntryKind, id: number): { itemId: number } | { setId: number } {
	return kind === 'item' ? { itemId: id } : { setId: id };
}

// True when the given item/set exists and is rentable (rentable.ts's
// isRentable) — i.e. a line cart.ts's getCartLines would show. Used by
// add.ts; update-all.ts checks all its changed lines at once with
// findRentable directly.
export async function isCartEntryAvailable(kind: CartEntryKind, id: number): Promise<boolean> {
	const ref = cartEntryRef(kind, id);
	return (await findRentable([ref])).has(entryKey(ref));
}

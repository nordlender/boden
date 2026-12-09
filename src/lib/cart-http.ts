// Shared helpers for src/pages/api/cart/{add,update-all}.ts: which of
// itemId/kitId a request names, and whether that item/kit can be added
// right now — one implementation so the routes can't drift apart.
import { db } from '../db/client';
import { getValidKitIds } from './kits';

export type CartEntryKind = 'item' | 'kit';

// A product's variant picker (or a route's own hidden inputs) submits
// exactly one of itemId/kitId — see cartEntries.ts's entryKey for the same
// item-or-kit split on the read side. Returns null when neither is present.
export function parseCartEntryKind(rawItemId: FormDataEntryValue | null, rawKitId: FormDataEntryValue | null): CartEntryKind | null {
	if (rawItemId !== null) return 'item';
	if (rawKitId !== null) return 'kit';
	return null;
}

// The `{ itemId } | { kitId }` ref (cartEntries.ts's EntryRef) for a parsed
// kind + id — what cart.ts keys a line by.
export function cartEntryRef(kind: CartEntryKind, id: number): { itemId: number } | { kitId: number } {
	return kind === 'item' ? { itemId: id } : { kitId: id };
}

// True when the given item/kit is a live row belonging to a published
// product, not archived — and, for a kit, orderable (components present and
// not archived, kits.ts's getValidKitIds) — i.e. the same lines
// cart.ts's getCartLines shows. Used by add.ts unconditionally, and by
// update-all.ts only for a changed quantity > 0 (removing a line is always
// allowed).
export async function isCartEntryAvailable(kind: CartEntryKind, id: number): Promise<boolean> {
	if (kind === 'item') {
		const item = await db.query.items.findFirst({ where: (t, { eq }) => eq(t.id, id), with: { product: true } });
		if (!item) return false;
		return !item.archived && item.product?.status === 'published';
	}
	const kit = await db.query.kits.findFirst({ where: (t, { eq }) => eq(t.id, id), with: { product: true } });
	if (!kit || kit.archived || kit.product?.status !== 'published') return false;
	return (await getValidKitIds([id])).has(id);
}

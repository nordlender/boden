// Shared helpers for src/pages/api/cart/{add,update-all}.ts: which of
// itemId/kitId a request names, and whether that item/kit can be added
// right now — one implementation so the routes can't drift apart.
import { db } from '../db/client';
import { getValidKitIds } from './kits';
import type { ArticleKind, ArticleRef } from './articles';

// A product's variant picker (or a route's own hidden inputs) submits
// exactly one of itemId/kitId. Returns null when neither is present; pair
// the kind with its id via articles.ts's articleRef.
export function parseCartEntryKind(rawItemId: FormDataEntryValue | null, rawKitId: FormDataEntryValue | null): ArticleKind | null {
	if (rawItemId !== null) return 'item';
	if (rawKitId !== null) return 'kit';
	return null;
}

// True when the given item/kit is a live row belonging to a published
// product, not archived — and, for a kit, orderable (components present and
// not archived, kits.ts's getValidKitIds) — i.e. the same lines
// cart.ts's getCartLines shows. Used by add.ts unconditionally, and by
// update-all.ts only for a changed quantity > 0 (removing a line is always
// allowed).
export async function isCartEntryAvailable(ref: ArticleRef): Promise<boolean> {
	if ('itemId' in ref) {
		const item = await db.query.items.findFirst({ where: (t, { eq }) => eq(t.id, ref.itemId), with: { product: true } });
		if (!item) return false;
		return !item.archived && item.product?.status === 'published';
	}
	const kit = await db.query.kits.findFirst({ where: (t, { eq }) => eq(t.id, ref.kitId), with: { product: true } });
	if (!kit || kit.archived || kit.product?.status !== 'published') return false;
	return (await getValidKitIds([ref.kitId])).has(ref.kitId);
}
